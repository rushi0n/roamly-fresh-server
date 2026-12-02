'use strict';

// Story photo uploads (base64 data URI, no Cloudinary) + the Visited
// list inside Want to Go (mark visited moves a place out of saved;
// saving it again moves it back).
//
// NOTE: node --test runs test files in parallel processes against the
// same default test DB, so this file uses its own database — otherwise
// the other files' beforeEach clean() deletes this file's users
// mid-test (flaky 404s / duplicate-key errors).
process.env.MONGO_URI_TEST = 'mongodb://127.0.0.1:27017/roamly_fresh_test_upload_visited';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const Story = require('../src/models/Story');
const Destination = require('../src/models/Destination');

const { request, app } = h;

before(async () => {
  await h.connect();
});

after(async () => {
  await h.disconnect();
});

beforeEach(async () => {
  await h.clean();
  await Story.deleteMany({});
});

// A real 1x1 transparent PNG.
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function makeDestination() {
  return Destination.create({
    name: 'Test Palace',
    slug: 'test-palace',
    category: 'Palace',
    description: 'A test place.',
    photos: ['assets/images/destinations/laxmi-vilas-palace-1.jpg'],
  });
}

describe('POST /api/v1/stories with mediaData (device photo / camera)', () => {
  it('accepts a real image as a data URI and serves it back as imageUrl', async () => {
    const author = await h.createUser({ username: 'author', email: 'au@roamly.test' });
    const header = h.authHeader(author);

    const created = await request(app)
      .post('/api/v1/stories')
      .set(header)
      .send({ mediaData: TINY_PNG, caption: 'From my phone', durationHours: 48 });
    assert.equal(created.status, 201);
    assert.ok(created.body.data.imageUrl.startsWith('data:image/png;base64,'));
    assert.equal(created.body.data.caption, 'From my phone');

    // The uploaded story shows up in the feed with the same image.
    const feed = await request(app).get('/api/v1/stories/feed').set(header);
    assert.equal(feed.status, 200);
    assert.equal(feed.body.data.length, 1);
    assert.equal(feed.body.data[0].stories[0].imageUrl, TINY_PNG);
  });

  it('rejects non-images, wrong mimes and over-2MB uploads with 400', async () => {
    const author = await h.createUser({ username: 'author', email: 'au@roamly.test' });
    const header = h.authHeader(author);

    // Base64 of plain text labelled as a PNG — not a real image.
    const notAnImage =
      'data:image/png;base64,' + Buffer.from('hello world, not an image').toString('base64');
    const bad = await request(app)
      .post('/api/v1/stories')
      .set(header)
      .send({ mediaData: notAnImage });
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error.code, 'VALIDATION_ERROR');

    // Wrong mime type entirely.
    const wrongMime =
      'data:text/plain;base64,' + Buffer.from('hello').toString('base64');
    const wrong = await request(app)
      .post('/api/v1/stories')
      .set(header)
      .send({ mediaData: wrongMime });
    assert.equal(wrong.status, 400);

    // A PNG-magic buffer over the 2MB cap.
    const big = Buffer.alloc(2 * 1024 * 1024 + 1, 0);
    big[0] = 0x89; big[1] = 0x50; big[2] = 0x4e; big[3] = 0x47; // PNG magic
    const tooBig =
      'data:image/png;base64,' + big.toString('base64');
    const over = await request(app)
      .post('/api/v1/stories')
      .set(header)
      .send({ mediaData: tooBig });
    assert.equal(over.status, 400);

    // Neither imageUrl nor mediaData — still a 400, not a crash.
    const neither = await request(app).post('/api/v1/stories').set(header).send({});
    assert.equal(neither.status, 400);
  });
});

describe('Visited destinations (Want to Go management)', () => {
  it('marking visited moves a place out of saved; saving moves it back; remove clears it', async () => {
    const user = await h.createUser({ username: 'traveller', email: 'tr@roamly.test' });
    const header = h.authHeader(user);
    const dest = await makeDestination();
    const id = dest._id.toString();

    // Save it — it is in Want to Go, not in Visited.
    const saved = await request(app)
      .post('/api/v1/users/me/saved-destinations')
      .set(header)
      .send({ destinationId: id });
    assert.equal(saved.status, 201);
    let list = await request(app).get('/api/v1/users/me/saved-destinations').set(header);
    assert.equal(list.body.data.length, 1);
    list = await request(app).get('/api/v1/users/me/visited-destinations').set(header);
    assert.equal(list.body.data.length, 0);

    // Mark visited — it leaves Want to Go and appears in Visited.
    const visited = await request(app)
      .post('/api/v1/users/me/visited-destinations')
      .set(header)
      .send({ destinationId: id });
    assert.equal(visited.status, 201);
    list = await request(app).get('/api/v1/users/me/saved-destinations').set(header);
    assert.equal(list.body.data.length, 0);
    list = await request(app).get('/api/v1/users/me/visited-destinations').set(header);
    assert.equal(list.body.data.length, 1);
    assert.equal(list.body.data[0]._id, id);

    // Marking visited again does not duplicate it.
    await request(app)
      .post('/api/v1/users/me/visited-destinations')
      .set(header)
      .send({ destinationId: id });
    list = await request(app).get('/api/v1/users/me/visited-destinations').set(header);
    assert.equal(list.body.data.length, 1);

    // Saving it again moves it back to Want to Go, out of Visited.
    await request(app)
      .post('/api/v1/users/me/saved-destinations')
      .set(header)
      .send({ destinationId: id });
    list = await request(app).get('/api/v1/users/me/saved-destinations').set(header);
    assert.equal(list.body.data.length, 1);
    list = await request(app).get('/api/v1/users/me/visited-destinations').set(header);
    assert.equal(list.body.data.length, 0);

    // Remove from Visited drops it from both lists.
    await request(app)
      .post('/api/v1/users/me/visited-destinations')
      .set(header)
      .send({ destinationId: id });
    const removed = await request(app)
      .delete(`/api/v1/users/me/visited-destinations/${id}`)
      .set(header);
    assert.equal(removed.status, 200);
    list = await request(app).get('/api/v1/users/me/visited-destinations').set(header);
    assert.equal(list.body.data.length, 0);
    list = await request(app).get('/api/v1/users/me/saved-destinations').set(header);
    assert.equal(list.body.data.length, 0);
  });

  it('visited endpoints validate ids and require login', async () => {
    const user = await h.createUser({ username: 'traveller', email: 'tr@roamly.test' });
    const header = h.authHeader(user);
    const dest = await makeDestination();

    const badId = await request(app)
      .post('/api/v1/users/me/visited-destinations')
      .set(header)
      .send({ destinationId: 'not-an-id' });
    assert.equal(badId.status, 400);

    const unknown = await request(app)
      .post('/api/v1/users/me/visited-destinations')
      .set(header)
      .send({ destinationId: '000000000000000000000000' });
    assert.equal(unknown.status, 404);

    const guest = await request(app)
      .get('/api/v1/users/me/visited-destinations');
    assert.equal(guest.status, 401);

    // Visiting a place that was never saved still works.
    const direct = await request(app)
      .post('/api/v1/users/me/visited-destinations')
      .set(header)
      .send({ destinationId: dest._id.toString() });
    assert.equal(direct.status, 201);
  });
});
