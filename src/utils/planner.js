'use strict';

// Trip planner — pure functions, no DB access. The routes pass in plain
// destination objects, so this module is unit-testable in isolation.
//
// The "AI" is a rule-based planner over the real destination data:
// variety filter -> order by distance from the station (near first, so a
// day's route does not zig-zag) -> fill each day up to ~7 visiting hours
// using each place's own idealDuration -> suggested start times.
// No external API, no key, no invented places.

const DAY_CAPACITY_HOURS = 7; // visiting hours per day (9 AM - 5 PM, with breaks)
const DAY_START_MINUTES = 9 * 60; // first place of the day starts 9:00 AM
const GAP_MINUTES = 30; // travel / break between two places in a day
const MAX_PLACES_PER_DAY = 4;
const MAX_PLAN_DAYS = 7;

const VARIETIES = ['all', 'heritage', 'natural', 'forts'];

/** Inclusive days between two dates (end - start + 1), or null when invalid. */
function dayCount(startDate, endDate) {
  if (!(startDate instanceof Date) || Number.isNaN(startDate.getTime())) return null;
  if (!(endDate instanceof Date) || Number.isNaN(endDate.getTime())) return null;
  const s = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  const e = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
  if (e < s) return null;
  return Math.round((e - s) / 86400000) + 1;
}

/**
 * First rupee amount in the free-form fee text (the Indian adult price,
 * e.g. "Rs 200-250 ... / Rs 400 foreigner" -> 200). Returns 0 for "Free",
 * null when the text carries no usable price.
 */
function parseFeeRupees(entryFeeText) {
  if (!entryFeeText || typeof entryFeeText !== 'string') return null;
  const m = entryFeeText.match(/₹\s*([\d,]+)/);
  if (m) return parseInt(m[1].replace(/,/g, ''), 10);
  if (/free/i.test(entryFeeText)) return 0;
  return null;
}

/**
 * Hours a place takes, from its free-form idealDuration.
 * "Full day" -> 7, "half a day" -> 4, "2-3 hours" -> 3 (the max, so the
 * day is never over-packed), "1 hour" -> 1, "30 min" -> 0.5. Default 2.
 */
function parseDurationHours(idealDuration) {
  if (!idealDuration || typeof idealDuration !== 'string') return 2;
  const text = idealDuration.toLowerCase();
  if (text.includes('full day')) return 7;
  if (text.includes('half a day')) return 4;
  const range = text.match(/(\d+(?:\.\d+)?)\s*[–—-]\s*(\d+(?:\.\d+)?)\s*hour/);
  if (range) return Math.max(parseFloat(range[1]), parseFloat(range[2]));
  const single = text.match(/(\d+(?:\.\d+)?)\s*hour/);
  if (single) return parseFloat(single[1]);
  const mins = text.match(/(\d+)\s*min/);
  if (mins) return 0.5;
  return 2;
}

/** Distance in km from the free-form distanceText ("~3-4 km ..." -> 3.5). */
function parseDistanceKm(distanceText) {
  if (!distanceText || typeof distanceText !== 'string') return null;
  const range = distanceText.match(/(\d+(?:\.\d+)?)\s*[–—-]\s*(\d+(?:\.\d+)?)\s*km/);
  if (range) return (parseFloat(range[1]) + parseFloat(range[2])) / 2;
  const single = distanceText.match(/(\d+(?:\.\d+)?)\s*km/);
  if (single) return parseFloat(single[1]);
  return null;
}

/** Does this destination match the requested variety? Categories in the
 * seed are free-form ("Palace / Heritage", "Garden / Park", ...), so the
 * match is substring-based. Forts have no category of their own — the
 * fort site is found by the word "fort" in its name/description. */
function varietyMatches(dest, variety) {
  const v = String(variety || 'all').toLowerCase();
  if (v === 'all') return true;
  const category = String(dest.category || '').toLowerCase();
  if (v === 'heritage') return /heritage|palace|museum|temple/.test(category);
  if (v === 'natural') return /garden|park|lake/.test(category);
  if (v === 'forts') {
    const hay = `${dest.name || ''} ${dest.description || ''}`.toLowerCase();
    return hay.includes('fort');
  }
  return false;
}

function formatTime(totalMinutes) {
  const mins = Math.round(totalMinutes);
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
}

/** Normalise a destination (Mongoose doc or plain object) for planning. */
function normalise(dest, matchedVariety) {
  const fee = parseFeeRupees(dest.entryFeeText);
  return {
    destination: dest,
    id: String(dest._id || dest.id || ''),
    name: dest.name || '',
    slug: dest.slug || '',
    category: dest.category || '',
    hours: parseDurationHours(dest.idealDuration),
    fee,
    feeKnown: fee !== null,
    distanceKm: parseDistanceKm(dest.distanceText),
    matchedVariety: !!matchedVariety,
  };
}

