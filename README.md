# Roamly Fresh Server

Fresh backend for the Roamly travel social app — built from scratch (new code only).
Node.js / Express / MongoDB (Mongoose), JWT auth (7 days) + bcrypt, Cloudinary config only.

> **Old project is forgotten.** Nothing here reads or copies `~/workspace/roamly-app`,
> `~/workspace/roamly-server`, or any `roamly-complete.zip`.

## Quick start

```bash
# 1. Start local MongoDB (own data dir, port 27017, db roamly_fresh)
~/workspace/.roamly-test/bin/mongod \
  --dbpath ~/workspace/roamly-fresh/.mongo-data \
  --bind_ip 127.0.0.1 --port 27017 --fork \
  --logpath ~/workspace/roamly-fresh/.mongo-data/mongod.log

# 2. Install + seed
cd ~/workspace/roamly-fresh/roamly-fresh-server
npm install
npm run seed

# 3. Run
npm start          # http://localhost:5000
npm run dev        # watch mode
```

## Config

Copy `.env.example` to `.env` and edit. Never commit `.env` (see `.gitignore`).

| Variable | Default | Notes |
| --- | --- | --- |
| `PORT` | `5000` | |
| `MONGO_URI` | `mongodb://127.0.0.1:27017/roamly_fresh` | |
| `JWT_SECRET` | — | **Change this in production.** JWTs expire in 7 days (`JWT_EXPIRES_IN`). |
| `CLIENT_URL` | `http://localhost:8080` | Only origin allowed by CORS. |
| `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` | empty | Config only — no upload route is wired yet; no real keys are stored in code. |
| `GOOGLE_CLIENT_ID` | empty | Google Cloud OAuth Web client ID for Google Sign-In. Empty until supplied — `POST /api/v1/auth/google` returns 503 without it. |

## Seed data (`npm run seed`)

Clears all collections, then seeds:

- **20 destinations** in/around Vadodara, encoded from
  `~/workspace/goals/roamly-travel-social-platform/files/vadodara-destinations-facts.md`
  (researched 28 Nov 2026). Ajwa Water Park is **not** seeded (permanently closed);
  AATAPI Wonderland is seeded instead. No fee, timing or distance was invented:
  conflicting fees are stored as a range + "(verify at the counter)" with
  `feeVerified: false`. No latitude/longitude anywhere (the facts file gives none).
  Statuses: Sardar Patel Planetarium `verify-status`, Nyay Mandir `exterior-only`,
  Nazarbaug Palace + Makarpura Palace `heritage-note`. Photos are local asset paths
  (`assets/images/destinations/<slug>-<n>.jpg`); 4 destinations have no photos.
- **1 itinerary** — `3-days-in-vadodara` ("3 Days in Vadodara", 3 days: central
  heritage walk / Champaner–Pavagadh / palaces + AATAPI). Budget text uses only
  facts-file figures (ropeway ₹150 return / ₹80 child; AATAPI visit-only ₹55/₹30;
  Gold ₹1,000/₹700) plus "Palace/museum fees vary — verify at the counter".
  No total is invented.
- **7 users** (see demo credentials below) and **8 demo posts** across destinations,
  plus demo follows/likes so the feed is not empty.

### Demo credentials (test data, not secrets)

| Username | Email | Password | Role |
| --- | --- | --- | --- |
| `aarav_travels` | aarav@roamly.demo | `demo1234` | traveller |
| `meera_wanders` | meera@roamly.demo | `demo1234` | traveller |
| `roamly` | hello@roamly.demo | `demo1234` | traveller |
| `admin` | admin@roamly.app | `admin1234` | admin |

## API

Base: `/api/v1`. Envelope — success `{success:true, data, message?, pagination?}`,
error `{success:false, error:{code, message, details?}}`. Auth header:
`Authorization: Bearer <jwt>`. Pagination: `?page=&limit=` (default limit 20),
response `pagination:{page, limit, total, pages}`.

