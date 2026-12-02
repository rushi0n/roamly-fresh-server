'use strict';

// Test helper: connects to a SEPARATE test database (never the dev DB),
// builds an app + supertest client, and creates users/tokens directly so
// tests don't burn the auth rate limiter on /register.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'roamly-test-secret-not-a-real-secret';
process.env.JWT_EXPIRES_IN = '7d';
process.env.GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || 'test-google-client-id';

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Post = require('../src/models/Post');
const Destination = require('../src/models/Destination');
const { signToken } = require('../src/utils/jwt');

const MONGO_URI_TEST =
  process.env.MONGO_URI_TEST || 'mongodb://127.0.0.1:27017/roamly_fresh_test';

async function connect() {
  if (mongoose.connection.readyState === 0) await mongoose.connect(MONGO_URI_TEST);
}

async function disconnect() {
  await mongoose.disconnect();
}

async function clean() {
  await Promise.all([
    User.deleteMany({}),
    Post.deleteMany({}),
    Destination.deleteMany({}),
  ]);
}

async function createUser(overrides = {}) {
  const passwordHash = await bcrypt.hash('password123', 10);
  return User.create({
    name: 'Test User',
    username: 'testuser',
    email: 'test@roamly.test',
    passwordHash,
    adminSeen: true,
    ...overrides,
  });
}

async function createAdmin(overrides = {}) {
  return createUser({
    name: 'Admin User',
    username: 'adminuser',
    email: 'admin@roamly.test',
    role: 'admin',
    ...overrides,
  });
}

function tokenFor(user) {
  return signToken(user);
}

function authHeader(user) {
  return { Authorization: `Bearer ${tokenFor(user)}` };
}

module.exports = {
  app,
  request,
  connect,
  disconnect,
  clean,
  createUser,
  createAdmin,
  tokenFor,
  authHeader,
  User,
  Post,
  Destination,
};
