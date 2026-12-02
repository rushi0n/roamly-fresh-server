'use strict';

// Google Sign-In + admin panel tests. No real Google calls: the Google
// verifier is stubbed by reassigning the exported property (the route calls
// it as googleAuth.verifyGoogleIdToken at call time).
const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const ApiError = require('../src/utils/ApiError');
const googleAuth = require('../src/utils/googleAuth');
const h = require('./helpers');

const { request, app } = h;

// Stub: token string selects the fake Google profile.
const GOOGLE_PROFILES = {
  'google-token-priya': {
    googleId: 'google-111',
    email: 'Priya@Example.com',
    name: 'Priya Sharma',
    picture: 'https://example.com/priya.jpg',
  },
  'google-token-rahul': {
    googleId: 'google-222',
    email: 'rahul@example.com',
    name: 'Rahul Patel',
    picture: '',
  },
};

let originalVerify;

before(async () => {
  await h.connect();
  originalVerify = googleAuth.verifyGoogleIdToken;
  googleAuth.verifyGoogleIdToken = async (idToken) => {
    if (idToken === 'bad-token') {
      throw new ApiError(401, 'UNAUTHORIZED', 'Invalid Google ID token');
    }
    const profile = GOOGLE_PROFILES[idToken];
    if (!profile) throw new ApiError(401, 'UNAUTHORIZED', 'Invalid Google ID token');
    return profile;
  };
});

after(async () => {
  googleAuth.verifyGoogleIdToken = originalVerify;
  await h.disconnect();
});

beforeEach(async () => {
  await h.clean();
});

describe('POST /api/v1/auth/google', () => {
  it('creates a new user on first call (201) and returns the same user on second call (200)', async () => {
    const first = await request(app)
      .post('/api/v1/auth/google')
      .send({ idToken: 'google-token-priya' });
    assert.equal(first.status, 201);
    assert.equal(first.body.success, true);
    assert.equal(first.body.data.user.email, 'priya@example.com');
    assert.equal(first.body.data.user.username, 'priya');
    assert.equal(first.body.data.user.name, 'Priya Sharma');
    assert.equal(first.body.data.user.avatarUrl, 'https://example.com/priya.jpg');
    assert.ok(first.body.data.token);

    const inDb = await h.User.findById(first.body.data.user.id);
    assert.equal(inDb.authProvider, 'google');
    assert.equal(inDb.googleId, 'google-111');
    assert.equal(inDb.adminSeen, false);
    assert.equal(inDb.isActive, true);
    assert.ok(inDb.lastLoginAt);

    // Age the stored lastLoginAt so the second call's update is observable.
    await h.User.updateOne(
      { _id: inDb._id },
      { $set: { lastLoginAt: new Date(Date.now() - 60_000) } }
    );
    const second = await request(app)
      .post('/api/v1/auth/google')
      .send({ idToken: 'google-token-priya' });
    assert.equal(second.status, 200);
    assert.equal(second.body.data.user.id, first.body.data.user.id);
    assert.ok(second.body.data.token);
    const after = await h.User.findById(first.body.data.user.id);
    assert.ok(after.lastLoginAt.getTime() > Date.now() - 60_000);
    assert.equal(await h.User.countDocuments({ email: 'priya@example.com' }), 1);
  });

  it('links a Google identity to an existing email account', async () => {
    const existing = await h.createUser({
      username: 'rahul_old',
      email: 'rahul@example.com',
      name: 'Rahul Old',
    });
    const res = await request(app)
      .post('/api/v1/auth/google')
      .send({ idToken: 'google-token-rahul' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.id, existing._id.toString());
    const inDb = await h.User.findById(existing._id);
    assert.equal(inDb.authProvider, 'google');
    assert.equal(inDb.googleId, 'google-222');
    assert.equal(inDb.username, 'rahul_old'); // existing username kept
  });

  it('missing idToken → 400; invalid token → 401', async () => {
    const missing = await request(app).post('/api/v1/auth/google').send({});
    assert.equal(missing.status, 400);
    assert.equal(missing.body.error.code, 'VALIDATION_ERROR');

    const bad = await request(app)
      .post('/api/v1/auth/google')
      .send({ idToken: 'bad-token' });
    assert.equal(bad.status, 401);
  });
});

describe('POST /api/v1/auth/login sets lastLoginAt', () => {
  it('updates lastLoginAt on successful email login', async () => {
    const user = await h.createUser({ email: 'login@roamly.test' });
    assert.equal(user.lastLoginAt, null);
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'login@roamly.test', password: 'password123' });
    assert.equal(res.status, 200);
    const after = await h.User.findById(user._id);
    assert.ok(after.lastLoginAt);
  });
});

