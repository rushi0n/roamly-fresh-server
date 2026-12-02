'use strict';

// Trip planning (round 5): AI plan endpoint, manual trip creation with a
// day-wise plan, follow-a-journey, public trips, itinerary save-as-trip.
//
// NOTE: node --test runs test files in parallel processes against the
// same default test DB, so this file uses its own database.
process.env.MONGO_URI_TEST = 'mongodb://127.0.0.1:27017/roamly_fresh_test_trip_planning';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const Trip = require('../src/models/Trip');
const Itinerary = require('../src/models/Itinerary');
const Destination = require('../src/models/Destination');
const planner = require('../src/utils/planner');

const { request, app } = h;

before(async () => {
  await h.connect();
});

after(async () => {
  await h.disconnect();
});

const PLACES = [
  {
    name: 'Laxmi Vilas Palace',
    slug: 'laxmi-vilas-palace',
    category: 'Palace / Heritage',
    description: 'Grand royal palace.',
    entryFeeText: '₹200–₹250 Indian adult',
    idealDuration: '2–3 hours',
    distanceText: '~3–4 km from Vadodara Junction',
    photos: ['assets/images/destinations/laxmi-vilas-palace-1.jpg'],
  },
  {
    name: 'Kirti Mandir',
    slug: 'kirti-mandir',
    category: 'Temple / Heritage',
    description: 'Cenotaph of the Gaekwad family.',
    entryFeeText: 'Free',
    idealDuration: '1–2 hours',
    distanceText: '~2 km from Vadodara Junction',
  },
  {
    name: 'Baroda Museum',
    slug: 'baroda-museum',
    category: 'Museum',
    description: 'Museum and picture gallery.',
    entryFeeText: '₹10 adult',
    idealDuration: '2 hours',
    distanceText: '~1–2 km from Vadodara Junction',
  },
  {
    name: 'Sayaji Baug',
    slug: 'sayaji-baug',
    category: 'Garden / Park',
    description: 'Large public garden with a zoo.',
    entryFeeText: 'Garden: Free. Zoo: ₹30 adult',
    idealDuration: '2–3 hours',
    distanceText: '~1–2 km from Vadodara Junction',
  },
  {
    name: 'Sursagar Lake',
    slug: 'sursagar-lake',
    category: 'Lake',
    description: 'Lake in the heart of the city.',
    entryFeeText: 'Free',
    idealDuration: '1–2 hours',
    distanceText: '~2–3 km from Vadodara Junction',
  },
  {
    name: 'Champaner–Pavagadh',
    slug: 'champaner-pavagadh',
    category: 'Heritage',
    description: 'UNESCO site with mosques, forts and stepwells.',
    entryFeeText: 'SAARC ₹40; other foreigners ₹600',
    idealDuration: 'Half to full day',
    distanceText: '~45–50 km north-east of Vadodara Junction',
  },
  {
    name: 'Closed Palace',
    slug: 'closed-palace',
    category: 'Heritage',
    description: 'Shut for visitors.',
    entryFeeText: '₹100',
    idealDuration: '1 hour',
    distanceText: '~5 km from Vadodara Junction',
    status: 'closed',
  },
];

let destBySlug = new Map();

beforeEach(async () => {
  await h.clean();
  await Trip.deleteMany({});
  await Itinerary.deleteMany({});
  const created = await Destination.insertMany(PLACES);
  destBySlug = new Map(created.map((d) => [d.slug, d]));
});

describe('planner pure helpers', () => {
  it('parses the first rupee amount, Free, and unknown fees', () => {
    assert.equal(planner.parseFeeRupees('₹200–₹250 Indian adult'), 200);
    assert.equal(planner.parseFeeRupees('Garden: Free. Zoo: ₹30 adult'), 30);
    assert.equal(planner.parseFeeRupees('Free'), 0);
    assert.equal(planner.parseFeeRupees('Verify at the counter'), null);
    assert.equal(planner.parseFeeRupees(''), null);
  });

  it('parses durations, full/half day, and defaults to 2h', () => {
    assert.equal(planner.parseDurationHours('2–3 hours'), 3);
    assert.equal(planner.parseDurationHours('1–2 hours'), 2);
    assert.equal(planner.parseDurationHours('Half to full day'), 7);
    assert.equal(planner.parseDurationHours('Half a day'), 4);
    assert.equal(planner.parseDurationHours('2 hours'), 2);
    assert.equal(planner.parseDurationHours(''), 2);
  });

  it('counts inclusive days, rejects an end before the start', () => {
    assert.equal(planner.dayCount(new Date('2026-12-12'), new Date('2026-12-14')), 3);
    assert.equal(planner.dayCount(new Date('2026-12-12'), new Date('2026-12-12')), 1);
    assert.equal(planner.dayCount(new Date('2026-12-14'), new Date('2026-12-12')), null);
  });

  it('matches varieties by category, forts by the word fort', () => {
    const heritage = { category: 'Palace / Heritage', name: 'X', description: '' };
    const natural = { category: 'Garden / Park', name: 'Y', description: '' };
    const fort = { category: 'Heritage', name: 'Z', description: 'old forts here' };
    assert.equal(planner.varietyMatches(heritage, 'heritage'), true);
    assert.equal(planner.varietyMatches(natural, 'heritage'), false);
    assert.equal(planner.varietyMatches(natural, 'natural'), true);
    assert.equal(planner.varietyMatches(fort, 'forts'), true);
    assert.equal(planner.varietyMatches(heritage, 'forts'), false);
    assert.equal(planner.varietyMatches(fort, 'all'), true);
  });
});

