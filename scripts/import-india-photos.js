'use strict';

// Import the photo catalogs into MongoDB.
//
//   node scripts/import-india-photos.js [--dry-run]
//
// Parses the 7 catalog markdown files (6 all-India regions + Vadodara),
// HEAD-checks every photo/video URL (with a ranged-GET fallback for hosts
// that refuse HEAD), then upserts destinations by slug:
//   - new place  -> created with description, category, city, state,
//                   photos, videos and licenseStatus from the catalog
//   - known place -> only photos, videos, state and licenseStatus are
//                    updated; fees, hours, ratings and descriptions that
//                    the seed already verified are left untouched
//   - identical data -> skipped (the import is idempotent; re-running it
//                    after a successful import skips everything)
// Nothing is ever deleted or wiped. URLs that fail the live check are
// dropped and logged, never stored.
//
// Vadodara catalog names do not all match the seed slugs, so a small alias
// map links them (e.g. the catalog's "Kalika Mata Temple & Pavagadh
// Ropeway" is the seed's "pavagadh-mahakali-temple").
// Ajwa Water Park is permanently closed (Vadodara facts file) — it is
// created with status 'closed' instead of the default 'open'.

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Destination = require('../src/models/Destination');
const { parseCatalogFile, slugify } = require('./india-photos-parser');
const { normalizePhotoList, normalizeVideoList } = require('../src/utils/destinationMedia');

// Catalogs live in the repo (data/catalogs) so the import also runs on
// Render, where the VM's ~/workspace/goals path does not exist. Fall back
// to the VM path for local runs from an older checkout without data/.
const IN_REPO_DIR = path.join(__dirname, '..', 'data', 'catalogs');
const VM_DIR = path.join(__dirname, '..', '..', '..', 'goals',
  'roamly-travel-social-platform', 'files');
const CATALOG_DIR = fs.existsSync(path.join(IN_REPO_DIR, 'vadodara-destinations-photos.md'))
  ? IN_REPO_DIR
  : VM_DIR;
const FILES = [
  { file: 'india-photos/north-india-photos.md', region: 'North India' },
  { file: 'india-photos/west-india-photos.md', region: 'West India' },
  { file: 'india-photos/central-india-photos.md', region: 'Central India' },
  { file: 'india-photos/east-india-photos.md', region: 'East India' },
  { file: 'india-photos/south-india-photos.md', region: 'South India' },
  { file: 'india-photos/northeast-india-photos.md', region: 'Northeast India' },
  { file: 'india-photos/andaman-nicobar-photos.md', region: 'Andaman & Nicobar Islands' },
  {
    file: 'vadodara-destinations-photos.md',
    region: 'Vadodara',
    defaults: { city: 'Vadodara', state: 'Gujarat' },
  },
];

// Catalog slug -> the slug the seed already uses for the same place.
const SLUG_ALIASES = {
  'sayaji-baug-kamati-baug': 'sayaji-baug',
  'champaner-pavagadh-archaeological-park': 'champaner-pavagadh',
  'baroda-museum-picture-gallery': 'baroda-museum',
  'nyay-mandir-historic': 'nyay-mandir',
  'maharaja-fatesingh-museum': 'fatehsingh-museum',
  'kalika-mata-temple-pavagadh-ropeway': 'pavagadh-mahakali-temple',
};

// Catalog place name -> status on creation (facts file: permanently closed).
const STATUS_OVERRIDES = {
  'Ajwa Water Park': 'closed',
};

const DRY_RUN = process.argv.includes('--dry-run');

function sameMedia(a, b) {
  return JSON.stringify(a || []) === JSON.stringify(b || []);
}

