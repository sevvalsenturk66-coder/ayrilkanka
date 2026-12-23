const CACHE = "ayril-kanka-v4";
const CORE = ["./", "./index.html", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png", "./fonts/fonts.css", "./fonts/shrikhand-400-latin.woff2", "./fonts/shrikhand-400-latin-ext.woff2", "./fonts/outfit-latin.woff2", "./fonts/outfit-latin-ext.woff2", "./fonts/caveat-700-latin.woff2", "./fonts/caveat-700-latin-ext.woff2", "./sounds/ayril-kanka-1.mp3", "./sounds/ayril-kanka-2.mp3", "./online.js", "./firebase-config.js", "./vendor/firebase-db.js"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url); if (url.origin !== location.origin) return; // Firebase vb. dış istekler önbelleğe girmesin
  if (url.origin === location.origin && req.mode === "navigate") {
    // sayfa: önce internet (güncel sürüm), yoksa önbellek
    e.respondWith(fetch(req).then(r => { const cp = r.clone(); caches.open(CACHE).then(c => c.put("./index.html", cp)); return r; }).catch(() => caches.match("./index.html")));
    return;
  }
  // ikonlar ve Google Fonts: önce önbellek
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => { if (r.ok || r.type === "opaque") { const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); } return r; })));
});
