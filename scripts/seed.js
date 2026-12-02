'use strict';

/**
 * Roamly seed script.
 *
 * Destination data is hard-coded here from
 * ~/workspace/goals/roamly-travel-social-platform/files/vadodara-destinations-facts.md
 * (researched 28 Nov 2026). No fee, timing or distance is invented: where
 * sources conflict, entryFeeText shows a range plus "(verify at the counter)"
 * and feeVerified is false. Ajwa Water Park is NOT seeded (permanently
 * closed); AATAPI Wonderland is seeded instead.
 *
 * Usage: npm run seed
 */
require('dotenv').config();
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { connectDb } = require('../src/config/db');
const User = require('../src/models/User');
const Destination = require('../src/models/Destination');
const Post = require('../src/models/Post');
const Like = require('../src/models/Like');
const Follow = require('../src/models/Follow');
const Comment = require('../src/models/Comment');
const Notification = require('../src/models/Notification');
const Trip = require('../src/models/Trip');
const Itinerary = require('../src/models/Itinerary');

const photos = (slug, n) =>
  Array.from({ length: n }, (_, i) => `assets/images/destinations/${slug}-${i + 1}.jpg`);

const DESTINATIONS = [
  {
    name: 'Laxmi Vilas Palace',
    slug: 'laxmi-vilas-palace',
    category: 'Palace / Heritage',
    description:
      'Grand Indo-Saracenic royal residence of the Gaekwad family, built 1890 under Maharaja Sayajirao Gaekwad III — said to be ~4× the size of Buckingham Palace, still a private residence. Only the museum/Darbar Hall areas are open to visitors.',
    entryFeeText:
      '₹200–₹250 Indian adult / ₹400 foreigner (reports conflict — verify at the counter)',
    feeVerified: false,
    hoursText: '9:30 AM–5:00 PM, Tue–Sun (Sunday sometimes listed as 10:30 AM; last entry ~4:30 PM)',
    closedDay: 'Monday',
    bestSeason: 'October–March',
    idealDuration: '2–3 hours',
    distanceFromStationKm: null,
    distanceText: '~3–4 km by road from Vadodara Junction',
    howToReach: 'Auto-rickshaw or cab from Vadodara Junction, ~15 min; city bus also available.',
    highlights: [
      'Darbar Hall with Venetian mosaics, stained glass and Belgian chandeliers',
      'Maharaja Fatehsingh Museum with Raja Ravi Varma paintings',
      'Vast palace grounds, gardens and Navlakhi stepwell',
    ],
    photos: photos('laxmi-vilas-palace', 3),
    status: 'open',
  },
  {
    name: 'Sayaji Baug (Kamati Baug)',
    slug: 'sayaji-baug',
    category: 'Garden / Park',
    description:
      '113-acre (45-hectare) public garden on the Vishwamitri river, opened 8 Jan 1879 by Maharaja Sayajirao Gaekwad III — Vadodara\'s largest park, containing a zoo, Baroda Museum & Picture Gallery, planetarium, toy train and floral clock.',
    entryFeeText:
      'Garden: Free. Zoo: ₹30 adult / ₹20 child (below 12) per the current VMC tariff. Camera ₹100, video camera ₹150. Toy train ~₹40 adult / ₹20 child.',
    feeVerified: true,
    hoursText:
      'Garden ~5:00 AM–9:00 PM daily. Zoo: 8:15–11:30 AM & 2:30–6:00 PM. Museum 10:30 AM–5:30 PM; toy train 10 AM–8 PM.',
    closedDay: 'Thursday (zoo and toy train)',
    bestSeason: 'October–February',
    idealDuration: '2–3 hours for zoo + museum; half a day for the full park',
    distanceFromStationKm: null,
    distanceText: '~1–2 km from Vadodara Junction — directly opposite/near the station (Sayajigunj)',
    howToReach: 'Walkable in ~10–15 min from the station, or a 5-min auto ride.',
    highlights: [
      'Sayaji Baug Zoo — 874 animals, 89 species incl. Asiatic lions, tigers, leopards, aquarium',
      'Baroda Museum & Picture Gallery',
      'Toy train (3.5 km circuit), floral clock and Sardar Patel Planetarium',
    ],
    photos: photos('sayaji-baug', 3),
    status: 'open',
  },
  {
    name: 'Champaner–Pavagadh Archaeological Park',
    slug: 'champaner-pavagadh',
    category: 'Heritage',
    description:
      'UNESCO World Heritage Site since 2004 — the ruins of the 15th–16th-century pre-Mughal Islamic capital of Champaner spread over 1,329 hectares at the foot of Pavagadh Hill, with mosques, forts, palaces and stepwells plus Hindu/Jain temples on the hill.',
    entryFeeText:
      'Children under 15 free; SAARC/BIMSTEC ₹40; other foreigners ₹600 (ASI). Indian adult rate not confirmed — verify at the counter.',
    feeVerified: false,
    hoursText: 'Sunrise to sunset (ASI); guides commonly list 8:30 AM–5:00 PM daily. Helical stepwell 8:00 AM–6:00 PM.',
    closedDay: '',
    bestSeason: 'October–March',
    idealDuration: 'Half to full day (full-day trip from Vadodara including Pavagadh hill)',
    distanceFromStationKm: null,
    distanceText: '~45–50 km north-east of Vadodara Junction',
    howToReach:
      'GSRTC bus from Vadodara Central Bus Station toward Halol/Pavagadh, ~1.5 hrs; taxi/cab ~1–1.5 hrs.',
    highlights: [
      'Jami Masjid — grand 16th-century mosque',
      'Helical (spiral) stepwell and other stepwells/forts',
      'Pavagadh Hill temples (usually combined in one trip)',
    ],
    photos: photos('champaner-pavagadh', 3),
    status: 'open',
  },
  {
    name: 'Pavagadh Mahakali Temple (Kalika Mata Temple)',
    slug: 'pavagadh-mahakali-temple',
    category: 'Temple',
    description:
      'Ancient hilltop shrine to Goddess Mahakali (Kalika Mata) atop 800 m Pavagadh Hill — one of Gujarat\'s major Shakti Peethas, reached by the Udan Khatola ropeway or ~2,000 steps. Usually visited together with Champaner.',
    entryFeeText:
      'Temple darshan: Free. Ropeway: ₹150 normal / ₹80 child (below 110 cm), GST included — normal ticket is a return journey.',
    feeVerified: true,
    hoursText:
      'Darshan 6:00 AM–7:30 PM daily. Ropeway: 6:00 AM–6:45 PM per operator (plan around 5:45 PM closing per a Gujarat government release).',
    closedDay: '',
    bestSeason: 'October–March; Navratri is peak pilgrimage season — expect very heavy crowds',
    idealDuration: '2–3 hours on the hill (ropeway + darshan); half a day including travel from Vadodara',
    distanceFromStationKm: null,
    distanceText: '~50–54 km from Vadodara Junction (temple trust: 54 km to the temple)',
    howToReach:
      'Bus/cab to Champaner–Pavagadh, then a winding road / shared jeep up to Machi (ropeway base).',
    highlights: [
      'Mahakali darshan at the summit shrine (Kalika Mata centre, Mahakali and Bahuchara Mata)',
      'Udan Khatola ropeway ride with hill views',
      'Dudhiya Talav and panoramic views from the summit',
    ],
    photos: photos('pavagadh-mahakali-temple', 3),
    status: 'open',
  },
  {
    name: 'EME Temple (Dakshinamurthy Temple)',
    slug: 'eme-temple',
    category: 'Temple',
    description:
      'Striking modern Shiva temple built 1966 by the Indian Army\'s Corps of Electrical & Mechanical Engineers (EME), inside the Fatehgunj cantonment — a geodesic aluminium dome incorporating symbols of six religions, symbolising secularism and unity in diversity.',
    entryFeeText: 'Free',
    feeVerified: true,
    hoursText:
      '6:30 AM–8:30 PM, Monday–Saturday. Carry valid photo ID (Aadhaar) — mandatory security registration at the gate; phones and cameras are not allowed inside.',
    closedDay: 'Sunday',
    bestSeason: 'October–February; evenings when the dome is lit are recommended',
    idealDuration: '1–2 hours',
    distanceFromStationKm: null,
    distanceText: '~4–5 km by road from Vadodara Junction (Fatehgunj)',
    howToReach: 'Auto-rickshaw or cab from the station, ~10–15 min.',
    highlights: [
      'The aluminium geodesic dome itself — unlike any other temple in India',
      'Multi-faith architecture and garden complex (Buddha statue, rock-cave Shiva shrine, suspension bridge, musical fountain)',
      'Decommissioned army tank display and peaceful cantonment gardens',
    ],
    photos: photos('eme-temple', 3),
    status: 'open',
  },
  {
    name: 'AATAPI Wonderland',
    slug: 'aatapi-wonderland',
    category: 'Park',
    description:
      'Newer government theme park at Ajwa Garden, Rayan Talavdi — the live Ajwa-area water/theme park, ~2 km from the old Ajwa Fun World site (permanently closed). A separate place, not a rename of Ajwa Water Park.',
    entryFeeText:
      'Park Visit Only ₹55 adult / ₹30 child; Gold ₹1,000 adult / ₹700 child (June 2026 prices — verify at aatapiwonderland.com)',
    feeVerified: false,
    hoursText: '~11:00 AM–7:00 PM (Mon/Tue/Thu/Fri/Sat/Sun)',
    closedDay: 'Wednesday (reported by some sources — unverified)',
    bestSeason: 'October–March for the park; summer for the water attractions',
    idealDuration: 'Half to full day (unverified)',
    distanceFromStationKm: 25,
    distanceText: '~25 km from Vadodara Junction (unverified)',
    howToReach: 'Cab/auto from the station; bus toward Ajwa.',
    highlights: [
      'Water rides and theme-park attractions at Ajwa Garden',
      'Picnic lawns beside the Sayaji Sarovar reservoir',
    ],
    photos: photos('aatapi-wonderland', 3),
    status: 'open',
  },
  {
    name: 'Sursagar Lake',
    slug: 'sursagar-lake',
    category: 'Lake',
    description:
      '18th-century lake in the heart of the old city (Mandvi), originally Chandan Talav, built by Sureshwar Desai — ringed by ghats/promenade, famous for the 120-ft statue of Lord Shiva standing in the middle of the lake, lit up on Maha Shivratri.',
    entryFeeText: 'Free (public space). Boating is offered but boat charges are unverified — no price found.',
    feeVerified: true,
    hoursText: 'Open 24 hours, all days. Best experienced early morning or evening; special lighting on Saturday/Sunday evenings.',
    closedDay: '',
    bestSeason: 'October–March (winter); monsoon (June–September) also recommended when the lake is full',
    idealDuration: '30–60 minutes (45 min typical for an evening stroll)',
    distanceFromStationKm: null,
    distanceText: '~2.9–3 km from Vadodara Junction (Mandvi area)',
    howToReach: 'Auto-rickshaw or cab ~10 min; city bus on the old-city heritage loop (Station → Mandvi).',
    highlights: [
      'The 120-ft Shiva statue in the centre of the lake, especially illuminated at dusk / on Maha Shivratri',
      'Lakeside promenade evening stroll and photography',
      'Boating on the lake, and nearby old-city sights (Mandvi Gate, Nyay Mandir, Kirti Mandir)',
    ],
    photos: photos('sursagar-lake', 3),
    status: 'open',
  },
  {
    name: 'Kirti Mandir',
    slug: 'kirti-mandir',
    category: 'Temple / Heritage',
    description:
      '1936 Gaekwad royal cenotaph ("Temple of Fame") on Kothi Road near Vishwamitri Bridge — an E-shaped stone memorial with a 35 m shikhara, carved figures of the Gaekwad dynasty, and famous Nandalal Bose murals (Mahabharata scenes) inside the main hall.',
    entryFeeText:
      'Free according to most sources; one recent visitor review reports ₹250/person during renovation and one guide lists ₹20 — verify on arrival.',
    feeVerified: false,
    hoursText:
      'Conflicting across sources: Gujarat Tourism gives 8:00 AM–12:00 PM and 2:00–5:30 PM; other guides give 9:00 AM–5:00 PM, 9:30 AM–5:00 PM, or 10:00 AM–6:00 PM. Verify on arrival.',
    closedDay: '',
    bestSeason: 'October–March',
    idealDuration: '45–60 minutes',
    distanceFromStationKm: 1.5,
    distanceText: '~1.5 km from Vadodara Junction',
    howToReach: '5-min auto-rickshaw or ~15-min walk south from the station.',
    highlights: [
      'Nandalal Bose murals in the main hall — note the hall is often closed except on special occasions',
      'Carved stone figures of Gaekwad rulers and the undivided-India map / royal photographs in the corridors',
      'The shikhara topped with bronze sun, moon and earth',
    ],
    photos: photos('kirti-mandir', 3),
    status: 'open',
  },
  {
    name: 'Baroda Museum & Picture Gallery',
    slug: 'baroda-museum',
    category: 'Museum',
    description:
      'Museum founded 1894 inside Sayaji Baug (Kamati Baug), built under Maharaja Sayajirao Gaekwad III — archaeology, natural history, European and Indian art, Mughal miniatures and Tibetan art in a red-brick Indo-Saracenic building.',
    entryFeeText:
      '₹10 adult / ₹5 child (older sources) to ₹100 Indian adult (recent reports); ₹200–₹250 foreigner — verify at the counter.',
    feeVerified: false,
    hoursText: '10:30 AM–5:00/5:30 PM. Closed day conflicting (Monday per most guides; Thursday per Google Maps listing) — unverified.',
    closedDay: 'Monday or Thursday — unverified',
    bestSeason: 'October–February',
    idealDuration: '1.5–2 hours',
    distanceFromStationKm: null,
    distanceText: '~1–2 km from Vadodara Junction (inside Sayaji Baug)',
    howToReach: 'Walkable, or a 5–10-min auto/cab; Sayaji Baug is across from the station/bus stand.',
    highlights: [
      'Egyptian mummy and blue-whale skeleton',
      '5th-century Akota bronzes',
      'Mughal miniature paintings and the European art wing',
    ],
    photos: photos('baroda-museum', 3),
    status: 'open',
  },
  {
    name: 'Maharaja Fatehsingh Museum',
    slug: 'fatehsingh-museum',
    category: 'Museum',
    description:
      'Royal art museum in the former Motibaug School (converted to a museum in 1961) on the Laxmi Vilas Palace estate — the Gaekwad family\'s collection assembled by Maharaja Sayajirao Gaekwad III on his travels. The palace itself is still the royal family\'s private residence; only parts are open.',
    entryFeeText:
      '₹150–₹250 adult (reports range ₹60–₹250); children ₹40–100 depending on source — verify at the gate.',
    feeVerified: false,
    hoursText: '10:00/10:30 AM–5:00/5:30 PM, Tuesday–Sunday.',
    closedDay: 'Monday',
    bestSeason: 'October–March',
    idealDuration: '1.5–2 hours for the museum alone; half a day combined with the palace grounds',
    distanceFromStationKm: 4,
    distanceText: '~4 km from Vadodara Junction',
    howToReach:
      '~15-min auto/cab. Note: the museum entrance is via a separate/last gate near the flyover, not the main palace gate.',
    highlights: [
      '30+ original Raja Ravi Varma paintings commissioned by the Gaekwads',
      'European oils, marble and bronze sculpture',
      'Chinese/Japanese porcelain, royal artefacts and the prince\'s miniature working toy train',
    ],
    photos: photos('fatehsingh-museum', 3),
    status: 'open',
  },
  {
    name: 'Sardar Patel Planetarium',
    slug: 'sardar-patel-planetarium',
    category: 'Museum',
    description:
      'Pyramid-shaped planetarium (inaugurated 12 July 1976, renovated and reopened 24 Oct 2017) inside Sayaji Baug, with a 12 m dome, ~156–200 seats, and a Space Master projector showing the solar system, stars and nebulae. Status to verify — reported shut ~2 years for modernisation; Google lists "Permanently Closed" while the VMC page still shows timings.',
    entryFeeText: '₹20 per person above age 3; free below 3 (VMC page, as listed when open)',
    feeVerified: true,
    hoursText: 'Shows only, 3:45–6:00 PM; show times 4:00 PM Gujarati, 5:00 PM English, 6:00 PM Hindi (30 min each).',
    closedDay: 'Thursday',
    bestSeason: 'October–March; evening shows are the draw',
    idealDuration: '~30–35 min per show; ~1 hour including exhibits',
    distanceFromStationKm: null,
    distanceText: 'Inside Sayaji Baug, ~1–2 km from the station — enter via Sayaji Baug Gate No. 1, Kala Ghoda Circle',
    howToReach: 'Walkable or a 5–10-min auto from the station.',
    highlights: [
      'Full-dome "Saur Pradarshan" sky show in Gujarati/Hindi/English',
      'Working model of the solar system and astronomy exhibits',
      'The pyramid building itself and its observatory',
    ],
    photos: photos('sardar-patel-planetarium', 3),
    status: 'verify-status',
  },
  {
    name: 'Mandvi Gate',
    slug: 'mandvi-gate',
    category: 'Heritage',
    description:
      'Square, four-storey pavilion with three arched openings on each side and a domed clock tower, standing at the exact centre of the old walled city where the roads to its four gates meet. Built by Sultan Muzaffar (1511–26), restored 1736, upper storeys added by Ganpatrao Gaekwad in 1856. Former toll gate and announcement point of Baroda State; now a busy traffic roundabout in the old-city market area.',
    entryFeeText: 'Free (open-air public monument; no ticket)',
    feeVerified: true,
    hoursText: 'Open-air and always accessible — listings give 24 hours or 10:00 AM–10:00 PM; no closed day.',
    closedDay: '',
    bestSeason: 'October–March; evenings and festival nights (when lit up) are the best time of day',
    idealDuration: '15–30 minutes (photo stop + walk around the old-city bazaar)',
    distanceFromStationKm: 4,
    distanceText: '~4 km from Vadodara Junction',
    howToReach: '~12–15-min auto/cab into the old city.',
    highlights: [
      'The Indo-Saracenic arches, jaali work and clock tower — one of Vadodara\'s most photographed landmarks',
      'A Meldi Mata temple and a Shiva–Parvati shrine under the same canopy as an Islamic shrine with Quranic inscriptions',
      'The surrounding old-city bazaars (Raopura/Mandvi) for street shopping and food',
    ],
    photos: photos('mandvi-gate', 3),
    status: 'open',
  },
  {
    name: 'Nyay Mandir',
    slug: 'nyay-mandir',
    category: 'Heritage',
    description:
      'The "Temple of Justice" — an 1896 Indo-Saracenic/Byzantine building by architect Robert Chisholm, built by Maharaja Sayajirao Gaekwad III in memory of Maharani Chimnabai I. The District Court vacated the building in March 2018; restoration is planned, with conversion into a museum/cultural centre. Exterior viewing/photography only — interior not visitable.',
    entryFeeText: 'Free for exterior viewing. No interior ticket exists.',
    feeVerified: true,
    hoursText: 'Not applicable — interior closed. Hours listed on travel sites conflict with the closure reporting and are unverified.',
    closedDay: '',
    bestSeason: 'October–March (for an exterior/photo stop)',
    idealDuration: '20–30 minutes (exterior only)',
    distanceFromStationKm: 3,
    distanceText: '~3 km from Vadodara Junction',
    howToReach: '~10-min auto/cab, near Sursagar Lake in the old city.',
    highlights: [
      'The Byzantine domes and Italian-marble facade — one of the city\'s grandest heritage exteriors',
      'The central hall\'s Chimnabai statue and mosaic work (visible only if/when it reopens — do not promise)',
      'Pairing with Sursagar Lake and the Mangal Bazaar across the road',
    ],
    photos: photos('nyay-mandir', 2),
    status: 'exterior-only',
  },
  {
    name: 'Khanderao Market',
    slug: 'khanderao-market',
    category: 'Heritage / Food',
    description:
      'Palatial Indo-Saracenic market building (1906–07) by Robert Chisholm, built by Maharaja Sayajirao Gaekwad III as a gift to the municipality for his silver jubilee and named after his predecessor Khanderao Gaekwad. Now houses Vadodara Municipal Corporation offices, with a wholesale fresh vegetable and flower market in the back garden.',
    entryFeeText: 'Free (no admission fee for the building exterior or market areas; you pay only for what you buy)',
    feeVerified: true,
    hoursText:
      'Building listed 9:00 AM–8:00 PM daily. The vegetable/flower market itself starts much earlier — ~4:00 AM–7:30 PM. Go early morning for the freshest produce.',
    closedDay: '',
    bestSeason: 'October–March; early morning is the best time of day',
    idealDuration: '1–2 hours (browsing + photography + street food)',
    distanceFromStationKm: null,
    distanceText: '~3–4 km from Vadodara Junction (Rajmahal Road, Kevdabaug, city centre)',
    howToReach: '~10–15-min auto/cab/bus from the station.',
    highlights: [
      'The 1906 Indo-Saracenic architecture — central dome, arches, and the Khanderao statue — a top street-photography spot',
      'The wholesale flower and vegetable market in the back garden',
      'Clothing/food stalls in the garden and nearby Gujarati street snacks',
    ],
    photos: photos('khanderao-market', 3),
    status: 'open',
  },
  {
    name: 'Nazarbaug Palace',
    slug: 'nazarbaug-palace',
    category: 'Heritage',
    description:
      '19th-century Gaekwad palace (built 1871, Italian-Renaissance style) on Panigate Road, Chhipwad, near Mandvi Gate. Once the royal treasury and coronation venue; famous in its day for the Sheesh Mahal (glass palace) and royal collections. HERITAGE NOTE ONLY: the original palace was completely razed in October 2014; a shopping mall of the same name now stands on the site. Do not present it as a palace visit.',
    entryFeeText: 'Free — to view the exterior / enter the mall. No palace ticket exists.',
    feeVerified: true,
    hoursText: 'The mall/complex is listed 9:00 AM–6:00 PM daily (JustDial) and 9:00 AM–10:00 PM daily (nazarbaug.com/Google listing) — conflicting, unverified.',
    closedDay: '',
    bestSeason: 'October–March (general Vadodara pleasant-weather window; applies to the exterior/market area)',
    idealDuration: '~30 minutes for the exterior and Mandvi area; longer only if shopping in the mall',
    distanceFromStationKm: 3,
    distanceText: '~3 km from Vadodara Junction (unverified by a live map check)',
    howToReach: 'Auto-rickshaw or cab, ~10–15 min; city bus towards Mandvi.',
    highlights: [
      'The historic Mandvi Gate / old-city market area around the site',
      'The mall\'s vintage-style elevation echoing the old palace facade',
      'Budget shopping (notably the ₹20 fixed-price shops) in the complex',
    ],
    photos: photos('nazarbaug-palace', 3),
    status: 'heritage-note',
  },
  {
    name: 'Makarpura Palace',
    slug: 'makarpura-palace',
    category: 'Palace / Heritage',
    description:
      'Grand 1870 Gaekwad summer palace in Italian-Renaissance style, built by Maharaja Khande Rao and renovated by Sayajirao Gaekwad III — a three-storey pillared palace with landscaped gardens and ivory fountains, in Himmat Nagar, Makarpura. HERITAGE NOTE ONLY: now the Indian Air Force\'s No. 17 Tetra School (training school); public access is permanently closed. Exterior viewing only, if at all — do not promise entry.',
    entryFeeText: 'Not applicable — no public entry.',
    feeVerified: true,
    hoursText: 'None for the public — not applicable. Do not publish the old 9:30 AM–6:00 PM timings as current.',
    closedDay: '',
    bestSeason: 'October–March, for any exterior glimpse',
    idealDuration: 'Not applicable as a visit; ~15–30 min exterior photo stop at most, if passing',
    distanceFromStationKm: null,
    distanceText: '~8–9 km south by road from Vadodara Junction',
    howToReach: 'Auto/cab or city bus; Makarpura station is ~2 km from the palace.',
    highlights: [
      'Italian-Renaissance facade and pillared exterior (viewable from outside only)',
      'Historic landscaped gardens (not accessible)',
      'Gaekwad summer-palace history (1870, Khande Rao / Sayajirao III)',
    ],
    photos: photos('makarpura-palace', 3),
    status: 'heritage-note',
  },
  {
    name: 'Tambekar Wada',
    slug: 'tambekar-wada',
    category: 'Heritage',
    description:
      'A 19th-century (c. 1849–54 / 1874 in some sources) three-to-four-storey Maratha wooden townhouse in Raopura/Dandia Bazar, former residence of Bhau Tambekar, Diwan of Baroda State. Famous for its extensive tempera murals (Mahabharata, Ramayana, Krishna\'s life, Anglo-Maratha war scenes) on the first and second floors; maintained by the Archaeological Survey of India (ASI).',
    entryFeeText: 'Free (one guide mentions a possible nominal ASI fee of ₹5–₹25 — unverified)',
    feeVerified: false,
    hoursText: '10:00 AM–5:00 PM — Gujarat Tourism (official) and Wanderlog/Google listing agree.',
    closedDay: 'Conflicting/unverified — some guides say daily, one says closed Mondays, another says Mon–Fri only',
    bestSeason: 'October–March; visit in daylight, as the murals need natural light',
    idealDuration: '30–60 minutes',
    distanceFromStationKm: null,
    distanceText: '~2.7–3 km from Vadodara Junction',
    howToReach: 'Auto-rickshaw or taxi, ~10 min; walkable from Raopura/Clock Tower area and ~600 m from Sursagar Lake.',
    highlights: [
      '19th-century murals — Mahabharata, Ramayana and Krishna scenes on the upper floors',
      'Maratha wooden architecture — carved teak pillars, central courtyard, jali screens',
      'Only 1–2 floors open to visitors; some areas may be closed for restoration — check on arrival',
    ],
    photos: photos('tambekar-wada', 3),
    status: 'open',
  },
  {
    name: 'Hazira Maqbara',
    slug: 'hazira-maqbara',
    category: 'Heritage',
    description:
      'A 1586 Mughal-era mausoleum (red sandstone, octagonal platform, five arches, double dome, carved stone jali screens, Quranic inscriptions) housing the tombs of Qutb-ud-din Muhammad Khan — tutor of Prince Salim (later Emperor Jahangir) — and his son Naurang Khan. Set in a charbagh-style garden with a stepwell on the grounds; maintained by ASI. One of Vadodara\'s most underrated heritage sites.',
    entryFeeText:
      'Free (reports conflict — some older guides list ₹5–₹20; verify on arrival)',
    feeVerified: false,
    hoursText:
      'Conflicting — not confirmed. Most recent sources say 10:00 AM–7:00 PM daily; Treebo says 8:00 AM–6:30 PM; Savaari says 10:00 AM–5:00 PM, closed Thursdays.',
    closedDay: '',
    bestSeason: 'October–March; early morning or late afternoon for light and fewer crowds',
    idealDuration: '~1 hour',
    distanceFromStationKm: 5,
    distanceText: '~5 km from Vadodara Junction (approximate — origin stated as city centre)',
    howToReach: 'Auto-rickshaw or cab, ~15–20 min; ~1 km from Pratapnagar railway overbridge.',
    highlights: [
      'The domed tomb chamber — cenotaphs, carved jalis and Quranic inscriptions',
      'Mughal-meets-Maru-Gurjara architecture — red sandstone, arches, double dome',
      'The peaceful garden and the stepwell in the complex',
    ],
    photos: photos('hazira-maqbara', 3),
    status: 'open',
  },
  {
    name: 'BAPS Shri Swaminarayan Mandir, Atladara',
    slug: 'baps-atladara',
    category: 'Temple',
    description:
      'A large BAPS Swaminarayan temple in Atladara, built of pink Rajasthani sandstone and white marble with no structural steel, known for intricate stone carvings, domes, a garden with deity statues, and a calm, spacious campus (bhojan shala, sabha mandap, ample parking).',
    entryFeeText: 'Free',
    feeVerified: true,
    hoursText:
      'Daily 7:30 AM–12:00 PM and 4:00 PM–9:00 PM. Aarti: Mangla 6:00 AM, Shangar 7:30 AM, Rajbhog 11:15 AM, Sandhya 7:00 PM, Shayan 8:15 PM (aarti schedule unverified against BAPS.org).',
    closedDay: '',
    bestSeason: 'October–March. Evenings after sunset are recommended for the lighting.',
    idealDuration: '~40 minutes–1 hour',
    distanceFromStationKm: 6,
    distanceText: '~6 km from Vadodara Junction',
    howToReach: 'Auto-rickshaw or cab, ~15–20 min; city bus towards Atladara.',
    highlights: [
      'Intricate sandstone/marble carvings, domes and deity statues in the garden',
      'Daily aarti ceremonies (especially Sandhya Aarti at 7:00 PM) and the evening lighting',
      'Peaceful campus — sabha mandap, saints\' memorials, bhojan shala and parking on site',
    ],
    photos: photos('baps-atladara', 3),
    status: 'open',
  },
  {
    name: 'Sevasi Vav (Sevasi Stepwell)',
    slug: 'sevasi-vav',
    category: 'Heritage',
    description:
      'A ~500-year-old stepwell (built c. 1480–1496, Vikram Samvat 1549, during Sultan Mahmud Begada\'s reign) in Sevasi village on the Sevasi–Sindhrot Road. A 7-tier (Nanda-type) structure, ~24 m deep, with carved stone pillars and a small Shiva temple on a middle level; ASI-protected. Poorly maintained — visitors report dirty water, litter and slippery steps; one source says it is under active restoration with some areas restricted.',
    entryFeeText: 'Free — no entry charge',
    feeVerified: true,
    hoursText: 'Open site, no formal hours — visit during daylight hours. Google Business listing shows "Open 24 hours", which in practice means ungated, not staffed.',
    closedDay: '',
    bestSeason: 'October–February; dry season only — steps get slippery in/after the monsoon',
    idealDuration: '15–45 minutes',
    distanceFromStationKm: null,
    distanceText: '~8–10 km from Vadodara Junction by road (exact distance unverified)',
    howToReach:
      'City bus 27/27A from near Vadodara station towards Sevasi, ~15 min, stops very close to the vav. Otherwise auto/cab, ~25–45 min.',
    highlights: [
      'Descending 7-tiered stepped corridors and carved pillars — good for heritage photography, especially at golden hour',
      'The small Shiva temple on a middle level',
      'Quiet, uncrowded atmosphere — a hidden-gem stop on the way to Sindhrot. Wear non-slip shoes, carry a torch for the darker lower levels.',
    ],
    photos: photos('sevasi-vav', 3),
    status: 'open',
  },
];

