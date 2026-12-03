'use strict';

// Parser for the Roamly photo catalog markdown files:
//   india-photos/{north,west,central,east,south,northeast}-india-photos.md
//   vadodara-destinations-photos.md
//
// REAL format (read from the files, not assumed):
//   ## 1. Place Name            — sometimes "Name, City" / "Name (State)"
//   <description paragraph>    — north/south end with "(City, State.)"
//   **Photo 1 — caption**      — caption may be truncated, closing ** may
//                                be missing; keep the text verbatim
//   - Image: <direct image URL>
//   - Source: <source page URL>
//   **Video 1 — caption**
//   - Video: <direct video file URL>
//   - Source: <source page URL> — sometimes with a "(Wikimedia Commons,
//     freely licensed)" note after the URL
//
// Pure functions only (no DB, no network) so they are unit-testable.

const { licenseFor, computeLicenseStatus } = require('../src/utils/destinationMedia');

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

// ---- City / state knowledge ----
// States and union territories, as written in the catalogs (the "&" form
// for Jammu & Kashmir is what the north file uses).
const STATE_NAMES = new Set([
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
  'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka',
  'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
  'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim',
  'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand',
  'West Bengal', 'Delhi', 'Jammu & Kashmir', 'Jammu and Kashmir', 'Ladakh',
  'Puducherry', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu',
  'Lakshadweep', 'Andaman and Nicobar Islands',
]);

// City -> state, for cities that only appear in a heading ("Name, City")
// with no state next to them.
const CITY_TO_STATE = {
  Bhopal: 'Madhya Pradesh', Indore: 'Madhya Pradesh', Ujjain: 'Madhya Pradesh',
  Gwalior: 'Madhya Pradesh', Khajuraho: 'Madhya Pradesh', Jabalpur: 'Madhya Pradesh',
  Sanchi: 'Madhya Pradesh', Orchha: 'Madhya Pradesh', Pachmarhi: 'Madhya Pradesh',
  Jagdalpur: 'Chhattisgarh', Raipur: 'Chhattisgarh', Bilaspur: 'Chhattisgarh',
  Dongargarh: 'Chhattisgarh',
  Patna: 'Bihar', 'Bodh Gaya': 'Bihar', Nalanda: 'Bihar', Rajgir: 'Bihar',
  Ranchi: 'Jharkhand', Deoghar: 'Jharkhand', Jamshedpur: 'Jharkhand',
  Netarhat: 'Jharkhand',
  Kolkata: 'West Bengal', Darjeeling: 'West Bengal', Digha: 'West Bengal',
  Bhubaneswar: 'Odisha', Puri: 'Odisha', Konark: 'Odisha', Chilika: 'Odisha',
  Jaipur: 'Rajasthan', Udaipur: 'Rajasthan', Jodhpur: 'Rajasthan',
  Jaisalmer: 'Rajasthan', Pushkar: 'Rajasthan',
  Ahmedabad: 'Gujarat', Somnath: 'Gujarat', Dwarka: 'Gujarat', Bhuj: 'Gujarat',
  Kevadia: 'Gujarat', 'Sasan Gir': 'Gujarat', Vadodara: 'Gujarat',
  Mumbai: 'Maharashtra', Pune: 'Maharashtra',
  'Chhatrapati Sambhajinagar': 'Maharashtra',
  'New Delhi': 'Delhi', Chandigarh: 'Chandigarh',
  Guwahati: 'Assam', Jorhat: 'Assam', Sivasagar: 'Assam', Kaziranga: 'Assam',
  Tawang: 'Arunachal Pradesh', Ziro: 'Arunachal Pradesh',
  Imphal: 'Manipur', Moirang: 'Manipur',
  Shillong: 'Meghalaya', Cherrapunji: 'Meghalaya', Dawki: 'Meghalaya',
  Mawlynnong: 'Meghalaya', Nongriat: 'Meghalaya',
  Aizawl: 'Mizoram', Reiek: 'Mizoram',
  Kohima: 'Nagaland',
  Gangtok: 'Sikkim', Lachung: 'Sikkim',
  Agartala: 'Tripura', Melaghar: 'Tripura', Kailashahar: 'Tripura',
  'North Goa': 'Goa', 'South Goa': 'Goa', 'Old Goa': 'Goa', Candolim: 'Goa',
  Palolem: 'Goa', Panaji: 'Goa', Diu: 'Dadra and Nagar Haveli and Daman and Diu',
  Kutch: 'Gujarat',
};