| Method | Route | Auth | Description |
| --- | --- | --- | --- |
| GET | `/health` (also `/api/v1/health`) | — | `{success:true, data:{status:"ok"}}` |
| POST | `/api/v1/auth/register` | — | `{name, username, email, password}` → `{user, token}` |
| POST | `/api/v1/auth/google` | — | `{idToken}` → `{user, token}`; 201 on first sign-in, 200 on return. Links to an existing email account when the email matches. Requires `GOOGLE_CLIENT_ID` (Google Cloud OAuth Web client ID) or returns 503. |
| POST | `/api/v1/auth/login` | — | `{email, password}` → `{user, token}`; also updates `lastLoginAt` |
| POST | `/api/v1/auth/forgot-password` | — | `{email}` → always generic success; reset token logged to console in dev |
| POST | `/api/v1/auth/reset-password` | — | `{token, password}` |
| GET | `/api/v1/admin/users` | admin | List users, newest first; `?filter=new` unseen only; `?q=` searches name/email/username; response carries `newCount` |
| PATCH | `/api/v1/admin/users/:id` | admin | `{adminSeen?, isActive?, role?}`; cannot deactivate/demote self (403) |
| GET | `/api/v1/admin/journeys` | admin | Moderation queue; `?status=pending|approved|rejected|all` (default `pending`); carries `pending`/`approved`/`rejected` totals |
| PATCH | `/api/v1/admin/journeys/:id` | admin | `{status: 'approved'|'rejected', reason?}` |
| POST | `/api/v1/admin/places` | admin | Validated destination creation; slug auto-generated and unique |
| GET | `/api/v1/users/me` | ✓ | Own profile |
| PUT | `/api/v1/users/me` | ✓ | Update name/username/bio |
| GET | `/api/v1/users/search?q=` | ✓ | Search by name/username; results carry a correct `isFollowing` flag for the viewer |
| GET | `/api/v1/users/:username` | — | Public profile; logged-in viewers get a correct `isFollowing` flag (false for guests and own profile) |
| GET | `/api/v1/users/:username/posts` | — | User's posts, paginated |
| GET | `/api/v1/users/:identifier/followers` | — | identifier = username or id; each user carries `isFollowing` for the viewer |
| GET | `/api/v1/users/:identifier/following` | — | Same |
| POST | `/api/v1/users/:identifier/follow` | ✓ | Follow (creates a notification); response `{following, followersCount, followingCount}` — followingCount is the caller's new total |
| DELETE | `/api/v1/users/:identifier/follow` | ✓ | Unfollow; same response shape with `following: false` |
| POST | `/api/v1/users/me/saved-destinations` | ✓ | `{destinationId}` |
| GET | `/api/v1/users/me/saved-destinations` | ✓ | |
| DELETE | `/api/v1/users/me/saved-destinations/:destinationId` | ✓ | |
| POST | `/api/v1/posts` | ✓ | `{caption, destinationId?, budgetLevel?, travelStyle?, tripStartDate?, tripEndDate?, mediaUrls[] 1–10}` |
| GET | `/api/v1/posts/feed` | ✓ | Followed + own, newest first; own posts included regardless of status |
| GET | `/api/v1/posts/explore` | — | All approved posts, newest first; the caller's own posts are included regardless of status |
| GET | `/api/v1/posts/:id` | — | Pending/rejected visible only to author/admin |
| DELETE | `/api/v1/posts/:id` | ✓ owner | |
| POST | `/api/v1/posts/:id/like` | ✓ | |
| DELETE | `/api/v1/posts/:id/like` | ✓ | |
| GET | `/api/v1/posts/:id/comments` | — | |
| POST | `/api/v1/posts/:id/comments` | ✓ | |
| DELETE | `/api/v1/posts/comments/:id` | ✓ comment owner or post author | |
| POST | `/api/v1/stories` | ✓ | `{imageUrl, caption?, durationHours?}` — imageUrl is a bundled `assets/...` path or an http(s) URL; durationHours is 24 (default), 48 or 168 (7 days); story expires after the chosen duration |
| GET | `/api/v1/stories/feed` | ✓ | Unexpired stories from followed users + self, grouped by user, newest first |
| GET | `/api/v1/stories/:userId` | ✓ | One user's unexpired stories, newest first (`:userId` is an id or username) |
| DELETE | `/api/v1/stories/:id` | ✓ owner or admin | |
| GET | `/api/v1/destinations` | — | Filters: `search`, `category`, `budgetLevel`, `status` |
| GET | `/api/v1/destinations/:slug` | — | |
| POST | `/api/v1/destinations` | admin | |
| PUT | `/api/v1/destinations/:id` | admin | |
| DELETE | `/api/v1/destinations/:id` | admin | |
| POST | `/api/v1/trips` | ✓ | `{title, destinations:[{destination, order, notes, plannedDate}], startDate, endDate, status}` |
| GET | `/api/v1/trips` | ✓ owner | |
| GET | `/api/v1/trips/:id` | ✓ owner | |
| PUT | `/api/v1/trips/:id` | ✓ owner | |
| DELETE | `/api/v1/trips/:id` | ✓ owner | |
| GET | `/api/v1/itineraries` | — | |
| GET | `/api/v1/itineraries/:slug` | — | |
| POST | `/api/v1/itineraries/:slug/save-as-trip` | ✓ | Creates a Trip from the itinerary |
| GET | `/api/v1/notifications` | ✓ | Includes `unreadCount` |
| PUT | `/api/v1/notifications/read-all` | ✓ | |
| PUT | `/api/v1/notifications/:id/read` | ✓ | |

### Google Sign-In + admin panel

