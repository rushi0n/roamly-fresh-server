'use strict';

// Pending posts: a new post defaults to pending for admin approval, but it
// must never look like the upload vanished — the AUTHOR always sees their
// own pending post (feed, explore, profile, direct link) while everyone
// else sees approved posts only. No auto-approval anywhere.
process.env.MONGO_URI_TEST = 'mongodb://127.0.0.1:27017/roamly_fresh_test_pending_posts';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const h = require('./helpers');

const app = require('../src/app');

async function makeUser(username) {
  const user = await h.createUser({ username, name: username, email: `${username}@roamly.test` });
  return { user, token: h.authHeader(user) };
}

describe('pending posts are visible to their author only', () => {
  before(async () => h.connect());
  after(async () => h.disconnect());
  beforeEach(async () => h.clean());

  it('author sees own pending post in feed, explore, profile and by id; others do not', async () => {
    const { user: aarav, token: aaravToken } = await makeUser('aarav');
    const { token: meeraToken } = await makeUser('meera');

    const created = await request(app)
      .post('/api/v1/posts')
      .set(aaravToken)
      .send({ caption: 'My new journey', mediaUrls: ['assets/images/destinations/laxmi-vilas-palace-1.jpg'] });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.data.status, 'pending');
    const postId = created.body.data._id;
    void aarav;

    const feed = await request(app).get('/api/v1/posts/feed').set(aaravToken);
    assert.ok(feed.body.data.some((p) => p._id === postId), 'author feed should include own pending post');

    const exploreMine = await request(app).get('/api/v1/posts/explore').set(aaravToken);
    assert.ok(exploreMine.body.data.some((p) => p._id === postId), 'author explore should include own pending post');

    const exploreOther = await request(app).get('/api/v1/posts/explore').set(meeraToken);
    assert.ok(!exploreOther.body.data.some((p) => p._id === postId), 'other user explore must NOT include pending post');

    const exploreGuest = await request(app).get('/api/v1/posts/explore');
    assert.ok(!exploreGuest.body.data.some((p) => p._id === postId), 'guest explore must NOT include pending post');

    const profileMine = await request(app)
      .get('/api/v1/users/aarav/posts')
      .set(aaravToken);
    assert.ok(profileMine.body.data.some((p) => p._id === postId), 'own profile should include own pending post');

    const profileOther = await request(app)
      .get('/api/v1/users/aarav/posts')
      .set(meeraToken);
    assert.ok(!profileOther.body.data.some((p) => p._id === postId), 'other viewer profile must NOT include pending post');

    const byIdMine = await request(app).get(`/api/v1/posts/${postId}`).set(aaravToken);
    assert.equal(byIdMine.status, 200);
    const byIdOther = await request(app).get(`/api/v1/posts/${postId}`).set(meeraToken);
    assert.equal(byIdOther.status, 404);
  });

  it('an approved post is visible to everyone in explore', async () => {
    const { token: aaravToken } = await makeUser('aarav');
    const { token: meeraToken } = await makeUser('meera');
    const created = await request(app)
      .post('/api/v1/posts')
      .set(aaravToken)
      .send({ caption: 'Approved journey', mediaUrls: ['https://x.test/a.jpg'] });
    const postId = created.body.data._id;
    // Approve it the way the admin endpoint does (status flip, no endpoint needed here).
    const Post = require('../src/models/Post');
    await Post.updateOne({ _id: postId }, { $set: { status: 'approved' } });
    const explore = await request(app).get('/api/v1/posts/explore').set(meeraToken);
    assert.ok(explore.body.data.some((p) => p._id === postId), 'approved post should be in explore for others');
  });
});
