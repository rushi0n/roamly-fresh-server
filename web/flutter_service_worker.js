'use strict';
const MANIFEST = 'flutter-app-manifest';
const TEMP = 'flutter-temp-cache';
const CACHE_NAME = 'flutter-app-cache';

const RESOURCES = {"canvaskit/skwasm.worker.js": "89990e8c92bcb123999aa81f7e203b1c",
"canvaskit/skwasm.js.symbols": "262f4827a1317abb59d71d6c587a93e2",
"canvaskit/skwasm.wasm": "9f0c0c02b82a910d12ce0543ec130e60",
"canvaskit/chromium/canvaskit.wasm": "b1ac05b29c127d86df4bcfbf50dd902a",
"canvaskit/chromium/canvaskit.js": "671c6b4f8fcc199dcc551c7bb125f239",
"canvaskit/chromium/canvaskit.js.symbols": "a012ed99ccba193cf96bb2643003f6fc",
"canvaskit/canvaskit.wasm": "1f237a213d7370cf95f443d896176460",
"canvaskit/canvaskit.js": "66177750aff65a66cb07bb44b8c6422b",
"canvaskit/canvaskit.js.symbols": "48c83a2ce573d9692e8d970e288d75f7",
"canvaskit/skwasm.js": "694fda5704053957c2594de355805228",
"flutter.js": "f393d3c16b631f36852323de8e583132",
"flutter_bootstrap.js": "f26713b026f43b6f7baba5946aac0344",
"index.html": "feb59a161a7164a05ef864634d4d675d",
"/": "feb59a161a7164a05ef864634d4d675d",
"version.json": "1418e5d866d9dcc51e69107243c88278",
"assets/assets/images/destinations/laxmi-vilas-palace-1.jpg": "e2a767f9e39f7a1f61047df5119522ab",
"assets/assets/images/destinations/ajwa-water-park-2.jpg": "a804ee308570836ebadfdf40897d621c",
"assets/assets/images/destinations/ajwa-water-park-1.jpg": "081f09a42d377cfc7d412930d45e9845",
"assets/assets/images/destinations/ajwa-water-park-3.jpg": "4c148ff854e2e5df478896a2e8a0fb48",
"assets/assets/images/destinations/sursagar-lake-1.jpg": "c7aa63d7a303de158dcaa432c10c7fc7",
"assets/assets/images/destinations/sursagar-lake-3.jpg": "37b6a63a2bbc9b604830d3725b442713",
"assets/assets/images/destinations/laxmi-vilas-palace-2.jpg": "51792a34ad316a11b45ec430a7f5015f",
"assets/assets/images/destinations/eme-temple-2.jpg": "96db56743c2088d49b8135a904a717d3",
"assets/assets/images/destinations/laxmi-vilas-palace-3.jpg": "31b3bb95679f1cb030b5151f30bcb7d2",
"assets/assets/images/destinations/eme-temple-3.jpg": "b1c9e405774c2449872a2ee507ca7e5b",
"assets/assets/images/destinations/kirti-mandir-1.jpg": "27ac13a685df589549e85560fe8aed93",
"assets/assets/images/destinations/sursagar-lake-2.jpg": "9a622eacdc8720919ed065dbd8ecbc6f",
"assets/assets/images/destinations/eme-temple-1.jpg": "e3c97ca9fdeb3ec6911f78e33dbc03b7",
"assets/assets/images/destinations/champaner-pavagadh-3.jpg": "fbbad50b788518324c8c97f9b62c4065",
"assets/assets/images/destinations/champaner-pavagadh-2.jpg": "91a6fba1f8babffab200562e11198c9a",
"assets/assets/images/destinations/champaner-pavagadh-1.jpg": "7cdd0f56d2b5edb24d9afc19031800a0",
"assets/assets/images/destinations/sayaji-baug-3.jpg": "43fb72c1e04a756ed82a7c7f92380b2b",
"assets/assets/images/destinations/sayaji-baug-2.jpg": "dfc18bedf128b9ff14cd2f541306595b",
"assets/assets/images/destinations/sayaji-baug-1.jpg": "b99bb3aad5cf325ccf8e1e8b09f93d44",
"assets/assets/images/destinations/kirti-mandir-2.jpg": "4f06ca63a890c06ad52b541e94c48269",
"assets/assets/images/destinations/kirti-mandir-3.jpg": "2ae7f8d4d7fe95e4d0d425453ac9ca0a",
"assets/assets/images/destinations/baroda-museum-2.jpg": "f48ce0504828f4c6507f9e950631aacd",
"assets/assets/images/destinations/sardar-patel-planetarium-3.jpg": "4aefac86ea5e26bb4a7a4bfa003ba878",
"assets/assets/images/destinations/sardar-patel-planetarium-2.jpg": "26cf215de78adbce35d4e86d563a340f",
"assets/assets/images/destinations/mandvi-gate-1.jpg": "650eb9d713052d624cfc7617539670f6",
"assets/assets/images/destinations/nyay-mandir-1.jpg": "96d44235b8343d08a5fd98651cd31d0d",
"assets/assets/images/destinations/mandvi-gate-3.jpg": "7204db585ca3976be9292153d256b5f3",
"assets/assets/images/destinations/khanderao-market-2.jpg": "009ecb1c2840b09a8c71e050fc9bf290",
"assets/assets/images/destinations/nazarbaug-palace-1.jpg": "a3b6bc2e6c01e22a90c25dd3085ebcf0",
"assets/assets/images/destinations/khanderao-market-3.jpg": "8e51220f1047630a2f9f6046fbab0dd0",
"assets/assets/images/destinations/nazarbaug-palace-2.jpg": "585b16dba4c55f0b50e5256c48735094",
"assets/assets/images/destinations/nyay-mandir-2.jpg": "710b45512418ffd6336897ee2b9f2b94",
"assets/assets/images/destinations/nazarbaug-palace-3.jpg": "57df6a3fd7c802400bb6c9713f93612c",
"assets/assets/images/destinations/mandvi-gate-2.jpg": "0f8ee699076af157ba233c09e58c45cb",
"assets/assets/images/destinations/sardar-patel-planetarium-1.jpg": "5e955ecdfdf9c8a0cc876085377d0276",
"assets/assets/images/destinations/makarpura-palace-1.jpg": "8022ada14249dbc908f1cb1cc8a0e78c",
"assets/assets/images/destinations/tambekar-wada-3.jpg": "c47449db9160e40ee8f510ff1b57e318",
"assets/assets/images/destinations/README.md": "0b1275dfe524581c08e7d97a4e70ae50",
"assets/assets/images/destinations/makarpura-palace-3.jpg": "d6c6b943c6971e3e5af989142217cad8",
"assets/assets/images/destinations/ajwa-dam-1.jpg": "29321616ec4e1f4f11bab7fb9a73720e",
"assets/assets/images/destinations/fatehsingh-museum-2.jpg": "9c456849d42e41a23f217a8dc813edd8",
"assets/assets/images/destinations/baroda-museum-3.jpg": "e050064ff1aeb8f4d99d3c18c7ca5bee",
"assets/assets/images/destinations/fatehsingh-museum-1.jpg": "4f322f5a4415ffc1d3aa20fc15eb9c8b",
"assets/assets/images/destinations/aatapi-wonderland-1.jpg": "c0fedf8c909e7c7359281b4e64dac237",
"assets/assets/images/destinations/baps-atladara-2.jpg": "7bdcb892450ccb79170d03933e621d24",
"assets/assets/images/destinations/hazira-maqbara-3.jpg": "fe602decc7d14babaf90a00cc027fec9",
"assets/assets/images/destinations/baps-atladara-3.jpg": "5f5f2b94b64e6e8cea67e9d54940b5aa",
"assets/assets/images/destinations/hazira-maqbara-1.jpg": "dd8472ceae981cd7ea5241500e8f599e",
"assets/assets/images/destinations/sevasi-vav-3.jpg": "8d8a4fa842c0568cb55a9c8773924557",
"assets/assets/images/destinations/fatehsingh-museum-3.jpg": "b932a21f56f6a0223fac91a160487540",
"assets/assets/images/destinations/sevasi-vav-2.jpg": "4150135f82ff1f7e9c67774712f34e7a",
"assets/assets/images/destinations/hazira-maqbara-2.jpg": "9657c4beabbc935191c1b335bd076c63",
"assets/assets/images/destinations/sevasi-vav-1.jpg": "93d513256ae8814e21f185ea2ed7f0f8",
"assets/assets/images/destinations/aatapi-wonderland-2.jpg": "d595fd6a8fafae5ff0e16feb279ef0d1",
"assets/assets/images/destinations/pavagadh-mahakali-temple-1.jpg": "13559ecba6e425b7fb425c3639e5f10c",
"assets/assets/images/destinations/baps-atladara-1.jpg": "0cc414cd067450c2fe7d618184f65542",
"assets/assets/images/destinations/khanderao-market-1.jpg": "edce1e13a2d1b0635217e6ed7161ef21",
"assets/assets/images/destinations/baroda-museum-1.jpg": "3eb2f51bacb38b7fc5a29b2a283d08da",
"assets/assets/images/destinations/tambekar-wada-2.jpg": "f9d43a9f0271d51de7e41a3302798785",
"assets/assets/images/destinations/tambekar-wada-1.jpg": "e1e5c96ccffffb9917f4419d66d414cf",
"assets/assets/images/destinations/ajwa-dam-2.jpg": "9d15a22940c9f58a4ad24036080f70d1",
"assets/assets/images/destinations/makarpura-palace-2.jpg": "bc589e3305c43ca2f753bb8ca73514da",
"assets/assets/images/destinations/ajwa-dam-3.jpg": "c60cddd64abd1651fa338697f17fba6d",
"assets/assets/images/destinations/pavagadh-mahakali-temple-3.jpg": "6ca7dd5a5507241b88c210fd828b824c",
"assets/assets/images/destinations/pavagadh-mahakali-temple-2.jpg": "63275718f070e794f083e707d066ddac",
"assets/assets/images/destinations/aatapi-wonderland-3.jpg": "bdf638eda356ba431ab3356bf196bd08",
"assets/packages/cupertino_icons/assets/CupertinoIcons.ttf": "e986ebe42ef785b27164c36a9abc7818",
"assets/fonts/MaterialIcons-Regular.otf": "72774581eeb4c37e32e3278fcadb7ce4",
"assets/shaders/ink_sparkle.frag": "ecc85a2e95f5e9f53123dcaf8cb9b6ce",
"assets/AssetManifest.json": "2988f956e42c6994fcf2b2f077398f4a",
"assets/AssetManifest.bin": "2bc6feb4ec50b8ac6809f4aa5888b863",
"assets/FontManifest.json": "dc3d03800ccca4601324923c0b1d6d57",
"assets/AssetManifest.bin.json": "da590208c5dcb0b2fee66451d6428bb5",
"assets/NOTICES": "349ee27fae262b7a2be2c383d426a79d",
"icons/Icon-maskable-512.png": "301a7604d45b3e739efc881eb04896ea",
"icons/Icon-512.png": "96e752610906ba2a93c65f8abe1645f1",
"icons/Icon-maskable-192.png": "c457ef57daa1d16f64b27b786ec2ea3c",
"icons/Icon-192.png": "ac9a721a12bbc803b44f645561ecb1e1",
"main.dart.js": "6386928d3aa9d936412085741b64b619",
"favicon.png": "5dcef449791fa27946b3d35ad8803796",
"manifest.json": "3d32db6f163a9b4ae0e9118242fb8af4"};
// The application shell files that are downloaded before a service worker can
// start.
const CORE = ["main.dart.js",
"index.html",
"flutter_bootstrap.js",
"assets/AssetManifest.bin.json",
"assets/FontManifest.json"];