- **Google Sign-In:** the app sends the Google ID token to `POST /api/v1/auth/google`. The server verifies it with `google-auth-library` against `GOOGLE_CLIENT_ID` (empty until Rishi supplies the Web client ID; the endpoint returns 503 until then). First sign-in creates the account (`authProvider: 'google'`, username derived from the email local part, random unusable password hash); a matching email account is linked instead of duplicated. Returning users get 200, new users 201, and `lastLoginAt` is updated on every sign-in (Google and email login alike).
- **Admin users:** `GET /api/v1/admin/users` lists users newest first with `newCount` (users with `adminSeen=false`). `?filter=new` shows only unseen users, `?q=` searches name/email/username. `PATCH /api/v1/admin/users/:id` sets `adminSeen` / `isActive` / `role`; an admin cannot deactivate or demote themselves (403). The admin user shape (`toAdminJSON`) adds `authProvider`, `googleId`, `lastLoginAt`, `adminSeen`, `isActive`, `updatedAt` to the public profile.
- **Journey moderation:** new posts start as `pending` and are invisible in Explore and to strangers until approved. `GET /api/v1/admin/journeys` is the queue (`?status=pending|approved|rejected|all`, with `pending`/`approved`/`rejected` totals); `PATCH /api/v1/admin/journeys/:id` approves or rejects (rejection stores a `reason`). Authors always see their own posts (in their feed, on their profile, and by direct link); admins see everything.
- **Places:** `POST /api/v1/admin/places` is the validated destination-creation endpoint the panel uses (the old `POST /destinations` is unchanged). Destinations now also carry `city` (default `Vadodara`) and `rating` (0–5).
- **Stories:** `POST /api/v1/stories` creates a story (same media rule as posts: bundled `assets/...` photo or pasted http(s) URL, optional caption ≤ 300 chars). The creator picks the lifetime — `durationHours` 24 (default), 48 or 168 (7 days); any other value is rejected. `GET /api/v1/stories/feed` returns unexpired stories from followed users plus the caller's own, grouped by user newest-first; `GET /api/v1/stories/:userId` returns one user's unexpired stories. Every read filters `expiresAt > now`, so expired stories never appear. `DELETE /api/v1/stories/:id` is owner-or-admin only.
- **Pending posts:** new posts start as `pending` and are invisible to everyone except their author (and admins) until approved — but the author always sees their own pending post in their feed (`/posts/feed`), in Explore (`/posts/explore`), on their profile (`/users/:username/posts`) and by direct link, so posting never looks like it vanished. The create response carries the post's `status`, so the app can say honestly "waiting for admin approval" instead of "published". Admin approval is unchanged (no auto-approve).
- **Follow flags:** every user object returned by `GET /users/:username`, `GET /users/search`, and the followers/following lists carries an honest `isFollowing` for the logged-in viewer (one batched Follow query per request; false for guests and own profile). Follow/unfollow responses also return the caller's updated `followingCount` so the client can move both counts from the server value.
- **Seeded data:** demo users are `authProvider: 'email'` with `adminSeen: true` (already known to the admin), and the 8 demo posts are pre-approved so the feed is not empty.

Run the tests with `npm test` (Node built-in test runner + supertest, against the separate `roamly_fresh_test` database — never the dev DB).

Notes:
- Auth routes are rate-limited (100 requests / 15 min per IP).
- CORS allows only `CLIENT_URL` (default `http://localhost:8080`).
- Notifications are created on follow, like, and comment (not on your own posts).
- `budgetLevel` filter on destinations matches against the free-form `entryFeeText`.

## Out of scope (not built)

Groups, gamification/points/badges, messaging, AI trip planner, payments, refresh tokens.

## Project layout

```
src/
  server.js            entry point
  app.js               Express app (helmet, CORS, rate limit, routes, error handler)
  config/              db.js, cloudinary.js (config only)
  models/              User, Destination, Post, Like, Follow, Comment, Notification, Trip, Itinerary, Story
  middleware/          auth.js (JWT + requireAdmin), errorHandler.js
  utils/               ApiError, helpers (pagination/envelope), jwt
  routes/              auth, users, posts, stories, destinations, trips, itineraries, notifications
scripts/seed.js        seed data (destinations, itinerary, demo users/posts)
postman_collection.json
```

## Verified (28 Nov 2026, curl against local server)

Every endpoint group tested live — see the test run in the delivery report:
health ✓, register/login ✓, forgot/reset-password ✓ (incl. old-password 401 after reset),
users me/update/search/profile/posts/followers/following/follow/unfollow ✓,
destinations list + filters + slug + admin CRUD (traveller 403) ✓, itineraries + save-as-trip
(15 destinations → trip) ✓, feed/explore/post CRUD/like/comment ✓, trips CRUD ✓,
saved-destinations ✓, notifications (like+comment created, read-all, single read) ✓,
guards: feed without token 401, deleted post 404, pagination `page=2&limit=5` ✓.
