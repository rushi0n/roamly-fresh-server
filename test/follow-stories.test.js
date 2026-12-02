'use strict';

// Follow isFollowing flags + counts, and the stories system (24h expiry).
//
// NOTE: node --test runs test files in parallel processes against the
// same default test DB, so this file uses its own database — otherwise
// the other file's beforeEach clean() deletes this file's users mid-test
// (flaky 404s / duplicate-key errors).
process.env.MONGO_URI_TEST = 'mongodb://127.0.0.1:27017/roamly_fresh_test_follow_stories';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const Follow = require('../src/models/Follow');
const Story = require('../src/models/Story');

const { request, app } = h;

before(async () => {
  await h.connect();
});

after(async () => {
  await h.disconnect();
});

beforeEach(async () => {
  await h.clean();
  await Follow.deleteMany({});
  await Story.deleteMany({});
});

async function loginAs(user) {
  return h.authHeader(user);
}

describe('GET /api/v1/users/:username isFollowing', () => {
  it('guest sees false; stranger sees false; after follow sees true; after unfollow false; own profile false', async () => {
    const aarav = await h.createUser({ username: 'aarav', email: 'a@roamly.test' });
    const meera = await h.createUser({ username: 'meera', email: 'm@roamly.test' });

    const guest = await request(app).get('/api/v1/users/meera');
    assert.equal(guest.status, 200);
    assert.equal(guest.body.data.isFollowing, false);

    const stranger = await request(app)
      .get('/api/v1/users/meera')
      .set(await loginAs(aarav));
    assert.equal(stranger.body.data.isFollowing, false);

    const followed = await request(app)
      .post('/api/v1/users/meera/follow')
      .set(await loginAs(aarav));
    assert.equal(followed.status, 201);
    assert.equal(followed.body.data.following, true);
    assert.equal(followed.body.data.followersCount, 1);
    assert.equal(followed.body.data.followingCount, 1);

    const nowFollowing = await request(app)
      .get('/api/v1/users/meera')
      .set(await loginAs(aarav));
    assert.equal(nowFollowing.body.data.isFollowing, true);
    assert.equal(nowFollowing.body.data.followersCount, 1);

    const me = await request(app).get('/api/v1/users/me').set(await loginAs(aarav));
    assert.equal(me.body.data.followingCount, 1);

    const unfollowed = await request(app)
      .delete('/api/v1/users/meera/follow')
      .set(await loginAs(aarav));
    assert.equal(unfollowed.status, 200);
    assert.equal(unfollowed.body.data.following, false);
    assert.equal(unfollowed.body.data.followersCount, 0);
    assert.equal(unfollowed.body.data.followingCount, 0);

    const afterUnfollow = await request(app)
      .get('/api/v1/users/meera')
      .set(await loginAs(aarav));
    assert.equal(afterUnfollow.body.data.isFollowing, false);
    assert.equal(afterUnfollow.body.data.followersCount, 0);

    const own = await request(app)
      .get('/api/v1/users/aarav')
      .set(await loginAs(aarav));
    assert.equal(own.body.data.isFollowing, false);
  });

  it('follow is idempotent — second follow does not double-count', async () => {
    const aarav = await h.createUser({ username: 'aarav', email: 'a@roamly.test' });
    await h.createUser({ username: 'meera', email: 'm@roamly.test' });

    await request(app).post('/api/v1/users/meera/follow').set(await loginAs(aarav));
    const again = await request(app)
      .post('/api/v1/users/meera/follow')
      .set(await loginAs(aarav));
    assert.equal(again.status, 200);
    assert.equal(again.body.data.followersCount, 1);
    assert.equal(again.body.data.followingCount, 1);

    const target = await h.User.findOne({ username: 'meera' });
    assert.equal(target.followersCount, 1);
    const me = await h.User.findOne({ username: 'aarav' });
    assert.equal(me.followingCount, 1);
  });
});

