// Caches the app itself, never the user's data: /api/ always goes to the network, and
// the notebook lives in IndexedDB (see src/lib/store.ts).
const CACHE = 'notepad-v2';
const SHELL = ['/', '/manifest.json', '/icons/icon.svg', '/icons/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      // Only our own: on localhost the origin may be shared with other apps.
      .then(keys => Promise.all(keys.filter(k => k.startsWith('notepad-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// The first visit loads its scripts and fonts before this worker is in control, so the
// page sends their URLs over. Without this the app would only work offline from the
// second visit.
self.addEventListener('message', e => {
  if (e.data?.type !== 'cache') return;
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(e.data.urls.map(async url => {
    if (!(await c.match(url))) await c.add(url).catch(() => {});
  }))));
});

const save = (key, res) => {
  if (!res.ok || res.type !== 'basic') return;
  const copy = res.clone();
  return caches.open(CACHE).then(c => c.put(key, copy));
};

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // Every screen is the same document at "/", so one cached copy opens them all.
  if (e.request.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(e.request);
        if (url.pathname === '/') e.waitUntil(save('/', res) ?? Promise.resolve());
        return res;
      } catch (err) {
        return (await caches.match('/')) ?? Promise.reject(err);
      }
    })());
    return;
  }

  // Build output is content-hashed: whatever is cached is right.
  if (url.pathname.startsWith('/_next/static/')) {
    e.respondWith((async () => {
      const hit = await caches.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      e.waitUntil(save(e.request, res) ?? Promise.resolve());
      return res;
    })());
    return;
  }

  if (url.pathname === '/manifest.json' || url.pathname.startsWith('/icons/')) {
    e.respondWith(fetch(e.request).then(res => {
      e.waitUntil(save(e.request, res) ?? Promise.resolve());
      return res;
    }).catch(async err => (await caches.match(e.request)) ?? Promise.reject(err)));
  }
});

// ── The 22:30 reminder ──────────────────────────────────────────────────────
// The server only says it's time: it can't read the notebook. The app keeps tonight's text
// ready in the "notepad-device" database (src/lib/tonight.ts); a day the app wasn't opened
// gets the "nothing logged yet" one. A notification is always shown: browsers stop
// delivering pushes to a site that receives them silently.

const localDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const readTonight = () => new Promise(resolve => {
  const req = indexedDB.open('notepad-device', 1);
  req.onupgradeneeded = () => req.result.createObjectStore('kv');
  req.onerror = () => resolve(null);
  req.onsuccess = () => {
    const db = req.result;
    try {
      const get = db.transaction('kv').objectStore('kv').get('tonight');
      get.onsuccess = () => { db.close(); resolve(get.result || null); };
      get.onerror = () => { db.close(); resolve(null); };
    } catch (_) { db.close(); resolve(null); }
  };
});

self.addEventListener('push', e => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch (_) { /* not JSON */ }
  e.waitUntil((async () => {
    let msg, tag = 'koku-reminder', url = '/';
    if (data.type === 'nightly') {
      const t = await readTonight();
      msg = t ? (t.date === localDate() ? t.today : t.empty)
              : { title: 'Before you sleep', body: 'Log today’s meals and tick your habits.' };
      // The thought of the day, sent by the server: a fresh one every night.
      if (data.quote) msg = { title: msg.title, body: `“${data.quote}”\n${msg.body}` };
    } else {
      msg = { title: data.title || 'Koku', body: data.body || '' };
      tag = 'koku-account';
    }
    await self.registration.showNotification(msg.title, {
      body: msg.body, tag, renotify: true,
      icon: '/icons/icon-192.png', badge: '/icons/icon-192.png',
      data: { url },
    });
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow ? self.clients.openWindow(target) : undefined;
  }));
});