const ITINERARY = {
  slug: '3-days-in-vadodara',
  title: '3 Days in Vadodara',
  subtitle: 'Heritage walk, a UNESCO day trip and palace mornings — the best of Vadodara in three days.',
  coverPhoto: 'assets/images/destinations/laxmi-vilas-palace-1.jpg',
  totalBudgetText:
    'Ropeway ₹150 return / ₹80 child (below 110 cm). AATAPI Wonderland visit-only ₹55 adult / ₹30 child; Gold ₹1,000 adult / ₹700 child. Palace/museum fees vary — verify at the counter. No total is given because palace and museum fees are unverified.',
  days: [
    {
      day: 1,
      title: 'Central heritage walk',
      places: [
        'sayaji-baug',
        'baroda-museum',
        'kirti-mandir',
        'mandvi-gate',
        'nyay-mandir',
        'khanderao-market',
        'tambekar-wada',
        'sursagar-lake',
      ],
      notes:
        'Start at Sayaji Baug (Baroda Museum inside the garden), then Kirti Mandir, Mandvi Gate, Nyay Mandir (exterior only), Khanderao Market, Tambekar Wada, and end the day at Sursagar Lake in the evening.',
      budgetText: 'Sayaji Baug garden free; zoo ₹30 adult / ₹20 child. Palace/museum fees vary — verify at the counter.',
    },
    {
      day: 2,
      title: 'Champaner–Pavagadh full day',
      places: ['champaner-pavagadh', 'pavagadh-mahakali-temple'],
      notes:
        'Full-day trip ~45–50 km from Vadodara. Champaner UNESCO monuments in the morning, then the ropeway up Pavagadh Hill for Mahakali darshan. A car is near-essential; plan around the ropeway closing ~5:45 PM.',
      budgetText: 'Ropeway ₹150 return / ₹80 child (below 110 cm). Champaner Indian adult rate not confirmed — verify at the counter.',
    },
    {
      day: 3,
      title: 'Palaces, temples and the water park',
      places: ['laxmi-vilas-palace', 'fatehsingh-museum', 'eme-temple', 'aatapi-wonderland', 'sursagar-lake'],
      notes:
        'Morning at Laxmi Vilas Palace and the Fatehsingh Museum, then EME Temple, an afternoon at AATAPI Wonderland, and a final evening at Sursagar Lake.',
      budgetText: 'AATAPI visit-only ₹55 adult / ₹30 child; Gold ₹1,000 adult / ₹700 child. Palace/museum fees vary — verify at the counter.',
    },
  ],
};