describe('POST /api/v1/trips/plan', () => {
  it('builds a 3-day heritage plan with real dates and a fee total', async () => {
    const user = await h.createUser();
    const res = await request(app)
      .post('/api/v1/trips/plan')
      .set(h.authHeader(user))
      .send({
        people: 2,
        startDate: '2026-12-12',
        endDate: '2026-12-14',
        variety: 'heritage',
      });
    assert.equal(res.status, 200);
    const plan = res.body.data;
    assert.equal(plan.daysCount, 3);
    assert.equal(plan.days.length, 3);
    assert.equal(plan.relaxed, false);
    assert.equal(plan.people, 2);
    // Day 1 is the start date; days run consecutively.
    assert.equal(new Date(plan.days[0].date).toISOString().slice(0, 10), '2026-12-12');
    assert.equal(new Date(plan.days[2].date).toISOString().slice(0, 10), '2026-12-14');
    // Every planned place is heritage and the closed palace is excluded.
    const names = plan.days.flatMap((d) => d.places.map((p) => p.destination.name));
    assert.ok(names.length > 0);
    assert.ok(!names.includes('Closed Palace'));
    assert.ok(names.every((n) => n !== 'Sayaji Baug' && n !== 'Sursagar Lake'));
    for (const day of plan.days) {
      for (const p of day.places) {
        assert.ok(p.startTime.length > 0);
        assert.equal(p.matchedVariety, true);
      }
    }
    assert.equal(typeof plan.totalFeePerPerson, 'number');
    assert.ok(plan.totalFeePerPerson >= 200); // palace fee is in the plan
  });

  it('relaxes the variety when forts alone cannot fill the days', async () => {
    const user = await h.createUser();
    const res = await request(app)
      .post('/api/v1/trips/plan')
      .set(h.authHeader(user))
      .send({ people: 1, startDate: '2026-12-12', endDate: '2026-12-14', variety: 'forts' });
    assert.equal(res.status, 200);
    const plan = res.body.data;
    assert.equal(plan.relaxed, true);
    assert.equal(plan.days.length, 3);
    const names = plan.days.flatMap((d) => d.places.map((p) => p.destination.name));
    assert.ok(names.includes('Champaner–Pavagadh'));
    // Relaxed places are flagged so the UI can say so honestly.
    assert.ok(plan.days.flatMap((d) => d.places).some((p) => p.matchedVariety === false));
  });

  it('plans natural places only for the natural variety', async () => {
    const user = await h.createUser();
    const res = await request(app)
      .post('/api/v1/trips/plan')
      .set(h.authHeader(user))
      .send({ people: 1, startDate: '2026-12-12', endDate: '2026-12-13', variety: 'natural' });
    assert.equal(res.status, 200);
    const names = res.body.data.days.flatMap((d) => d.places.map((p) => p.destination.name));
    assert.ok(names.includes('Sayaji Baug'));
    assert.ok(names.includes('Sursagar Lake'));
    assert.ok(!names.includes('Laxmi Vilas Palace'));
  });

  it('rejects bad dates, too many days and bad varieties', async () => {
    const user = await h.createUser();
    const header = h.authHeader(user);
    const badEnd = await request(app)
      .post('/api/v1/trips/plan')
      .set(header)
      .send({ people: 2, startDate: '2026-12-14', endDate: '2026-12-12', variety: 'all' });
    assert.equal(badEnd.status, 400);
    const tooLong = await request(app)
      .post('/api/v1/trips/plan')
      .set(header)
      .send({ people: 2, startDate: '2026-12-12', endDate: '2026-12-20', variety: 'all' });
    assert.equal(tooLong.status, 400);
    const badVariety = await request(app)
      .post('/api/v1/trips/plan')
      .set(header)
      .send({ people: 2, startDate: '2026-12-12', endDate: '2026-12-13', variety: 'beaches' });
    assert.equal(badVariety.status, 400);
  });

  it('requires a login', async () => {
    const res = await request(app)
      .post('/api/v1/trips/plan')
      .send({ people: 2, startDate: '2026-12-12', endDate: '2026-12-13', variety: 'all' });
    assert.equal(res.status, 401);
  });
});

