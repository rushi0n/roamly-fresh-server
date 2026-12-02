'use strict';

const mongoose = require('mongoose');

async function connectDb() {
  const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/roamly_fresh';
  await mongoose.connect(uri);
  return mongoose.connection;
}

module.exports = { connectDb };