describe('isFollowing in lists', () => {
  it('search, followers and following lists carry the viewer-correct flag', async () => {
    const aarav = await h.createUser({ username: 'aarav', email: 'a@roamly.test' });
    const meera = await h.createUser({ username: 'meera', email: 'm@roamly.test', name: 'Meera' });
    const kabir = await h.createUser({ username: 'kabir', email: 'k@roamly.test', name: 'Kabir' });

    // aarav follows meera only. meera follows aarav; kabir follows meera.
    await request(app).post('/api/v1/users/meera/follow').set(await loginAs(aarav));
    await request(app).post('/api/v1/users/aarav/follow').set(await loginAs(meera));
    await request(app).post('/api/v1/users/meera/follow').set(await loginAs(kabir));

    const search = await request(app)
      .get('/api/v1/users/search?q=eer')
      .set(await loginAs(aarav));
    assert.equal(search.status, 200);
    assert.equal(search.body.data.length, 1);
    assert.equal(search.body.data[0].username, 'meera');
    assert.equal(search.body.data[0].isFollowing, true);

    const searchKabir = await request(app)
      .get('/api/v1/users/search?q=kabir')
      .set(await loginAs(aarav));
    assert.equal(searchKabir.body.data[0].isFollowing, false);

    // meera's followers are aarav + kabir; viewed by aarav: aarav is self
    // (false), kabir is not followed (false).
    const followers = await request(app)
      .get('/api/v1/users/meera/followers')
      .set(await loginAs(aarav));
    assert.equal(followers.body.data.length, 2);
    const byName = Object.fromEntries(followers.body.data.map((u) => [u.username, u.isFollowing]));
    assert.equal(byName.aarav, false);
    assert.equal(byName.kabir, false);

    // aarav's following is meera; viewed by meera: meera is self (false).
    const followingAsMeera = await request(app)
      .get('/api/v1/users/aarav/following')
      .set(await loginAs(meera));
    assert.equal(followingAsMeera.body.data.length, 1);
    assert.equal(followingAsMeera.body.data[0].username, 'meera');
    assert.equal(followingAsMeera.body.data[0].isFollowing, false);

    // Same list viewed by kabir: kabir follows meera → true.
    const followingAsKabir = await request(app)
      .get('/api/v1/users/aarav/following')
      .set(await loginAs(kabir));
    assert.equal(followingAsKabir.body.data[0].isFollowing, true);

    // Guests get the lists with isFollowing false.
    const guestFollowers = await request(app).get('/api/v1/users/meera/followers');
    assert.equal(guestFollowers.status, 200);
    assert.ok(guestFollowers.body.data.every((u) => u.isFollowing === false));
  });
});

describe('POST /api/v1/stories', () => {
  it('creates a story with a 24h expiry; validates imageUrl and caption', async () => {
    const author = await h.createUser({ username: 'author', email: 'au@roamly.test' });
    const header = await loginAs(author);

    const created = await request(app)
      .post('/api/v1/stories')
      .set(header)
      .send({ imageUrl: 'assets/images/destinations/laxmi-vilas-palace-1.jpg', caption: 'Golden hour' });
    assert.equal(created.status, 201);
    assert.equal(created.body.data.imageUrl, 'assets/images/destinations/laxmi-vilas-palace-1.jpg');
    assert.equal(created.body.data.caption, 'Golden hour');
    assert.equal(created.body.data.user.username, 'author');
    const expiresIn = new Date(created.body.data.expiresAt) - new Date(created.body.data.createdAt);
    assert.ok(expiresIn > 23 * 60 * 60 * 1000 && expiresIn <= 24 * 60 * 60 * 1000);

    const pasted = await request(app)
      .post('/api/v1/stories')
      .set(header)
      .send({ imageUrl: 'https://example.com/photo.jpg' });
    assert.equal(pasted.status, 201);
    assert.equal(pasted.body.data.caption, '');

    const missing = await request(app).post('/api/v1/stories').set(header).send({});
    assert.equal(missing.status, 400);
    assert.equal(missing.body.error.code, 'VALIDATION_ERROR');

    const badUrl = await request(app)
      .post('/api/v1/stories')
      .set(header)
      .send({ imageUrl: 'not-a-url' });
    assert.equal(badUrl.status, 400);

    const longCaption = await request(app)
      .post('/api/v1/stories')
      .set(header)
      .send({ imageUrl: 'https://example.com/x.jpg', caption: 'x'.repeat(301) });
    assert.equal(longCaption.status, 400);

    const guest = await request(app)
      .post('/api/v1/stories')
      .send({ imageUrl: 'https://example.com/x.jpg' });
    assert.equal(guest.status, 401);
  });

  it('duration choice: 48h and 7 days set expiresAt accordingly; other values rejected', async () => {
    const author = await h.createUser({ username: 'author', email: 'au@roamly.test' });
    const header = await loginAs(author);

    for (const hours of [48, 168]) {
      const r = await request(app)
        .post('/api/v1/stories')
        .set(header)
        .send({ imageUrl: 'https://example.com/x.jpg', durationHours: hours });
      assert.equal(r.status, 201, `durationHours ${hours} -> ${r.status}`);
      const ttl = new Date(r.body.data.expiresAt) - new Date(r.body.data.createdAt);
      assert.ok(ttl > (hours - 1) * 3600 * 1000 && ttl <= hours * 3600 * 1000, `ttl ${ttl} for ${hours}h`);
    }
    // Invalid durations are rejected, not silently clamped to 24h.
    for (const bad of [12, 0, -24, 72, '48', null]) {
      const r = await request(app)
        .post('/api/v1/stories')
        .set(header)
        .send({ imageUrl: 'https://example.com/x.jpg', durationHours: bad });
      assert.equal(r.status, 400, `durationHours ${JSON.stringify(bad)} -> ${r.status}`);
    }
  });
});