// During install, the TEMP cache is populated with the application shell files.
self.addEventListener("install", (event) => {
  self.skipWaiting();
  return event.waitUntil(
    caches.open(TEMP).then((cache) => {
      return cache.addAll(
        CORE.map((value) => new Request(value, {'cache': 'reload'})));
    })
  );
});
// During activate, the cache is populated with the temp files downloaded in
// install. If this service worker is upgrading from one with a saved
// MANIFEST, then use this to retain unchanged resource files.
self.addEventListener("activate", function(event) {
  return event.waitUntil(async function() {
    try {
      var contentCache = await caches.open(CACHE_NAME);
      var tempCache = await caches.open(TEMP);
      var manifestCache = await caches.open(MANIFEST);
      var manifest = await manifestCache.match('manifest');
      // When there is no prior manifest, clear the entire cache.
      if (!manifest) {
        await caches.delete(CACHE_NAME);
        contentCache = await caches.open(CACHE_NAME);
        for (var request of await tempCache.keys()) {
          var response = await tempCache.match(request);
          await contentCache.put(request, response);
        }
        await caches.delete(TEMP);
        // Save the manifest to make future upgrades efficient.
        await manifestCache.put('manifest', new Response(JSON.stringify(RESOURCES)));
        // Claim client to enable caching on first launch
        self.clients.claim();
        return;
      }
      var oldManifest = await manifest.json();
      var origin = self.location.origin;
      for (var request of await contentCache.keys()) {
        var key = request.url.substring(origin.length + 1);
        if (key == "") {
          key = "/";
        }
        // If a resource from the old manifest is not in the new cache, or if
        // the MD5 sum has changed, delete it. Otherwise the resource is left
        // in the cache and can be reused by the new service worker.
        if (!RESOURCES[key] || RESOURCES[key] != oldManifest[key]) {
          await contentCache.delete(request);
        }
      }
      // Populate the cache with the app shell TEMP files, potentially overwriting
      // cache files preserved above.
      for (var request of await tempCache.keys()) {
        var response = await tempCache.match(request);
        await contentCache.put(request, response);
      }
      await caches.delete(TEMP);
      // Save the manifest to make future upgrades efficient.
      await manifestCache.put('manifest', new Response(JSON.stringify(RESOURCES)));
      // Claim client to enable caching on first launch
      self.clients.claim();
      return;
    } catch (err) {
      // On an unhandled exception the state of the cache cannot be guaranteed.
      console.error('Failed to upgrade service worker: ' + err);
      await caches.delete(CACHE_NAME);
      await caches.delete(TEMP);
      await caches.delete(MANIFEST);
    }
  }());
});
// The fetch handler redirects requests for RESOURCE files to the service
// worker cache.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== 'GET') {
    return;
  }
  var origin = self.location.origin;
  var key = event.request.url.substring(origin.length + 1);
  // Redirect URLs to the index.html
  if (key.indexOf('?v=') != -1) {
    key = key.split('?v=')[0];
  }
  if (event.request.url == origin || event.request.url.startsWith(origin + '/#') || key == '') {
    key = '/';
  }
  // If the URL is not the RESOURCE list then return to signal that the
  // browser should take over.
  if (!RESOURCES[key]) {
    return;
  }
  // If the URL is the index.html, perform an online-first request.
  if (key == '/') {
    return onlineFirst(event);
  }
  event.respondWith(caches.open(CACHE_NAME)
    .then((cache) =>  {
      return cache.match(event.request).then((response) => {
        // Either respond with the cached resource, or perform a fetch and
        // lazily populate the cache only if the resource was successfully fetched.
        return response || fetch(event.request).then((response) => {
          if (response && Boolean(response.ok)) {
            cache.put(event.request, response.clone());
          }
          return response;
        });
      })
    })
  );
});
self.addEventListener('message', (event) => {
  // SkipWaiting can be used to immediately activate a waiting service worker.
  // This will also require a page refresh triggered by the main worker.
  if (event.data === 'skipWaiting') {
    self.skipWaiting();
    return;
  }
  if (event.data === 'downloadOffline') {
    downloadOffline();
    return;
  }
});
// Download offline will check the RESOURCES for all files not in the cache
// and populate them.
async function downloadOffline() {
  var resources = [];
  var contentCache = await caches.open(CACHE_NAME);
  var currentContent = {};
  for (var request of await contentCache.keys()) {
    var key = request.url.substring(origin.length + 1);
    if (key == "") {
      key = "/";
    }
    currentContent[key] = true;
  }
  for (var resourceKey of Object.keys(RESOURCES)) {
    if (!currentContent[resourceKey]) {
      resources.push(resourceKey);
    }
  }
  return contentCache.addAll(resources);
}
// Attempt to download the resource online before falling back to
// the offline cache.
function onlineFirst(event) {
  return event.respondWith(
    fetch(event.request).then((response) => {
      return caches.open(CACHE_NAME).then((cache) => {
        cache.put(event.request, response.clone());
        return response;
      });
    }).catch((error) => {
      return caches.open(CACHE_NAME).then((cache) => {
        return cache.match(event.request).then((response) => {
          if (response != null) {
            return response;
          }
          throw error;
        });
      });
    })
  );
}
