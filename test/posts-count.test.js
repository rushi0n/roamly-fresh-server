'use strict';

// Profile "Posts" count: the server returns a computed postsCount on the
// profile endpoints, matching what the viewer can see (approved only for
// other viewers, all own posts for the author).
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  app,
  request,
  connect,
  disconnect,
  clean,
  createUser,
  authHeader,
  Post,
} = require('./helpers');

test('profile postsCount', async (t) => {
  await connect();
  await clean();
  const author = await createUser();
  const other = await createUser({ username: 'otheruser', email: 'other@roamly.test' });
  await Post.create([
    { author: author._id, caption: 'approved one', mediaUrls: ['assets/a.jpg'], status: 'approved' },
    { author: author._id, caption: 'approved two', mediaUrls: ['assets/b.jpg'], status: 'approved' },
    { author: author._id, caption: 'still pending', mediaUrls: ['assets/c.jpg'], status: 'pending' },
  ]);

  await t.test('another viewer counts approved posts only', async () => {
    const res = await request(app).get(`/api/v1/users/${author.username}`).set(authHeader(other));
    assert.equal(res.status, 200);
    assert.equal(res.body.data.postsCount, 2);
  });

  await t.test('author counts all own posts including pending', async () => {
    const res = await request(app).get(`/api/v1/users/${author.username}`).set(authHeader(author));
    assert.equal(res.status, 200);
    assert.equal(res.body.data.postsCount, 3);
  });

  await t.test('/users/me counts own posts', async () => {
    const res = await request(app).get('/api/v1/users/me').set(authHeader(author));
    assert.equal(res.status, 200);
    assert.equal(res.body.data.postsCount, 3);
  });

  await disconnect();
});