const DEMO_USERS = [
  {
    name: 'Aarav Mehta',
    username: 'aarav_travels',
    email: 'aarav@roamly.demo',
    password: 'demo1234',
    bio: 'Weekend wanderer from Vadodara. Palaces, stepwells and street food.',
    avatarUrl: 'assets/images/destinations/laxmi-vilas-palace-2.jpg',
    role: 'traveller',
  },
  {
    name: 'Meera Shah',
    username: 'meera_wanders',
    email: 'meera@roamly.demo',
    password: 'demo1234',
    bio: 'Heritage walks and golden-hour photography. Gujarat, one city at a time.',
    avatarUrl: 'assets/images/destinations/sayaji-baug-2.jpg',
    role: 'traveller',
  },
  {
    name: 'Roamly',
    username: 'roamly',
    email: 'hello@roamly.demo',
    password: 'demo1234',
    bio: 'The official Roamly account — destination highlights from Vadodara and beyond.',
    avatarUrl: 'assets/images/destinations/mandvi-gate-2.jpg',
    role: 'traveller',
  },
  {
    name: 'Kabir Rathod',
    username: 'kabir_onroad',
    email: 'kabir@roamly.demo',
    password: 'demo1234',
    bio: 'Road trips and UNESCO sites. Champaner first, everywhere next.',
    avatarUrl: 'assets/images/destinations/champaner-pavagadh-2.jpg',
    role: 'traveller',
  },
  {
    name: 'Sana Sheikh',
    username: 'sana_explores',
    email: 'sana@roamly.demo',
    password: 'demo1234',
    bio: 'Gardens, lakes and slow mornings in Vadodara.',
    avatarUrl: 'assets/images/destinations/sayaji-baug-3.jpg',
    role: 'traveller',
  },
  {
    name: 'Dev Patel',
    username: 'dev_vadodara',
    email: 'dev@roamly.demo',
    password: 'demo1234',
    bio: 'Born in Vadodara, still discovering it. Markets, temples and street food.',
    avatarUrl: 'assets/images/destinations/khanderao-market-1.jpg',
    role: 'traveller',
  },
  {
    name: 'Roamly Admin',
    username: 'admin',
    email: 'admin@roamly.app',
    password: 'admin1234',
    bio: 'Roamly admin account.',
    role: 'admin',
  },
];

