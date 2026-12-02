'use strict';

const { OAuth2Client } = require('google-auth-library');
const ApiError = require('./ApiError');

// Verifies a Google ID token and returns the profile claims we need.
// Exported as a property on the module object (not destructured at import
// time) so tests can stub it by reassigning googleAuth.verifyGoogleIdToken.
async function verifyGoogleIdToken(idToken) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    throw new ApiError(503, 'GOOGLE_NOT_CONFIGURED', 'Google Sign-In is not configured yet');
  }
  const client = new OAuth2Client(clientId);
  let ticket;
  try {
    ticket = await client.verifyIdToken({ idToken, audience: clientId });
  } catch (_) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Invalid Google ID token');
  }
  const payload = ticket.getPayload();
  if (!payload || !payload.sub || !payload.email) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Invalid Google ID token');
  }
  return {
    googleId: payload.sub,
    email: payload.email,
    name: payload.name || '',
    picture: payload.picture || '',
  };
}

module.exports = { verifyGoogleIdToken };