// Places the generic rules cannot place (no city/state in the heading or
// description). Each is a well-known, unambiguous association — the
// description names the place, the city is its gateway/base town.
const PLACE_OVERRIDES = {
  'Rock Garden': { city: 'Chandigarh', state: 'Chandigarh' },
  'Red Fort (Lal Qila)': { city: 'New Delhi', state: 'Delhi' },
  'India Gate': { city: 'New Delhi', state: 'Delhi' },
  'Qutub Minar': { city: 'New Delhi', state: 'Delhi' },
  'Lotus Temple': { city: 'New Delhi', state: 'Delhi' },
  "Humayun's Tomb": { city: 'New Delhi', state: 'Delhi' },
  'Amber Fort': { city: 'Jaipur', state: 'Rajasthan' },
  'Jal Mahal': { city: 'Jaipur', state: 'Rajasthan' },
  'Ellora Caves': { city: 'Chhatrapati Sambhajinagar', state: 'Maharashtra' },
  'Ajanta Caves': { city: 'Chhatrapati Sambhajinagar', state: 'Maharashtra' },
  'Bibi Ka Maqbara': { city: 'Chhatrapati Sambhajinagar', state: 'Maharashtra' },
  'Rann of Kutch': { city: 'Bhuj', state: 'Gujarat' },
  'Somnath Temple': { city: 'Somnath', state: 'Gujarat' },
  'Fort Aguada': { city: 'Candolim', state: 'Goa' },
  'Kaziranga National Park': { city: 'Kaziranga', state: 'Assam' },
  'Tawang Monastery': { city: 'Tawang', state: 'Arunachal Pradesh' },
  'Ziro Valley': { city: 'Ziro', state: 'Arunachal Pradesh' },
  'Loktak Lake': { city: 'Moirang', state: 'Manipur' },
  'Dzukou Valley': { city: 'Kohima', state: 'Nagaland' },
  'Nathula Pass': { city: 'Gangtok', state: 'Sikkim' },
  'Neermahal Palace': { city: 'Melaghar', state: 'Tripura' },
  Unakoti: { city: 'Kailashahar', state: 'Tripura' },
  // Andaman & Nicobar: the catalog file has no city/state in headings or
  // descriptions the generic rules can read, so all 14 are placed by hand.
  'Cellular Jail': { city: 'Port Blair', state: 'Andaman & Nicobar Islands' },
  "Corbyn's Cove Beach": { city: 'Port Blair', state: 'Andaman & Nicobar Islands' },
  'Chidiya Tapu': { city: 'Port Blair', state: 'Andaman & Nicobar Islands' },
  'Ross Island (Netaji Subhas Chandra Bose Island)': { city: 'Port Blair', state: 'Andaman & Nicobar Islands' },
  'North Bay Island': { city: 'Port Blair', state: 'Andaman & Nicobar Islands' },
  'Mount Harriet National Park': { city: 'Port Blair', state: 'Andaman & Nicobar Islands' },
  'Mahatma Gandhi Marine National Park (Wandoor Beach / Jolly Buoy Island)': { city: 'Port Blair', state: 'Andaman & Nicobar Islands' },
  'Radhanagar Beach': { city: 'Havelock Island', state: 'Andaman & Nicobar Islands' },
  'Elephant Beach': { city: 'Havelock Island', state: 'Andaman & Nicobar Islands' },
  'Kalapathar Beach': { city: 'Havelock Island', state: 'Andaman & Nicobar Islands' },
  'Bharatpur Beach': { city: 'Neil Island', state: 'Andaman & Nicobar Islands' },
  'Natural Bridge (Howrah Bridge)': { city: 'Neil Island', state: 'Andaman & Nicobar Islands' },
  'Laxmanpur Beach': { city: 'Neil Island', state: 'Andaman & Nicobar Islands' },
  'Baratang Limestone Caves': { city: 'Baratang Island', state: 'Andaman & Nicobar Islands' },
};

// Generic place-type words stripped when a heading like "Digha Beach,
// West Bengal" yields a city from the place name itself.
const PLACE_TYPE_WORDS = new Set([
  'beach', 'lake', 'falls', 'fall', 'pass', 'temple', 'palace', 'fort',
  'caves', 'cave', 'park', 'valley', 'island', 'village', 'hills', 'hill',
  'ghat', 'bridge', 'memorial', 'stupa', 'monastery', 'mosque', 'church',
  'garden', 'ashram', 'stepwell', 'dunes', 'reserve', 'sanctuary', 'statue',
  'rock', 'cemetery', 'railway', 'train', 'city', 'river', 'backwaters',
  'bridges',
]);