describe('GET /api/v1/admin/users', () => {
  it('non-admin → 403; admin → 200 with filter=new and q working', async () => {
    const traveller = await h.createUser({ username: 'trav1', email: 't1@roamly.test' });
    const admin = await h.createAdmin();
    await h.createUser({
      username: 'newbie',
      email: 'newbie@roamly.test',
      name: 'New Person',
      adminSeen: false,
    });

    const forbidden = await request(app)
      .get('/api/v1/admin/users')
      .set(h.authHeader(traveller));
    assert.equal(forbidden.status, 403);

    const guest = await request(app).get('/api/v1/admin/users');
    assert.equal(guest.status, 401);

    const all = await request(app)
      .get('/api/v1/admin/users')
      .set(h.authHeader(admin));
    assert.equal(all.status, 200);
    assert.equal(all.body.data.length, 3);
    assert.equal(all.body.newCount, 1);
    assert.ok(all.body.pagination);
    assert.equal(all.body.data[0].authProvider, 'email'); // toAdminJSON shape

    const onlyNew = await request(app)
      .get('/api/v1/admin/users?filter=new')
      .set(h.authHeader(admin));
    assert.equal(onlyNew.status, 200);
    assert.equal(onlyNew.body.data.length, 1);
    assert.equal(onlyNew.body.data[0].username, 'newbie');
    assert.equal(onlyNew.body.newCount, 1);

    const search = await request(app)
      .get('/api/v1/admin/users?q=NEWBIE')
      .set(h.authHeader(admin));
    assert.equal(search.body.data.length, 1);
    assert.equal(search.body.data[0].username, 'newbie');
  });
});

describe('PATCH /api/v1/admin/users/:id', () => {
  it('marks seen + deactivates another user; self-deactivate/self-demote → 403', async () => {
    const admin = await h.createAdmin();
    const target = await h.createUser({
      username: 'target1',
      email: 'target1@roamly.test',
      adminSeen: false,
    });

    const seen = await request(app)
      .patch(`/api/v1/admin/users/${target._id}`)
      .set(h.authHeader(admin))
      .send({ adminSeen: true });
    assert.equal(seen.status, 200);
    assert.equal(seen.body.data.adminSeen, true);

    const deactivated = await request(app)
      .patch(`/api/v1/admin/users/${target._id}`)
      .set(h.authHeader(admin))
      .send({ isActive: false });
    assert.equal(deactivated.status, 200);
    assert.equal(deactivated.body.data.isActive, false);

    const selfOff = await request(app)
      .patch(`/api/v1/admin/users/${admin._id}`)
      .set(h.authHeader(admin))
      .send({ isActive: false });
    assert.equal(selfOff.status, 403);

    const selfDemote = await request(app)
      .patch(`/api/v1/admin/users/${admin._id}`)
      .set(h.authHeader(admin))
      .send({ role: 'traveller' });
    assert.equal(selfDemote.status, 403);

    const badRole = await request(app)
      .patch(`/api/v1/admin/users/${target._id}`)
      .set(h.authHeader(admin))
      .send({ role: 'superuser' });
    assert.equal(badRole.status, 400);

    const missing = await request(app)
      .patch('/api/v1/admin/users/000000000000000000000000')
      .set(h.authHeader(admin))
      .send({ adminSeen: true });
    assert.equal(missing.status, 404);
  });
});

