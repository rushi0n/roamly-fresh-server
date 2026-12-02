'use strict';

const app = require('./app');
const { connectDb } = require('./config/db');
require('./config/cloudinary'); // config only; no keys required to boot

const PORT = process.env.PORT || 5000;

connectDb()
  .then(() => {
    // eslint-disable-next-line no-console
    console.log('MongoDB connected');
    app.listen(PORT, () => {
      // eslint-disable-next-line no-console
      console.log(`Roamly fresh server listening on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    // eslint-disable-next-line no-console
    console.error('Failed to connect to MongoDB:', err.message);
    process.exit(1);
  });