describe('POST /api/v1/trips (manual)', () => {
  it('builds a day-wise plan from placeIds with people and a fee total', async () => {
    const user = await h.createUser();
    const res = await request(app)
      .post('/api/v1/trips')
      .set(h.authHeader(user))
      .send({
        title: 'My Vadodara weekend',
        placeIds: [destBySlug.get('laxmi-vilas-palace')._id, destBySlug.get('kirti-mandir')._id],
        startDate: '2026-12-12',
        endDate: '2026-12-13',
        people: 3,
      });
    assert.equal(res.status, 201);
    const trip = res.body.data;
    assert.equal(trip.title, 'My Vadodara weekend');
    assert.equal(trip.people, 3);
    assert.equal(trip.days.length, 2);
    assert.equal(trip.days[0].places.length, 2);
    // Nearest first (Kirti Mandir ~2 km, palace ~3.5 km): the day's route
    // starts near the station and moves outward, it is not input order.
    assert.equal(trip.days[0].places[0].destination.name, 'Kirti Mandir');
    assert.equal(trip.days[0].places[1].destination.name, 'Laxmi Vilas Palace');
    assert.ok(trip.days[0].places[0].startTime.length > 0);
    assert.equal(trip.estimatedFeePerPerson, 200); // 200 palace + 0 temple
    assert.equal(trip.destinations.length, 2);
  });

  it('resolves destination names (the old create dialog path)', async () => {
    const user = await h.createUser();
    const res = await request(app)
      .post('/api/v1/trips')
      .set(h.authHeader(user))
      .send({
        title: 'By name',
        destinationNames: ['Sayaji Baug', 'Sursagar Lake'],
        startDate: '2026-12-12',
        endDate: '2026-12-12',
      });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.days.length, 1);
    assert.equal(res.body.data.days[0].places.length, 2);
  });

  it('stores an exact client day plan (AI plan with a swap) as given', async () => {
    const user = await h.createUser();
    const palace = destBySlug.get('laxmi-vilas-palace');
    const museum = destBySlug.get('baroda-museum');
    const res = await request(app)
      .post('/api/v1/trips')
      .set(h.authHeader(user))
      .send({
        title: 'Swapped plan',
        startDate: '2026-12-12',
        endDate: '2026-12-13',
        people: 2,
        days: [
          { date: '2026-12-12', places: [{ destination: String(palace._id), startTime: '9:00 AM' }] },
          { date: '2026-12-13', places: [{ destination: String(museum._id), startTime: '10:00 AM' }] },
        ],
      });
    assert.equal(res.status, 201);
    const trip = res.body.data;
    assert.equal(trip.days.length, 2);
    assert.equal(trip.days[0].places[0].destination.name, 'Laxmi Vilas Palace');
    assert.equal(trip.days[0].places[0].startTime, '9:00 AM');
    assert.equal(trip.days[1].places[0].destination.name, 'Baroda Museum');
    assert.equal(trip.estimatedFeePerPerson, 210);
  });

  it('rejects an end date before the start date', async () => {
    const user = await h.createUser();
    const res = await request(app)
      .post('/api/v1/trips')
      .set(h.authHeader(user))
      .send({
        title: 'Bad dates',
        placeIds: [destBySlug.get('laxmi-vilas-palace')._id],
        startDate: '2026-12-13',
        endDate: '2026-12-12',
      });
    assert.equal(res.status, 400);
  });
});

