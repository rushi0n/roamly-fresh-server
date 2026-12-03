'use strict';

// India data round (Dec 2026): photo-object destinations, state/city
// filters, catalog parser, admin place create/patch.
//
// NOTE: node --test runs test files in parallel processes against the
// same default test DB, so this file uses its own database.
process.env.MONGO_URI_TEST = 'mongodb://127.0.0.1:27017/roamly_fresh_test_india_data';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const h = require('./helpers');
const Destination = require('../src/models/Destination');
const { parseCatalogFile } = require('../scripts/india-photos-parser');
const {
  normalizePhotoList,
  normalizeVideoList,
  computeLicenseStatus,
} = require('../src/utils/destinationMedia');

const { request, app } = h;

const CATALOG_DIR = path.join(
  __dirname, '..', '..', '..', 'goals', 'roamly-travel-social-platform', 'files'
);

before(async () => {
  await h.connect();
});

after(async () => {
  await h.disconnect();
});

beforeEach(async () => {
  await h.clean();
});

async function seedPlaces() {
  const places = [
    {
      name: 'Taj Mahal',
      slug: 'taj-mahal',
      category: 'Heritage',
      description: 'Marble mausoleum.',
      city: 'Agra',
      state: 'Uttar Pradesh',
      photos: [
        { url: 'https://example.com/taj1.jpg', caption: 'Front view', source: 'https://example.com', license: 'unknown', isCover: true },
        { url: 'https://upload.wikimedia.org/wikipedia/commons/taj2.jpg', caption: 'Side view', source: 'https://commons.wikimedia.org/wiki/File:Taj', license: 'free', isCover: false },
      ],
      videos: [
        { url: 'https://upload.wikimedia.org/wikipedia/commons/taj.webm', source: 'https://commons.wikimedia.org/wiki/File:Taj.webm', license: 'free' },
      ],
      licenseStatus: 'needs-check',
    },
    {
      name: 'City Palace',
      slug: 'city-palace',
      category: 'Palace / Heritage',
      description: 'Jaipur royal residence.',
      city: 'Jaipur',
      state: 'Rajasthan',
      photos: ['https://example.com/jaipur-palace.jpg'],
      licenseStatus: 'needs-check',
    },
    {
      name: 'City Palace',
      slug: 'city-palace-udaipur',
      category: 'Palace / Heritage',
      description: 'Udaipur palace complex.',
      city: 'Udaipur',
      state: 'Rajasthan',
      photos: [],
      licenseStatus: 'needs-check',
    },
    {
      name: 'Laxmi Vilas Palace',
      slug: 'laxmi-vilas-palace',
      category: 'Palace / Heritage',
      description: 'Grand royal palace.',
      city: 'Vadodara',
      state: 'Gujarat',
      // Legacy shape: plain string photos (the original seed format).
      photos: ['assets/images/destinations/laxmi-vilas-palace-1.jpg'],
      licenseStatus: 'needs-check',
    },
  ];
  for (const p of places) await Destination.create(p);
  return places;
}

describe('catalog parser (real files)', () => {
  it('parses all 7 files: 197 places, 591 photos, 47 videos', () => {
    const files = [
      'india-photos/north-india-photos.md',
      'india-photos/west-india-photos.md',
      'india-photos/central-india-photos.md',
      'india-photos/east-india-photos.md',
      'india-photos/south-india-photos.md',
      'india-photos/northeast-india-photos.md',
      'vadodara-destinations-photos.md',
    ];
    let places = 0;
    let photos = 0;
    let videos = 0;
    for (const file of files) {
      const text = fs.readFileSync(path.join(CATALOG_DIR, file), 'utf8');
      const defaults = file.startsWith('vadodara')
        ? { city: 'Vadodara', state: 'Gujarat' }
        : undefined;
      const { places: parsed, warnings } = parseCatalogFile(text, defaults);
      assert.equal(warnings.length, 0, `${file}: ${warnings.join('; ')}`);
      places += parsed.length;
      photos += parsed.reduce((n, p) => n + p.photos.length, 0);
      videos += parsed.reduce((n, p) => n + p.videos.length, 0);
    }
    assert.equal(places, 197);
    assert.equal(photos, 591);
    assert.equal(videos, 47);
  });

  it('resolves city/state across the different file formats', () => {
    const north = parseCatalogFile(
      fs.readFileSync(path.join(CATALOG_DIR, 'india-photos/north-india-photos.md'), 'utf8')
    ).places;
    const dal = north.find((p) => p.name === 'Dal Lake');
    assert.equal(dal.city, 'Srinagar');
    assert.equal(dal.state, 'Jammu & Kashmir');
    const lotus = north.find((p) => p.name === 'Lotus Temple');
    assert.equal(lotus.city, 'New Delhi');
    assert.equal(lotus.state, 'Delhi');

    const west = parseCatalogFile(
      fs.readFileSync(path.join(CATALOG_DIR, 'india-photos/west-india-photos.md'), 'utf8')
    ).places;
    const palaces = west.filter((p) => p.name === 'City Palace');
    assert.equal(palaces.length, 2);
    assert.deepEqual(palaces.map((p) => p.city).sort(), ['Jaipur', 'Udaipur']);
    assert.equal(west.find((p) => p.name === 'Amber Fort').city, 'Jaipur');

    const ne = parseCatalogFile(
      fs.readFileSync(path.join(CATALOG_DIR, 'india-photos/northeast-india-photos.md'), 'utf8')
    ).places;
    assert.equal(ne.find((p) => p.name === 'Living Root Bridges').city, 'Nongriat');
    assert.equal(ne.find((p) => p.name === 'Dzukou Valley').city, 'Kohima');

    const vad = parseCatalogFile(
      fs.readFileSync(path.join(CATALOG_DIR, 'vadodara-destinations-photos.md'), 'utf8'),
      { city: 'Vadodara', state: 'Gujarat' }
    ).places;
    assert.equal(vad.length, 18);
    assert.ok(vad.every((p) => p.city === 'Vadodara' && p.state === 'Gujarat'));
    assert.equal(vad.find((p) => p.name === 'Laxmi Vilas Palace').photos.length, 3);
  });

  it('marks Wikimedia media free and everything else unknown', () => {
    const south = parseCatalogFile(
      fs.readFileSync(path.join(CATALOG_DIR, 'india-photos/south-india-photos.md'), 'utf8')
    ).places;
    const tirumala = south.find((p) => p.name.startsWith('Tirumala Temple'));
    assert.ok(tirumala.videos.length >= 1);
    assert.ok(tirumala.videos.every((v) => v.license === 'free'));
    assert.equal(tirumala.licenseStatus, 'needs-check'); // photos are not all free
  });
});