function stripPlaceTypeWords(name) {
  const words = name.split(/\s+/);
  while (words.length > 1 && PLACE_TYPE_WORDS.has(words[words.length - 1].toLowerCase())) {
    words.pop();
  }
  return words.join(' ');
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Scan text for the first known city name (longest names first so
// "Sasan Gir" beats "Gir", "Bodh Gaya" beats "Gaya").
const GAZETTEER = Object.keys(CITY_TO_STATE).sort((a, b) => b.length - a.length);

function scanForCity(text) {
  if (!text) return null;
  for (const city of GAZETTEER) {
    if (new RegExp(`\\b${escapeRegExp(city)}\\b`, 'i').test(text)) return city;
  }
  return null;
}

// Resolve city/state for one place. Sources, in order, each filling only
// gaps the earlier ones left: description "(City, State.)" or "(State.)"
// parenthetical, the hand override map, the heading, a scan of the name
// and description for a known city. Returns { city, state, warnings }.
function resolveCityState(name, heading, description, defaults) {
  let city = '';
  let state = '';
  const warnings = [];

  const paren = description.match(/\(([^()]+)\)\.?\s*$/);
  if (paren) {
    // The period often sits inside the paren: "(Srinagar, Jammu & Kashmir.)"
    const inner = paren[1].trim().replace(/\.\s*$/, '');
    const comma = inner.match(/^(.+?),\s*(.+)$/);
    if (comma && STATE_NAMES.has(comma[2].trim())) {
      city = comma[1].trim();
      state = comma[2].trim();
    } else if (STATE_NAMES.has(inner)) {
      state = inner;
    }
  }

  const override = PLACE_OVERRIDES[name];
  if (override) {
    if (!city) city = override.city;
    if (!state) state = override.state;
  }

  if (!city || !state) {
    // Heading: strip a trailing " (State)", then split on the last comma.
    // "Name, City (District)" — the trailing paren is a district note on
    // the city, not part of the name, so it is stripped first.
    let head = heading.replace(/,\s*([^,()]+?)\s*\([^()]+\)\s*$/, ', $1');
    head = head.replace(/\s*\(([^()]+)\)\s*$/, (m, inner) =>
      STATE_NAMES.has(inner.trim()) ? '' : m
    );
    const trailingState = heading.match(/\(([^()]+)\)\s*$/);
    if (trailingState && STATE_NAMES.has(trailingState[1].trim()) && !state) {
      state = trailingState[1].trim();
    }
    const commaAt = head.lastIndexOf(',');
    if (commaAt > 0) {
      const left = head.slice(0, commaAt).trim();
      const right = head.slice(commaAt + 1).trim();
      if (!city) {
        if (STATE_NAMES.has(right)) {
          if (!state) state = right;
          // A city derived from the place name is only trusted when it is
          // a single word ("Digha Beach" -> Digha). A multi-word result
          // ("Living Root Bridges" -> "Living Root") is the place name,
          // not a city — leave it for the description scan below.
          const derived = stripPlaceTypeWords(left);
          if (!derived.includes(' ')) city = derived;
        } else {
          city = right;
        }
      }
      if (!state && CITY_TO_STATE[city]) state = CITY_TO_STATE[city];
    }
  }

  if (!city) {
    city = scanForCity(name) || scanForCity(description) || '';
  }
  if (city && !state && CITY_TO_STATE[city]) state = CITY_TO_STATE[city];

  if (!city && defaults && defaults.city) city = defaults.city;
  if (!state && defaults && defaults.state) state = defaults.state;
  if (!city) warnings.push(`no city resolved for "${name}"`);
  if (!state) warnings.push(`no state resolved for "${name}"`);
  return { city, state, warnings };
}

function inferCategory(name, description) {
  const text = `${name} ${description}`;
  if (/fort/i.test(text)) return 'Fort / Heritage';
  if (/palace|mahal/i.test(text)) return 'Palace / Heritage';
  if (/museum/i.test(text)) return 'Museum';
  if (/temple|mandir|masjid|mosque|gurudwara|church|basilica|monastery|ashram|stupa|pagoda/i.test(text)) {
    return 'Temple';
  }
  if (/national park|tiger reserve|sanctuary|wildlife|zoo/i.test(text)) return 'Nature';
  if (/\blake\b/i.test(text)) return 'Lake';
  if (/garden|park|bagh/i.test(text)) return 'Garden / Park';
  if (/beach|falls|waterfall|valley|island|dunes|backwaters|river|ghat|pass|desert/i.test(text)) {
    return 'Nature';
  }
  if (/cave/i.test(text)) return 'Heritage';
  return 'Heritage';
}

function cleanDescription(description) {
  // Drop the trailing "(City, State.)" — city/state live in their own fields.
  return description.replace(/\s*\([^()]+\)\.?\s*$/, '').trim();
}

// Parse one catalog file. `defaults` supplies city/state when a file has
// none (the Vadodara file: Vadodara / Gujarat).
// Returns { places: [...], warnings: [...] }.
function parseCatalogFile(text, defaults) {
  const warnings = [];
  const places = [];
  const sections = text.split(/\n## \d+\. /).slice(1);
  for (const section of sections) {
    const lines = section.split('\n');
    const heading = (lines[0] || '').trim();
    // The name is the heading up to a trailing " (State)" or ", City" part;
    // keep parentheticals that are part of the name (e.g. "(Western Group)").
    let name = heading;
    const stateParen = name.match(/\s*\(([^()]+)\)\s*$/);
    if (stateParen && STATE_NAMES.has(stateParen[1].trim())) {
      name = name.slice(0, stateParen.index).trim();
    }
    // "Name, City (District)" — the trailing paren is a district note.
    name = name.replace(/,\s*([^,()]+?)\s*\([^()]+\)\s*$/, ', $1');
    const commaAt = name.lastIndexOf(',');
    if (commaAt > 0) {
      const right = name.slice(commaAt + 1).trim();
      if (CITY_TO_STATE[right] || STATE_NAMES.has(right)) {
        name = name.slice(0, commaAt).trim();
      }
    }

    const descLines = [];
    let i = 1;
    for (; i < lines.length; i++) {
      const line = lines[i];
      if (/^\*\*(Photo|Video) \d+/.test(line) || line.startsWith('---')) break;
      if (line.trim()) descLines.push(line.trim());
    }
    const rawDescription = descLines.join(' ');
    const description = cleanDescription(rawDescription);

    const photos = [];
    const videos = [];
    for (; i < lines.length; i++) {
      const line = lines[i];
      const photoMatch = line.match(/^\*\*Photo \d+\s*[—-]\s*(.*?)\s*$/);
      const videoMatch = line.match(/^\*\*Video \d+\s*[—-]\s*(.*?)\s*$/);
      if (photoMatch || videoMatch) {
        const isVideo = Boolean(videoMatch);
        let caption = (photoMatch ? photoMatch[1] : videoMatch[1]).replace(/\*\*$/, '').trim();
        let url = '';
        let source = '';
        let sourceNote = '';
        for (let j = i + 1; j < lines.length; j++) {
          const sub = lines[j];
          if (/^\*\*(Photo|Video) \d+/.test(sub) || sub.startsWith('---') || /^## /.test(sub)) break;
          const img = sub.match(/^-\s*Image:\s*(\S+)/);
          const vid = sub.match(/^-\s*Video:\s*(\S+)/);
          const src = sub.match(/^-\s*Source:\s*(\S+)(?:\s+(.*))?$/);
          if (img) url = img[1].trim();
          if (vid) url = vid[1].trim();
          if (src) {
            source = src[1].trim();
            sourceNote = (src[2] || '').trim();
          }
        }
        if (!url) {
          warnings.push(`"${name}": ${isVideo ? 'video' : 'photo'} without a URL skipped`);
          continue;
        }
        const license = licenseFor(url, `${source} ${sourceNote}`);
        if (isVideo) {
          videos.push({ url, source, license });
        } else {
          photos.push({ url, caption, source, license, isCover: photos.length === 0 });
        }
      }
    }

    const resolved = resolveCityState(name, heading, rawDescription, defaults);
    warnings.push(...resolved.warnings);
    const licenseStatus = computeLicenseStatus(photos, videos);
    places.push({
      name,
      slugBase: slugify(name),
      city: resolved.city,
      state: resolved.state,
      description,
      category: inferCategory(name, rawDescription),
      photos,
      videos,
      licenseStatus,
    });
  }
  return { places, warnings };
}

module.exports = {
  slugify,
  parseCatalogFile,
  resolveCityState,
  inferCategory,
  cleanDescription,
};