/**
 * Fill `days` days starting at `startDate` from the pool, nearest places
 * first (by distance from the station), up to ~7 visiting hours a day.
 * Places left over after the last day are appended to it, so nothing the
 * user picked (or the planner chose) is silently dropped.
 * Returns { days, totalFee, feesUnknown } where each day is
 * { date, places: [{ destination, startTime, endTime, hours, matchedVariety }] }.
 */
function buildDays(pool, startDate, days) {
  const sorted = [...pool].sort((a, b) => {
    const da = a.distanceKm === null ? Infinity : a.distanceKm;
    const db = b.distanceKm === null ? Infinity : b.distanceKm;
    if (da !== db) return da - db;
    return a.name.localeCompare(b.name);
  });
  let idx = 0;
  let totalFee = 0;
  let feesUnknown = 0;
  const out = [];
  for (let d = 0; d < days; d += 1) {
    const date = new Date(startDate);
    date.setDate(date.getDate() + d);
    const places = [];
    let used = 0;
    while (idx < sorted.length && places.length < MAX_PLACES_PER_DAY) {
      const next = sorted[idx];
      if (places.length === 0) {
        // A full-day place takes the whole day on its own.
        places.push(next);
        idx += 1;
        used += next.hours;
        if (next.hours >= DAY_CAPACITY_HOURS) break;
        continue;
      }
      if (used + next.hours > DAY_CAPACITY_HOURS) break;
      places.push(next);
      idx += 1;
      used += next.hours;
    }
    // Assign start/end times in the order the places were picked.
    let t = DAY_START_MINUTES;
    const timed = places.map((p) => {
      const startTime = formatTime(t);
      const endTime = formatTime(t + p.hours * 60);
      t += p.hours * 60 + GAP_MINUTES;
      return { destination: p.destination, startTime, endTime, hours: p.hours, matchedVariety: p.matchedVariety };
    });
    for (const p of places) {
      if (p.feeKnown) totalFee += p.fee;
      else feesUnknown += 1;
    }
    out.push({ date, places: timed });
  }
  // Leftovers go on the last day rather than being dropped.
  while (idx < sorted.length && out.length > 0) {
    const next = sorted[idx];
    idx += 1;
    const last = out[out.length - 1];
    let t = DAY_START_MINUTES;
    for (const p of last.places) {
      const hours = p.hours || 2;
      t += hours * 60 + GAP_MINUTES;
    }
    const startTime = formatTime(t);
    const endTime = formatTime(t + next.hours * 60);
    last.places.push({
      destination: next.destination,
      startTime,
      endTime,
      hours: next.hours,
      matchedVariety: next.matchedVariety,
    });
    if (next.feeKnown) totalFee += next.fee;
    else feesUnknown += 1;
  }
  return { days: out, totalFee, feesUnknown };
}

/**
 * Build an AI (rule-based) plan. `destinations` is the full list of open
 * destinations. Returns { days, daysCount, totalFeePerPerson, feesUnknown,
 * relaxed, people, startDate, endDate, variety }.
 * When the variety matches too few places to fill the days, the pool is
 * relaxed with other places (highest rated first) instead of failing;
 * `relaxed` is true and each place carries matchedVariety so the UI can
 * say which places came from the relaxation.
 */
function planTrip({ destinations, people, startDate, endDate, variety }) {
  const days = dayCount(startDate, endDate);
  if (days === null || days < 1 || days > MAX_PLAN_DAYS) {
    throw new Error(`Trip must be 1-${MAX_PLAN_DAYS} days`);
  }
  const open = (destinations || []).filter((d) => d.status !== 'closed');
  const matched = open.filter((d) => varietyMatches(d, variety));
  const matchedHours = matched.reduce((s, d) => s + parseDurationHours(d.idealDuration), 0);
  // Enough to fill the days? ~3.5 visiting hours a day is the minimum
  // for a day to feel planned. Otherwise relax with other places.
  let pool = matched.map((d) => normalise(d, true));
  let relaxed = false;
  if (matched.length < days || matchedHours < days * 3.5) {
    const rest = open
      .filter((d) => !varietyMatches(d, variety))
      .sort((a, b) => (b.rating || 0) - (a.rating || 0))
      .map((d) => normalise(d, false));
    let hours = matchedHours;
    for (const extra of rest) {
      if (pool.length >= days && hours >= days * 3.5) break;
      pool.push(extra);
      hours += extra.hours;
      relaxed = true;
    }
  }
  const { days: built, totalFee, feesUnknown } = buildDays(pool, startDate, days);
  return {
    days: built,
    daysCount: days,
    totalFeePerPerson: totalFee,
    feesUnknown,
    relaxed,
    people,
    startDate,
    endDate,
    variety: String(variety || 'all').toLowerCase(),
  };
}

module.exports = {
  DAY_CAPACITY_HOURS,
  MAX_PLAN_DAYS,
  VARIETIES,
  dayCount,
  parseFeeRupees,
  parseDurationHours,
  parseDistanceKm,
  varietyMatches,
  formatTime,
  buildDays,
  normalise,
  planTrip,
};