describe('GET /api/v1/stories/feed', () => {
  it('groups followed + own unexpired stories newest-first; expired never appear', async () => {
    const aarav = await h.createUser({ username: 'aarav', email: 'a@roamly.test' });
    const meera = await h.createUser({ username: 'meera', email: 'm@roamly.test' });
    const kabir = await h.createUser({ username: 'kabir', email: 'k@roamly.test' });
    const aaravH = await loginAs(aarav);

    // aarav follows meera only — kabir's stories must not appear.
    await request(app).post('/api/v1/users/meera/follow').set(aaravH);

    const meeraStory = await request(app)
      .post('/api/v1/stories')
      .set(await loginAs(meera))
      .send({ imageUrl: 'https://example.com/m1.jpg', caption: 'Meera one' });
    await request(app)
      .post('/api/v1/stories')
      .set(await loginAs(meera))
      .send({ imageUrl: 'https://example.com/m2.jpg', caption: 'Meera two' });
    await request(app)
      .post('/api/v1/stories')
      .set(await loginAs(kabir))
      .send({ imageUrl: 'https://example.com/k1.jpg', caption: 'Kabir one' });
    const mine = await request(app)
      .post('/api/v1/stories')
      .set(aaravH)
      .send({ imageUrl: 'https://example.com/a1.jpg', caption: 'Mine' });

    const feed = await request(app).get('/api/v1/stories/feed').set(aaravH);
    assert.equal(feed.status, 200);
    // Groups: meera (2 stories) + aarav (1). Newest story overall is
    // aarav's, so his group comes first.
    assert.equal(feed.body.data.length, 2);
    assert.equal(feed.body.data[0].user.username, 'aarav');
    assert.equal(feed.body.data[0].stories.length, 1);
    assert.equal(feed.body.data[0].stories[0].id, mine.body.data.id);
    assert.equal(feed.body.data[1].user.username, 'meera');
    assert.equal(feed.body.data[1].stories.length, 2);
    assert.equal(feed.body.data[1].stories[0].caption, 'Meera two'); // newest first
    assert.equal(feed.body.data[1].stories[1].caption, 'Meera one');
    assert.ok(!feed.body.data.some((g) => g.user.username === 'kabir'));

    // Backdate meera's older story past expiry: it must vanish from feed.
    await Story.updateOne(
      { _id: meeraStory.body.data.id },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );
    const afterExpiry = await request(app).get('/api/v1/stories/feed').set(aaravH);
    const meeraGroup = afterExpiry.body.data.find((g) => g.user.username === 'meera');
    assert.equal(meeraGroup.stories.length, 1);
    assert.equal(meeraGroup.stories[0].caption, 'Meera two');

    const guest = await request(app).get('/api/v1/stories/feed');
    assert.equal(guest.status, 401);
  });
});

describe('GET /api/v1/stories/:userId', () => {
  it('returns one user’s unexpired stories; 404 for unknown users', async () => {
    const meera = await h.createUser({ username: 'meera', email: 'm@roamly.test' });
    const meeraH = await loginAs(meera);
    await request(app)
      .post('/api/v1/stories')
      .set(meeraH)
      .send({ imageUrl: 'https://example.com/m1.jpg' });

    const byUsername = await request(app).get('/api/v1/stories/meera').set(meeraH);
    assert.equal(byUsername.status, 200);
    assert.equal(byUsername.body.data.length, 1);

    const byId = await request(app)
      .get(`/api/v1/stories/${meera._id}`)
      .set(meeraH);
    assert.equal(byId.status, 200);
    assert.equal(byId.body.data.length, 1);

    const missing = await request(app).get('/api/v1/stories/nobody').set(meeraH);
    assert.equal(missing.status, 404);
  });
});

describe('DELETE /api/v1/stories/:id', () => {
  it('owner deletes; stranger gets 403; admin deletes; unknown id 404', async () => {
    const author = await h.createUser({ username: 'author', email: 'au@roamly.test' });
    const stranger = await h.createUser({ username: 'stranger', email: 's@roamly.test' });
    const admin = await h.createAdmin();
    const authorH = await loginAs(author);

    const one = await request(app)
      .post('/api/v1/stories')
      .set(authorH)
      .send({ imageUrl: 'https://example.com/1.jpg' });
    const forbidden = await request(app)
      .delete(`/api/v1/stories/${one.body.data.id}`)
      .set(await loginAs(stranger));
    assert.equal(forbidden.status, 403);

    const okDelete = await request(app)
      .delete(`/api/v1/stories/${one.body.data.id}`)
      .set(authorH);
    assert.equal(okDelete.status, 200);
    const gone = await request(app).get('/api/v1/stories/author').set(authorH);
    assert.equal(gone.body.data.length, 0);

    const two = await request(app)
      .post('/api/v1/stories')
      .set(authorH)
      .send({ imageUrl: 'https://example.com/2.jpg' });
    const adminDelete = await request(app)
      .delete(`/api/v1/stories/${two.body.data.id}`)
      .set(await loginAs(admin));
    assert.equal(adminDelete.status, 200);

    const missing = await request(app)
      .delete('/api/v1/stories/000000000000000000000000')
      .set(authorH);
    assert.equal(missing.status, 404);
  });
});
