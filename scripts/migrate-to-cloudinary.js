'use strict';

// Migrate destination photos/videos from hotlinked source URLs to Cloudinary.
//
//   node scripts/migrate-to-cloudinary.js [--dry-run]
//
// For every Destination, each photo/video whose URL is NOT already on
// Cloudinary (res.cloudinary.com) is uploaded from its remote URL to
// Cloudinary (folder roamly/destinations/<slug>/, public_id photo-N /
// video-N), then the DB record is updated: url becomes the Cloudinary
// secure_url, the old URL is kept in originalUrl (rollback), and the
// Cloudinary asset id is kept in cloudinaryPublicId. Captions, sources,
// licences and the cover flag are left exactly as they are.
//
// Idempotent: re-running skips anything already on Cloudinary, so a
// half-finished run can simply be run again. Nothing is ever deleted:
// destinations are never removed, and a failed upload is logged with its
// URL and reason and left untouched (never dropped).
//
//   --dry-run   lists what would be uploaded / skipped and exits. It only
//               READS the database (no writes) and never calls Cloudinary,
//               so it works without Cloudinary keys.
//
// Requires CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and
// CLOUDINARY_API_SECRET (same names as in .env / the Render dashboard).
// Without them the script refuses to run — it will not start uploading
// and then fail halfway. Run it once against local MongoDB first, then
// against the live database (see cloudinary-setup.md).

require('dotenv').config();
const mongoose = require('mongoose');
const cloudinary = require('../src/config/cloudinary');
const Destination = require('../src/models/Destination');

const DRY_RUN = process.argv.includes('--dry-run');
const CONCURRENCY = 3;
const CLOUDINARY_HOST = 'res.cloudinary.com';

const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;

if (!DRY_RUN && (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET)) {
  console.error('ERROR: Cloudinary is not configured.');
  console.error(
    'Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET ' +
      'in .env (local) or in the Render dashboard (live) — see cloudinary-setup.md — then re-run.'
  );
  process.exit(1);
}

function isHttpUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    const u = new URL(value.trim());
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.host.length > 0;
  } catch (_) {
    return false;
  }
}

function isCloudinaryUrl(url) {
  return typeof url === 'string' && url.includes(CLOUDINARY_HOST);
}