describe('photo normalization', () => {
  it('normalizes string photos to objects with a cover on save + read', async () => {
    await seedPlaces();
    const doc = await Destination.findOne({ slug: 'laxmi-vilas-palace' });
    assert.equal(typeof doc.photos[0], 'object');
    assert.equal(doc.photos[0].url, 'assets/images/destinations/laxmi-vilas-palace-1.jpg');
    assert.equal(doc.photos[0].isCover, true);
    // The API shape (toJSON) is objects too.
    const json = doc.toJSON();
    assert.equal(json.photos[0].url, 'assets/images/destinations/laxmi-vilas-palace-1.jpg');
    assert.equal(json.photos[0].caption, '');
  });

  it('normalizePhotoList flags the first photo as cover', () => {
    const out = normalizePhotoList(['https://a.example/1.jpg', 'https://a.example/2.jpg']);
    assert.equal(out[0].isCover, true);
    assert.equal(out[1].isCover, false);
    assert.equal(out[0].license, 'unknown');
  });

  it('computeLicenseStatus is verified only when all media is free', () => {
    assert.equal(
      computeLicenseStatus(
        [{ license: 'free' }],
        [{ license: 'free' }]
      ),
      'verified'
    );
    assert.equal(
      computeLicenseStatus(
        [{ license: 'free' }, { license: 'unknown' }],
        []
      ),
      'needs-check'
    );
    assert.equal(computeLicenseStatus([], []), 'needs-check');
    assert.equal(normalizeVideoList(['https://upload.wikimedia.org/x.webm'])[0].license, 'free');
  });
});

describe('destinations API: state/city filters + full gallery', () => {
  it('filters by state and city, case-insensitively', async () => {
    await seedPlaces();
    const byState = await request(app).get('/api/v1/destinations?state=rajasthan&limit=100');
    assert.equal(byState.status, 200);
    assert.equal(byState.body.data.length, 2);
    assert.ok(byState.body.data.every((d) => d.state === 'Rajasthan'));

    const byCity = await request(app).get('/api/v1/destinations?city=JAIPUR&limit=100');
    assert.equal(byCity.status, 200);
    assert.equal(byCity.body.data.length, 1);
    assert.equal(byCity.body.data[0].city, 'Jaipur');

    const both = await request(app).get('/api/v1/destinations?state=Rajasthan&city=Udaipur&limit=100');
    assert.equal(both.body.data.length, 1);
    assert.equal(both.body.data[0].slug, 'city-palace-udaipur');

    const none = await request(app).get('/api/v1/destinations?state=Kerala&limit=100');
    assert.equal(none.body.data.length, 0);
  });

  it('GET /destinations/:slug returns photo objects + videos', async () => {
    await seedPlaces();
    const res = await request(app).get('/api/v1/destinations/taj-mahal');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.photos.length, 2);
    assert.equal(res.body.data.photos[0].url, 'https://example.com/taj1.jpg');
    assert.equal(res.body.data.photos[0].caption, 'Front view');
    assert.equal(res.body.data.photos[0].isCover, true);
    assert.equal(res.body.data.videos.length, 1);
    assert.equal(res.body.data.videos[0].license, 'free');
    assert.equal(res.body.data.state, 'Uttar Pradesh');
  });
});