const DEMO_POSTS = [
  {
    author: 'aarav_travels',
    caption:
      'Laxmi Vilas Palace at golden hour — four times the size of Buckingham Palace, and the Darbar Hall inside is unreal. Go early, the light on the facade is worth it.',
    mediaUrls: ['assets/images/destinations/laxmi-vilas-palace-1.jpg', 'assets/images/destinations/laxmi-vilas-palace-2.jpg'],
    destination: 'laxmi-vilas-palace',
    budgetLevel: 'mid-range',
    travelStyle: 'Heritage walk',
  },
  {
    author: 'meera_wanders',
    caption:
      'Morning in Sayaji Baug — 113 acres of green right opposite the station. Zoo, toy train and the museum all in one walk.',
    mediaUrls: ['assets/images/destinations/sayaji-baug-1.jpg'],
    destination: 'sayaji-baug',
    budgetLevel: 'budget',
    travelStyle: 'Family day out',
  },
  {
    author: 'aarav_travels',
    caption:
      'Champaner–Pavagadh in one day: Jami Masjid in the morning, ropeway up to Mahakali Temple by evening. The ₹150 return ropeway ride is the best view in Gujarat.',
    mediaUrls: ['assets/images/destinations/champaner-pavagadh-1.jpg', 'assets/images/destinations/pavagadh-mahakali-temple-2.jpg'],
    destination: 'champaner-pavagadh',
    budgetLevel: 'budget',
    travelStyle: 'Day trip',
  },
  {
    author: 'meera_wanders',
    caption:
      'The 120-ft Shiva statue at Sursagar Lake, lit up at dusk. The whole old city gathers here in the evening — my favourite 45 minutes in Vadodara.',
    mediaUrls: ['assets/images/destinations/sursagar-lake-3.jpg'],
    destination: 'sursagar-lake',
    budgetLevel: 'budget',
    travelStyle: 'Evening stroll',
  },
  {
    author: 'roamly',
    caption:
      'EME Temple — a geodesic aluminium dome built by the Indian Army, with symbols of six religions in one structure. Carry your Aadhaar, phones stay at the gate.',
    mediaUrls: ['assets/images/destinations/eme-temple-1.jpg'],
    destination: 'eme-temple',
    budgetLevel: 'budget',
    travelStyle: 'Architecture',
  },
  {
    author: 'aarav_travels',
    caption:
      'Kirti Mandir — the Gaekwad cenotaph with Nandalal Bose murals inside. The main hall is often closed, so check before you go; the stonework alone is worth the stop.',
    mediaUrls: ['assets/images/destinations/kirti-mandir-1.jpg'],
    destination: 'kirti-mandir',
    budgetLevel: 'budget',
    travelStyle: 'Heritage walk',
  },
  {
    author: 'meera_wanders',
    caption:
      'Mandvi Gate at dusk — traffic still flows through arches built in 1511. The old-city bazaars around it are the real Vadodara.',
    mediaUrls: ['assets/images/destinations/mandvi-gate-1.jpg'],
    destination: 'mandvi-gate',
    budgetLevel: 'budget',
    travelStyle: 'Street photography',
  },
  {
    author: 'roamly',
    caption:
      'Tambekar Wada — a 19th-century Maratha townhouse where every wall tells a story from the Mahabharata and Ramayana. Free entry, daylight only, no flash.',
    mediaUrls: ['assets/images/destinations/tambekar-wada-1.jpg', 'assets/images/destinations/tambekar-wada-2.jpg'],
    destination: 'tambekar-wada',
    budgetLevel: 'budget',
    travelStyle: 'Heritage walk',
  },
];