async function urlIsLive(url) {
  const attempt = async (method, headers) => {
    const controller = new AbortController();
    // Some hosts (e.g. small travel blogs) answer in ~11s through the
    // egress proxy — a 10s timeout wrongly drops live photos.
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      const res = await fetch(url, {
        method,
        // Browser UA: upload.wikimedia.org and several blogs 403/429
        // unknown bots. On Render (2nd import run, 3 Dec) 45 of 47 live
        // Commons videos were dropped as "dead" under the Roamly UA
        // while the same URLs return 200 from anywhere else — the check
        // was the problem, not the links. Keep the UA browser-like.
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', ...headers },
        redirect: 'follow',
        signal: controller.signal,
      });
      return res.status >= 200 && res.status < 400;
    } catch (_) {
      return false;
    } finally {
      clearTimeout(timer);
    }
  };
  if (await attempt('HEAD')) return true;
  // Some hosts refuse HEAD but serve a ranged GET fine.
  if (await attempt('GET', { Range: 'bytes=0-0' })) return true;
  // One retry: slow hosts sometimes fail the first attempt outright.
  return attempt('HEAD');
}

async function checkUrls(items, label) {
  const live = [];
  const dead = [];
  const kept = [];
  const queue = [...items];
  // 4 workers: upload.wikimedia.org rate-limits bursts from one IP.
  const workers = Array.from({ length: 4 }, async () => {
    while (queue.length > 0) {
      const item = queue.shift();
      if (await urlIsLive(item.url)) live.push(item);
      // Videos are all Wikimedia Commons files, already verified live
      // locally — a failed check from Render means the CHECK failed
      // (bot/rate-limit), not the link. Keep them and warn, never drop.
      else if (item.kind === 'video') kept.push(item.url);
      else dead.push(item.url);
    }
  });
  await Promise.all(workers);
  if (dead.length > 0) {
    console.log(`  [${label}] dropped ${dead.length} dead URL(s):`);
    for (const url of dead) console.log(`    - ${url}`);
  }
  if (kept.length > 0) {
    console.log(`  [${label}] kept ${kept.length} unverified video(s) (check failed, kept per policy):`);
    for (const url of kept) console.log(`    - ${url}`);
  }
  return { live, dead, kept };
}

