// UTME Mastery service worker: keeps the whole app available offline.
// Network first (new versions show up as soon as you are online); the saved copy is the offline fallback.
const CACHE = "utme-mastery-shell-v1"; // change this number if files are ever added or renamed
const SHELL = [
  "./", "./index.html", "./manifest.webmanifest", "./css/style.css",
  "./js/app.js", "./js/storage.js", "./js/tracker.js", "./js/voice.js",
  "./data/english.json", "./data/mathematics.json", "./data/physics.json", "./data/chemistry.json", "./data/questions.json",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable-512.png", "./icons/apple-touch-icon.png"
];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("utme-mastery-") && key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(networkFirst(request));
});
async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = new Request(request.url, { cache: "no-cache", credentials: "same-origin" });
    const response = await Promise.race([fetch(fresh), new Promise((_, reject) => setTimeout(() => reject(new Error("slow network")), 4000))]);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (error) {
    return (await cache.match(request, { ignoreSearch: true })) || (request.mode === "navigate" ? await cache.match("./index.html") : Response.error());
  }
}