async function seed() {
  await connectDb();
  // eslint-disable-next-line no-console
  console.log('Connected to MongoDB, clearing collections…');
  await Promise.all([
    User.deleteMany({}),
    Destination.deleteMany({}),
    Post.deleteMany({}),
    Like.deleteMany({}),
    Follow.deleteMany({}),
    Comment.deleteMany({}),
    Notification.deleteMany({}),
    Trip.deleteMany({}),
    Itinerary.deleteMany({}),
  ]);

  const destinations = await Destination.insertMany(DESTINATIONS);
  const bySlug = new Map(destinations.map((d) => [d.slug, d._id]));
  // eslint-disable-next-line no-console
  console.log(`Seeded ${destinations.length} destinations`);

  const itinerary = await Itinerary.create({
    ...ITINERARY,
    days: ITINERARY.days.map((d) => ({
      ...d,
      places: d.places.map((slug) => bySlug.get(slug)),
    })),
  });
  // eslint-disable-next-line no-console
  console.log(`Seeded itinerary "${itinerary.slug}" with ${itinerary.days.length} days`);

  const users = [];
  for (const u of DEMO_USERS) {
    const passwordHash = await bcrypt.hash(u.password, 10);
    // Demo accounts are already known to the admin (not "new") and use email auth.
    users.push(await User.create({ ...u, password: undefined, passwordHash, authProvider: 'email', adminSeen: true }));
  }
  const byUsername = new Map(users.map((u) => [u.username, u._id]));
  // eslint-disable-next-line no-console
  console.log(`Seeded ${users.length} users (6 demo + 1 admin)`);

  const posts = await Post.insertMany(
    DEMO_POSTS.map((p) => ({
      ...p,
      author: byUsername.get(p.author),
      destination: bySlug.get(p.destination),
      status: 'approved', // demo posts are pre-approved so the feed is not empty
    }))
  );
  // eslint-disable-next-line no-console
  console.log(`Seeded ${posts.length} demo posts`);

  // Make the feed feel alive: demo users follow each other, a couple of likes.
  const [aarav, meera, roamly] = ['aarav_travels', 'meera_wanders', 'roamly'].map((u) =>
    byUsername.get(u)
  );
  await Follow.insertMany([
    { follower: aarav, following: meera },
    { follower: aarav, following: roamly },
    { follower: meera, following: aarav },
    { follower: meera, following: roamly },
    { follower: roamly, following: aarav },
  ]);
  await User.updateOne({ _id: aarav }, { $set: { followingCount: 2, followersCount: 2 } });
  await User.updateOne({ _id: meera }, { $set: { followingCount: 2, followersCount: 1 } });
  await User.updateOne({ _id: roamly }, { $set: { followingCount: 1, followersCount: 2 } });
  await Like.insertMany([
    { user: meera, post: posts[0]._id },
    { user: roamly, post: posts[0]._id },
    { user: aarav, post: posts[3]._id },
  ]);
  await Post.updateOne({ _id: posts[0]._id }, { $set: { likesCount: 2 } });
  await Post.updateOne({ _id: posts[3]._id }, { $set: { likesCount: 1 } });
  // eslint-disable-next-line no-console
  console.log('Seeded demo follows + likes');
  // eslint-disable-next-line no-console
  console.log('Seed complete.');
  await mongoose.disconnect();
}

seed().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Seed failed:', err);
  process.exit(1);
});
