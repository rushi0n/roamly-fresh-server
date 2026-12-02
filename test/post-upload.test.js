'use strict';

// Post device-photo upload (round 5 tester fix): POST /posts accepts
// `mediaData` (data:image/...;base64, same validator and 2MB cap as
// stories) so a user can share their own journey photo. The photo is
// served back as mediaUrls[0] in the feed, explore, single-post and
// admin journeys responses.
//
// NOTE: node --test runs test files in parallel processes against the
// same default test DB, so this file uses its own database.
process.env.MONGO_URI_TEST = 'mongodb://127.0.0.1:27017/roamly_fresh_test_post_upload';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const Post = require('../src/models/Post');

const { request, app } = h;

before(async () => {
  await h.connect();
});

after(async () => {
  await h.disconnect();
});

beforeEach(async () => {
  await h.clean();
  await Post.deleteMany({});
});

// A real 1x1 transparent PNG.
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('POST /api/v1/posts with mediaData (device photo)', () => {
  it('accepts a device photo and serves it back as mediaUrls[0]', async () => {
    const author = await h.createUser();
    const created = await request(app)
      .post('/api/v1/posts')
      .set(h.authHeader(author))
      .send({ caption: 'My own photo', mediaData: TINY_PNG });
    assert.equal(created.status, 201);
    assert.equal(created.body.data.mediaUrls[0], TINY_PNG);
    assert.equal(created.body.data.caption, 'My own photo');

    // The author sees it in the feed with the photo attached.
    const feed = await request(app).get('/api/v1/posts/explore').set(h.authHeader(author));
    assert.equal(feed.status, 200);
    assert.equal(feed.body.data.length, 1);
    assert.equal(feed.body.data[0].mediaUrls[0], TINY_PNG);
  });

  it('keeps bundled/URL photos alongside a device photo', async () => {
    const author = await h.createUser();
    const created = await request(app)
      .post('/api/v1/posts')
      .set(h.authHeader(author))
      .send({
        caption: 'Mixed media',
        mediaUrls: ['assets/images/destinations/laxmi-vilas-palace-1.jpg'],
        mediaData: TINY_PNG,
      });
    assert.equal(created.status, 201);
    assert.deepEqual(created.body.data.mediaUrls, [
      TINY_PNG,
      'assets/images/destinations/laxmi-vilas-palace-1.jpg',
    ]);
  });

  it('rejects a non-image data URI and an over-2MB photo', async () => {
    const author = await h.createUser();
    const header = h.authHeader(author);
    const notImage = await request(app)
      .post('/api/v1/posts')
      .set(header)
      .send({ caption: 'Not a photo', mediaData: 'data:text/plain;base64,aGVsbG8=' });
    assert.equal(notImage.status, 400);
    const big = `data:image/png;base64,${Buffer.alloc(2 * 1024 * 1024 + 1, 0).toString('base64')}`;
    const tooBig = await request(app)
      .post('/api/v1/posts')
      .set(header)
      .send({ caption: 'Too big', mediaData: big });
    assert.equal(tooBig.status, 400);
  });

  it('still requires some media, and still accepts URL-only posts', async () => {
    const author = await h.createUser();
    const header = h.authHeader(author);
    const none = await request(app)
      .post('/api/v1/posts')
      .set(header)
      .send({ caption: 'No photo at all' });
    assert.equal(none.status, 400);
    const urlOnly = await request(app)
      .post('/api/v1/posts')
      .set(header)
      .send({ caption: 'URL photo', mediaUrls: ['https://example.com/photo.jpg'] });
    assert.equal(urlOnly.status, 201);
    assert.deepEqual(urlOnly.body.data.mediaUrls, ['https://example.com/photo.jpg']);
  });
});