describe('admin places: create + patch', () => {
  it('creates a place with photo objects, videos, state and licenseStatus', async () => {
    const admin = await h.createAdmin();
    const res = await request(app)
      .post('/api/v1/admin/places')
      .set(h.authHeader(admin))
      .send({
        name: 'Test Falls',
        category: 'Nature',
        description: 'A test waterfall.',
        city: 'Testville',
        state: 'Test Pradesh',
        photos: [
          { url: 'https://example.com/falls1.jpg', caption: 'Wide view', source: 'https://example.com', license: 'unknown' },
          'https://upload.wikimedia.org/wikipedia/commons/falls2.jpg',
        ],
        videos: [{ url: 'https://upload.wikimedia.org/wikipedia/commons/falls.webm', source: 'https://commons.wikimedia.org/wiki/File:Falls.webm', license: 'free' }],
      });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.photos.length, 2);
    assert.equal(res.body.data.photos[0].caption, 'Wide view');
    assert.equal(res.body.data.photos[0].isCover, true);
    assert.equal(res.body.data.photos[1].license, 'free');
    assert.equal(res.body.data.videos.length, 1);
    assert.equal(res.body.data.state, 'Test Pradesh');
    assert.equal(res.body.data.licenseStatus, 'needs-check');
  });

  it('computes licenseStatus verified when all media is free', async () => {
    const admin = await h.createAdmin();
    const res = await request(app)
      .post('/api/v1/admin/places')
      .set(h.authHeader(admin))
      .send({
        name: 'Free Place',
        category: 'Heritage',
        description: 'All media free.',
        city: 'Freeville',
        state: 'Free State',
        photos: [{ url: 'https://upload.wikimedia.org/wikipedia/commons/free.jpg', license: 'free' }],
        videos: [],
      });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.licenseStatus, 'verified');
  });

  it('rejects non-array photos and non-http(s) URLs', async () => {
    const admin = await h.createAdmin();
    const badArray = await request(app)
      .post('/api/v1/admin/places')
      .set(h.authHeader(admin))
      .send({ name: 'X', category: 'Heritage', description: 'd', photos: 'not-an-array' });
    assert.equal(badArray.status, 400);

    const badUrl = await request(app)
      .post('/api/v1/admin/places')
      .set(h.authHeader(admin))
      .send({ name: 'X', category: 'Heritage', description: 'd', photos: ['ftp://example.com/x.jpg'] });
    assert.equal(badUrl.status, 400);

    const badVideo = await request(app)
      .post('/api/v1/admin/places')
      .set(h.authHeader(admin))
      .send({ name: 'X', category: 'Heritage', description: 'd', videos: [{ url: 'notaurl' }] });
    assert.equal(badVideo.status, 400);
  });

  it('PATCH replaces photos/videos/state and recomputes licenseStatus', async () => {
    await seedPlaces();
    const admin = await h.createAdmin();
    const taj = await Destination.findOne({ slug: 'taj-mahal' });

    const res = await request(app)
      .patch(`/api/v1/admin/places/${taj._id}`)
      .set(h.authHeader(admin))
      .send({
        state: 'Uttar Pradesh',
        photos: [{ url: 'https://upload.wikimedia.org/wikipedia/commons/taj-new.jpg', caption: 'New', source: 'https://commons.wikimedia.org', license: 'free' }],
        videos: [],
      });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.photos.length, 1);
    assert.equal(res.body.data.photos[0].caption, 'New');
    assert.equal(res.body.data.photos[0].isCover, true);
    assert.equal(res.body.data.videos.length, 0);
    assert.equal(res.body.data.licenseStatus, 'verified');

    const stored = await Destination.findById(taj._id);
    assert.equal(stored.photos.length, 1);
    assert.equal(stored.photos[0].url, 'https://upload.wikimedia.org/wikipedia/commons/taj-new.jpg');
  });

  it('PATCH 404s for an unknown place and 403s for a non-admin', async () => {
    await seedPlaces();
    const admin = await h.createAdmin();
    const user = await h.createUser({ username: 'plainuser', email: 'plain@roamly.test' });
    const fakeId = '507f1f77bcf86cd799439011';
    const notFound = await request(app)
      .patch(`/api/v1/admin/places/${fakeId}`)
      .set(h.authHeader(admin))
      .send({ state: 'X' });
    assert.equal(notFound.status, 404);

    const taj = await Destination.findOne({ slug: 'taj-mahal' });
    const forbidden = await request(app)
      .patch(`/api/v1/admin/places/${taj._id}`)
      .set(h.authHeader(user))
      .send({ state: 'X' });
    assert.equal(forbidden.status, 403);
  });

  it('GET /admin/places lists places with a licenseStatus filter', async () => {
    await seedPlaces();
    const admin = await h.createAdmin();
    const res = await request(app)
      .get('/api/v1/admin/places?licenseStatus=needs-check&limit=100')
      .set(h.authHeader(admin));
    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 4);
    const q = await request(app)
      .get('/api/v1/admin/places?q=udaipur&limit=100')
      .set(h.authHeader(admin));
    assert.equal(q.body.data.length, 1);
    assert.equal(q.body.data[0].slug, 'city-palace-udaipur');
  });
});