describe('journey moderation flow', () => {
  it('post starts pending and hidden from explore; approve → visible; reject → stays out; non-admin cannot approve', async () => {
    const admin = await h.createAdmin();
    const author = await h.createUser({ username: 'author1', email: 'a1@roamly.test' });
    const stranger = await h.createUser({ username: 'stranger1', email: 's1@roamly.test' });

    const created = await request(app)
      .post('/api/v1/posts')
      .set(h.authHeader(author))
      .send({ caption: 'My first journey', mediaUrls: ['https://example.com/p1.jpg'] });
    assert.equal(created.status, 201);
    assert.equal(created.body.data.status, 'pending');
    const postId = created.body.data._id;

    const exploreBefore = await request(app).get('/api/v1/posts/explore');
    assert.equal(
      exploreBefore.body.data.some((p) => p._id === postId),
      false
    );

    // Author sees their own pending post in their feed.
    const feed = await request(app).get('/api/v1/posts/feed').set(h.authHeader(author));
    assert.equal(feed.body.data.some((p) => p._id === postId), true);

    const queue = await request(app)
      .get('/api/v1/admin/journeys')
      .set(h.authHeader(admin));
    assert.equal(queue.status, 200);
    assert.equal(queue.body.pending, 1);
    assert.equal(queue.body.approved, 0);
    assert.equal(queue.body.rejected, 0);
    assert.equal(queue.body.data[0]._id, postId);

    const notAdmin = await request(app)
      .patch(`/api/v1/admin/journeys/${postId}`)
      .set(h.authHeader(stranger))
      .send({ status: 'approved' });
    assert.equal(notAdmin.status, 403);

    const badStatus = await request(app)
      .patch(`/api/v1/admin/journeys/${postId}`)
      .set(h.authHeader(admin))
      .send({ status: 'archived' });
    assert.equal(badStatus.status, 400);

    const approved = await request(app)
      .patch(`/api/v1/admin/journeys/${postId}`)
      .set(h.authHeader(admin))
      .send({ status: 'approved' });
    assert.equal(approved.status, 200);
    assert.equal(approved.body.data.status, 'approved');

    const exploreAfter = await request(app).get('/api/v1/posts/explore');
    assert.equal(exploreAfter.body.data.some((p) => p._id === postId), true);

    const second = await request(app)
      .post('/api/v1/posts')
      .set(h.authHeader(author))
      .send({ caption: 'Second journey', mediaUrls: ['https://example.com/p2.jpg'] });
    const rejected = await request(app)
      .patch(`/api/v1/admin/journeys/${second.body.data._id}`)
      .set(h.authHeader(admin))
      .send({ status: 'rejected', reason: 'Blurry photo' });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.body.data.status, 'rejected');
    assert.equal(rejected.body.data.rejectionReason, 'Blurry photo');

    const exploreFinal = await request(app).get('/api/v1/posts/explore');
    assert.equal(
      exploreFinal.body.data.some((p) => p._id === second.body.data._id),
      false
    );
    const counts = await request(app)
      .get('/api/v1/admin/journeys?status=all')
      .set(h.authHeader(admin));
    assert.equal(counts.body.pending, 0);
    assert.equal(counts.body.approved, 1);
    assert.equal(counts.body.rejected, 1);
  });
});

