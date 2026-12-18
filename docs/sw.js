// sw.js — «service worker» som gjør at appen virker uten nett.
//
// Første gang appen åpnes, lagres alle filene under i en hurtigbuffer (cache).
// Senere hentes de derfra, så appen starter også i kjelleren uten dekning.
//
// VIKTIG: Når du endrer en av filene, øk tallet i CACHE_NAME (v1 -> v2 osv.).
// Ellers kan telefonen fortsette å vise den gamle versjonen.

const CACHE_NAME = "styrkelogg-v5";
const FILES = [
  "./",
  "index.html",
  "styles.css",
  "exercises.js",
  "store.js",
  "app.js",
  "manifest.webmanifest",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(FILES)));
  self.skipWaiting();
});

// Rydd bort hurtigbuffere fra gamle versjoner av denne appen (ikke den andre
// appen som ligger på samme adresse).
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith("styrkelogg-") && k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Prøv nettet først (så du får nyeste versjon), bruk hurtigbufferen uten nett.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok && new URL(event.request.url).origin === self.location.origin) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }))
  );
});