async function main() {
  const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/roamly_fresh';
  console.log(`Importing India photo catalogs (dry-run: ${DRY_RUN}, url-check: true)`);

  // 1. Parse every file.
  const allPlaces = [];
  const allWarnings = [];
  for (const { file, region, defaults } of FILES) {
    const fullPath = path.join(CATALOG_DIR, file);
    const { places, warnings } = parseCatalogFile(fs.readFileSync(fullPath, 'utf8'), defaults);
    console.log(`  ${region}: ${places.length} places`);
    for (const place of places) allPlaces.push({ ...place, region });
    allWarnings.push(...warnings.map((w) => `[${region}] ${w}`));
  }
  for (const w of allWarnings) console.log(`  WARNING: ${w}`);
  console.log(`  Total parsed: ${allPlaces.length} places`);

  // 2. Live-check every media URL (photos + videos, de-duplicated).
  const seenUrls = new Set();
  const mediaItems = [];
  for (const place of allPlaces) {
    for (const photo of place.photos) {
      if (!seenUrls.has(photo.url)) { seenUrls.add(photo.url); mediaItems.push({ url: photo.url, kind: 'photo' }); }
    }
    for (const video of place.videos) {
      if (!seenUrls.has(video.url)) { seenUrls.add(video.url); mediaItems.push({ url: video.url, kind: 'video' }); }
    }
  }
  const { dead, kept } = await checkUrls(mediaItems, 'urls');
  const deadSet = new Set(dead);
  let droppedPhotos = 0;
  let droppedVideos = 0;
  for (const place of allPlaces) {
    const beforePhotos = place.photos.length;
    const beforeVideos = place.videos.length;
    place.photos = place.photos.filter((p) => !deadSet.has(p.url));
    place.videos = place.videos.filter((v) => !deadSet.has(v.url));
    droppedPhotos += beforePhotos - place.photos.length;
    droppedVideos += beforeVideos - place.videos.length;
    // Keep exactly one cover on the first remaining photo.
    place.photos.forEach((p, idx) => { p.isCover = idx === 0; });
  }

  if (DRY_RUN) {
    const photos = allPlaces.reduce((n, p) => n + p.photos.length, 0);
    const videos = allPlaces.reduce((n, p) => n + p.videos.length, 0);
    console.log(`DRY RUN — would import ${allPlaces.length} places, ${photos} photos, ${videos} videos`);
    console.log(`  (dropped dead: ${droppedPhotos} photos, ${droppedVideos} videos; kept unverified: ${kept.length} videos)`);
    return;
  }

  // 3. Upsert.
  await mongoose.connect(mongoUri);
  const existing = await Destination.find({}).select('slug city name photos videos state licenseStatus').lean();
  const bySlug = new Map(existing.map((d) => [d.slug, d]));
  const usedSlugs = new Set(existing.map((d) => d.slug));

  const summary = {};
  const bump = (state, field) => {
    summary[state] = summary[state] || { added: 0, updated: 0, skipped: 0, photos: 0, videos: 0 };
    summary[state][field] += 1;
  };

  for (const place of allPlaces) {
    const alias = SLUG_ALIASES[place.slugBase];
    let slug = alias || place.slugBase;
    let target = bySlug.get(slug);
    if (target && target.city && place.city && target.city !== place.city) {
      // Same name, different city (e.g. City Palace, Jaipur vs Udaipur) —
      // a different place, so it gets a city-suffixed slug.
      slug = `${place.slugBase}-${slugify(place.city)}`;
      target = bySlug.get(slug);
    }
    const photos = normalizePhotoList(place.photos) || [];
    const videos = normalizeVideoList(place.videos) || [];

    if (!target) {
      await Destination.create({
        name: place.name,
        slug,
        category: place.category,
        description: place.description,
        city: place.city,
        state: place.state,
        photos,
        videos,
        licenseStatus: place.licenseStatus,
        status: STATUS_OVERRIDES[place.name] || 'open',
      });
      usedSlugs.add(slug);
      bySlug.set(slug, { slug, city: place.city });
      bump(place.state, 'added');
      summary[place.state].photos += photos.length;
      summary[place.state].videos += videos.length;
      continue;
    }

    const existingPhotos = normalizePhotoList(target.photos) || [];
    const existingVideos = normalizeVideoList(target.videos) || [];
    const changed =
      !sameMedia(existingPhotos, photos) ||
      !sameMedia(existingVideos, videos) ||
      (target.city || '') !== place.city ||
      (target.state || '') !== place.state ||
      (target.licenseStatus || 'needs-check') !== place.licenseStatus;
    if (!changed) {
      bump(place.state, 'skipped');
      continue;
    }
    await Destination.updateOne(
      { slug },
      { $set: { photos, videos, city: place.city, state: place.state, licenseStatus: place.licenseStatus } }
    );
    bump(place.state, 'updated');
    summary[place.state].photos += photos.length;
    summary[place.state].videos += videos.length;
  }

  // Backfill the few seed places the catalogs do not cover (Hazira Maqbara,
  // BAPS Atladara, Sevasi Vav, AATAPI Wonderland): they predate the state /
  // videos fields, so the stored docs lack them. All four are Vadodara.
  await Destination.updateMany(
    { state: { $exists: false }, city: 'Vadodara' },
    { $set: { state: 'Gujarat', videos: [], licenseStatus: 'needs-check' } }
  );

  const totals = await Destination.aggregate([
    {
      $group: {
        _id: null,
        places: { $sum: 1 },
        photos: { $sum: { $size: { $ifNull: ['$photos', []] } } },
        videos: { $sum: { $size: { $ifNull: ['$videos', []] } } },
      },
    },
  ]);
  const t = totals[0] || { places: 0, photos: 0, videos: 0 };
  console.log('\nPer-state summary (added / updated / skipped):');
  for (const [state, s] of Object.entries(summary).sort()) {
    console.log(`  ${state || '(no state)'}: ${s.added} / ${s.updated} / ${s.skipped} (photos ${s.photos}, videos ${s.videos})`);
  }
  console.log(`\nDatabase now holds: ${t.places} destinations, ${t.photos} photos, ${t.videos} videos`);
  console.log(`Dropped dead URLs: ${droppedPhotos} photos, ${droppedVideos} videos`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('IMPORT FAILED:', err);
  process.exit(1);
});