describe('POST /api/v1/admin/places', () => {
  it('validation errors, success with slug generation, duplicate name gets -2 slug', async () => {
    const admin = await h.createAdmin();
    const traveller = await h.createUser({ username: 'trav2', email: 't2@roamly.test' });

    const forbidden = await request(app)
      .post('/api/v1/admin/places')
      .set(h.authHeader(traveller))
      .send({ name: 'X', category: 'Y', description: 'Z' });
    assert.equal(forbidden.status, 403);

    const missing = await request(app)
      .post('/api/v1/admin/places')
      .set(h.authHeader(admin))
      .send({ name: 'Only a name' });
    assert.equal(missing.status, 400);
    assert.equal(missing.body.error.code, 'VALIDATION_ERROR');

    const blank = await request(app)
      .post('/api/v1/admin/places')
      .set(h.authHeader(admin))
      .send({ name: '  ', category: 'Temple', description: 'Desc' });
    assert.equal(blank.status, 400);

    const badStatus = await request(app)
      .post('/api/v1/admin/places')
      .set(h.authHeader(admin))
      .send({ name: 'Bad Place', category: 'Temple', description: 'Desc', status: 'gone' });
    assert.equal(badStatus.status, 400);

    const badRating = await request(app)
      .post('/api/v1/admin/places')
      .set(h.authHeader(admin))
      .send({ name: 'Bad Place', category: 'Temple', description: 'Desc', rating: 9 });
    assert.equal(badRating.status, 400);

    const created = await request(app)
      .post('/api/v1/admin/places')
      .set(h.authHeader(admin))
      .send({
        name: 'Laxmi Vilas Palace',
        category: 'Palace / Heritage',
        description: 'Grand palace.',
        rating: 4.5,
        entryFeeText: '₹200',
        photos: ['https://example.com/a.jpg'],
        highlights: ['Darbar Hall'],
      });
    assert.equal(created.status, 201);
    assert.equal(created.body.data.slug, 'laxmi-vilas-palace');
    assert.equal(created.body.data.city, 'Vadodara');
    assert.equal(created.body.data.rating, 4.5);
    assert.equal(created.body.data.feeVerified, false);
    assert.equal(created.body.data.status, 'open');

    const duplicate = await request(app)
      .post('/api/v1/admin/places')
      .set(h.authHeader(admin))
      .send({
        name: 'Laxmi Vilas Palace',
        category: 'Palace / Heritage',
        description: 'Same name again.',
      });
    assert.equal(duplicate.status, 201);
    assert.equal(duplicate.body.data.slug, 'laxmi-vilas-palace-2');
  });
});

describe('GET /api/v1/posts/:id visibility', () => {
  it('pending post hidden from strangers and guests, visible to author and admin', async () => {
    const admin = await h.createAdmin();
    const author = await h.createUser({ username: 'author2', email: 'a2@roamly.test' });
    const stranger = await h.createUser({ username: 'stranger2', email: 's2@roamly.test' });

    const created = await request(app)
      .post('/api/v1/posts')
      .set(h.authHeader(author))
      .send({ caption: 'Hidden journey', mediaUrls: ['https://example.com/p3.jpg'] });
    const postId = created.body.data._id;

    const guest = await request(app).get(`/api/v1/posts/${postId}`);
    assert.equal(guest.status, 404);

    const strangerRes = await request(app)
      .get(`/api/v1/posts/${postId}`)
      .set(h.authHeader(stranger));
    assert.equal(strangerRes.status, 404);

    const authorRes = await request(app)
      .get(`/api/v1/posts/${postId}`)
      .set(h.authHeader(author));
    assert.equal(authorRes.status, 200);

    const adminRes = await request(app)
      .get(`/api/v1/posts/${postId}`)
      .set(h.authHeader(admin));
    assert.equal(adminRes.status, 200);

    // A stranger's view of the author's profile posts hides the pending one.
    const profilePosts = await request(app).get(`/api/v1/users/${author.username}/posts`);
    assert.equal(profilePosts.body.data.length, 0);
    const ownProfilePosts = await request(app)
      .get(`/api/v1/users/${author.username}/posts`)
      .set(h.authHeader(author));
    assert.equal(ownProfilePosts.body.data.length, 1);
  });
});