function formatBytes(n) {
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${n} B`;
}

// One media item: { kind: 'photo'|'video', index, entry } where entry is the
// stored photo object (or legacy string) / video object.
async function migrateItem(dest, item) {
  const rawUrl = typeof item.entry === 'string' ? item.entry : item.entry.url;
  const url = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!url) return { status: 'skipped', reason: 'empty URL' };
  if (isCloudinaryUrl(url)) return { status: 'skipped', reason: 'already on Cloudinary' };
  if (!isHttpUrl(url)) return { status: 'skipped', reason: 'local path, not a remote URL' };
  if (DRY_RUN) return { status: 'would-upload' };

  const isPhoto = item.kind === 'photo';
  try {
    const result = await cloudinary.uploader.upload(url, {
      folder: `roamly/destinations/${dest.slug}`,
      public_id: `${isPhoto ? 'photo' : 'video'}-${item.index + 1}`,
      resource_type: isPhoto ? 'image' : 'video',
      overwrite: true,
      // Big Commons videos can be slow to fetch; 5 min for video, 2 for photos.
      timeout: isPhoto ? 120000 : 300000,
    });
    return {
      status: 'uploaded',
      secureUrl: result.secure_url,
      publicId: result.public_id,
      bytes: result.bytes || 0,
    };
  } catch (err) {
    return { status: 'failed', reason: err && err.message ? err.message : String(err) };
  }
}

async function main() {
  const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/roamly_fresh';
  console.log(`Cloudinary migration (dry-run: ${DRY_RUN})`);
  console.log(`  DB: ${mongoUri.replace(/:\/\/[^@]+@/, '://***@')}`);

  await mongoose.connect(mongoUri);
  const destinations = await Destination.find({}).lean();
  console.log(`  ${destinations.length} destinations`);

  const totals = {
    photos: { uploaded: 0, wouldUpload: 0, skipped: 0, failed: 0 },
    videos: { uploaded: 0, wouldUpload: 0, skipped: 0, failed: 0 },
    bytes: 0,
  };
  const failures = [];

  // Flat work queue so uploads run with a little concurrency; results are
  // written back per destination afterwards.
  const jobs = [];
  for (const dest of destinations) {
    (dest.photos || []).forEach((entry, index) => {
      jobs.push({ dest, kind: 'photo', index, entry });
    });
    (dest.videos || []).forEach((entry, index) => {
      jobs.push({ dest, kind: 'video', index, entry });
    });
  }
  console.log(`  ${jobs.length} media items to check`);

  const results = new Map(); // dest._id -> { photos: [...], videos: [...] }
  for (const dest of destinations) {
    results.set(String(dest._id), {
      photos: (dest.photos || []).map(() => null),
      videos: (dest.videos || []).map(() => null),
    });
  }

  let next = 0;
  async function worker() {
    while (next < jobs.length) {
      const job = jobs[next++];
      const res = await migrateItem(job.dest, job);
      results.get(String(job.dest._id))[job.kind === 'photo' ? 'photos' : 'videos'][job.index] = res;
      const bucket = job.kind === 'photo' ? totals.photos : totals.videos;
      if (res.status === 'uploaded') {
        bucket.uploaded += 1;
        totals.bytes += res.bytes || 0;
      } else if (res.status === 'would-upload') {
        bucket.wouldUpload += 1;
      } else if (res.status === 'failed') {
        bucket.failed += 1;
        const url = typeof job.entry === 'string' ? job.entry : job.entry.url;
        failures.push({ slug: job.dest.slug, kind: job.kind, url, reason: res.reason });
      } else {
        bucket.skipped += 1;
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  // Write back per destination (real run only): rebuild the arrays with the
  // migrated URLs, keeping every other field untouched.
  if (!DRY_RUN) {
    let updated = 0;
    for (const dest of destinations) {
      const res = results.get(String(dest._id));
      let changed = false;
      const newPhotos = (dest.photos || []).map((entry, i) => {
        const r = res.photos[i];
        if (r && r.status === 'uploaded') {
          changed = true;
          const base =
            typeof entry === 'string'
              ? { url: entry, caption: '', source: '', license: 'unknown', isCover: i === 0 }
              : { ...entry };
          return {
            ...base,
            url: r.secureUrl,
            originalUrl: typeof entry === 'string' ? entry : entry.url,
            cloudinaryPublicId: r.publicId,
          };
        }
        return entry;
      });
      const newVideos = (dest.videos || []).map((entry, i) => {
        const r = res.videos[i];
        if (r && r.status === 'uploaded') {
          changed = true;
          return {
            ...entry,
            url: r.secureUrl,
            originalUrl: entry.url,
            cloudinaryPublicId: r.publicId,
          };
        }
        return entry;
      });
      if (changed) {
        await Destination.updateOne(
          { _id: dest._id },
          { $set: { photos: newPhotos, videos: newVideos } }
        );
        updated += 1;
      }
    }
    console.log(`  updated ${updated} destination(s) in the database`);
  }

  if (failures.length > 0) {
    console.log(`  FAILED (${failures.length} — left untouched, safe to re-run):`);
    for (const f of failures) {
      console.log(`    - [${f.slug}] ${f.kind}: ${f.url}`);
      console.log(`      reason: ${f.reason}`);
    }
  }

  console.log('--- summary ---');
  const p = totals.photos;
  const v = totals.videos;
  if (DRY_RUN) {
    console.log(`  photos: ${p.wouldUpload} would upload, ${p.skipped} skipped`);
    console.log(`  videos: ${v.wouldUpload} would upload, ${v.skipped} skipped`);
  } else {
    console.log(`  photos: ${p.uploaded} uploaded, ${p.skipped} skipped, ${p.failed} failed`);
    console.log(`  videos: ${v.uploaded} uploaded, ${v.skipped} skipped, ${v.failed} failed`);
    console.log(`  uploaded data: ${formatBytes(totals.bytes)}`);
  }
  console.log(`  destinations: ${destinations.length}`);

  await mongoose.disconnect();

  if (!DRY_RUN && failures.length > 0) {
    console.log(
      'Finished with failures. The failed items were NOT changed — fix the cause ' +
        '(usually a dead source link or a file over the free-plan size limit) and re-run; ' +
        'items already on Cloudinary are skipped.'
    );
    process.exit(1);
  }
  console.log('Done.');
}

main().catch((err) => {
  console.error('Migration failed:', err && err.message ? err.message : err);
  mongoose.disconnect().finally(() => process.exit(1));
});