describe('follow a journey', () => {
  async function makeTrip(owner) {
    const res = await request(app)
      .post('/api/v1/trips')
      .set(h.authHeader(owner))
      .send({
        title: 'Vadodara heritage weekend',
        placeIds: [destBySlug.get('laxmi-vilas-palace')._id, destBySlug.get('kirti-mandir')._id],
        startDate: '2026-11-21',
        endDate: '2026-11-22',
        people: 2,
      });
    assert.equal(res.status, 201);
    return res.body.data;
  }

  it('owner can follow their own trip with new dates (dates shift, basedOn set)', async () => {
    const owner = await h.createUser();
    const source = await makeTrip(owner);
    const res = await request(app)
      .post(`/api/v1/trips/${source._id}/follow`)
      .set(h.authHeader(owner))
      .send({ startDate: '2026-12-12', endDate: '2026-12-13', people: 4 });
    assert.equal(res.status, 201);
    const copy = res.body.data;
    assert.equal(copy.title, 'Vadodara heritage weekend');
    assert.equal(copy.people, 4);
    assert.equal(copy.basedOn.title, 'Vadodara heritage weekend');
    assert.equal(copy.basedOn.ownerName, 'Test User');
    assert.equal(copy.basedOn.trip, String(source._id));
    assert.equal(new Date(copy.startDate).toISOString().slice(0, 10), '2026-12-12');
    assert.equal(new Date(copy.days[0].date).toISOString().slice(0, 10), '2026-12-12');
    const copiedNames = copy.days[0].places.map((p) => p.destination.name).sort();
    assert.deepEqual(copiedNames, ['Kirti Mandir', 'Laxmi Vilas Palace']);
  });

  it('a stranger cannot follow a private trip, but can after it is shared', async () => {
    const owner = await h.createUser();
    const stranger = await h.createUser({ username: 'stranger', email: 'st@roamly.test' });
    const source = await makeTrip(owner);
    const blocked = await request(app)
      .post(`/api/v1/trips/${source._id}/follow`)
      .set(h.authHeader(stranger))
      .send({ startDate: '2026-12-12', endDate: '2026-12-13' });
    assert.equal(blocked.status, 403);
    const shared = await request(app)
      .put(`/api/v1/trips/${source._id}`)
      .set(h.authHeader(owner))
      .send({ isPublic: true });
    assert.equal(shared.status, 200);
    assert.equal(shared.body.data.isPublic, true);
    const followed = await request(app)
      .post(`/api/v1/trips/${source._id}/follow`)
      .set(h.authHeader(stranger))
      .send({ startDate: '2026-12-12', endDate: '2026-12-13' });
    assert.equal(followed.status, 201);
    assert.equal(followed.body.data.basedOn.ownerName, 'Test User');
  });

  it('GET /trips/public lists only shared journeys', async () => {
    const owner = await h.createUser();
    const source = await makeTrip(owner);
    const before = await request(app).get('/api/v1/trips/public');
    assert.equal(before.status, 200);
    assert.equal(before.body.data.length, 0);
    await request(app).put(`/api/v1/trips/${source._id}`).set(h.authHeader(owner)).send({ isPublic: true });
    const after = await request(app).get('/api/v1/trips/public');
    assert.equal(after.body.data.length, 1);
    assert.equal(after.body.data[0].title, 'Vadodara heritage weekend');
    assert.equal(after.body.data[0].owner.name, 'Test User');
  });
});

describe('POST /itineraries/:slug/save-as-trip (follow a journey)', () => {
  it('saves with dates, people and Roamly attribution', async () => {
    const user = await h.createUser();
    const itinerary = await Itinerary.create({
      slug: '3-days-in-vadodara',
      title: '3 Days in Vadodara',
      days: [
        {
          day: 1,
          title: 'Day 1',
          places: [destBySlug.get('laxmi-vilas-palace')._id, destBySlug.get('kirti-mandir')._id],
        },
        { day: 2, title: 'Day 2', places: [destBySlug.get('sayaji-baug')._id] },
      ],
    });
    const res = await request(app)
      .post(`/api/v1/itineraries/${itinerary.slug}/save-as-trip`)
      .set(h.authHeader(user))
      .send({ startDate: '2026-12-12', endDate: '2026-12-13', people: 3 });
    assert.equal(res.status, 201);
    const trip = res.body.data;
    assert.equal(trip.title, '3 Days in Vadodara');
    assert.equal(trip.people, 3);
    assert.equal(trip.basedOn.ownerName, 'Roamly');
    assert.equal(trip.days.length, 2);
    assert.equal(new Date(trip.days[0].date).toISOString().slice(0, 10), '2026-12-12');
    assert.equal(new Date(trip.days[1].date).toISOString().slice(0, 10), '2026-12-13');
    assert.equal(trip.days[0].places.length, 2);
    assert.equal(trip.days[1].places[0].destination.name, 'Sayaji Baug');
  });
});
