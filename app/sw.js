/* 折光 App · 离线缓存（PWA） */
const CACHE = 'zheguang-v65';
const ASSETS = [
  './',
  './index.html',
  './css/base.css',
  './css/app.css',
  './css/theme.css',
  './js/config.js',
  './js/screens.js',
  './js/emo.js',
  './js/store.js',
  './js/memory.js',
  './js/features.js',
  './js/companion.js',
  './js/voice.js',
  './js/audio.js',
  './js/ai.js',
  './js/desk.js',
  './js/app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './assets/open.mp4',
  './assets/p01-7fc7f38b54.jpg',
  './assets/audio/ambience-rain.mp3',
  './assets/audio/ambience-forest.mp3',
  './assets/audio/ambience-ocean.mp3',
  './assets/design/avatar/glz-calm.png',
  './assets/design/avatar/glz-happy.png',
  './assets/design/avatar/glz-low.png',
  './assets/design/avatar/glz-sleep.png',
  './assets/emo/joy.png',
  './assets/emo/warm.png',
  './assets/emo/calm.png',
  './assets/emo/full.png',
  './assets/emo/plain.png',
  './assets/emo/down.png',
  './assets/emo/grumpy.png',
  './assets/emo/anxious.png',
  './assets/emo/tired.png',
  './assets/emo/sad.png',
  './assets/emo/wronged.png',
  './assets/emo/numb.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(ASSETS.map(u => c.add(u).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  /* 静态资源（尤其开场视频）：缓存优先，避免每次打开都重新下载大文件 */
  if (/\.(mp4|webm|wav|mp3|ogg|png|jpe?g|gif|webp|svg|woff2?)$/i.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        return res;
      }))
    );
    return;
  }

  /* 页面与脚本：网络优先，离线回退缓存 */
  e.respondWith(
    fetch(req).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
      return res;
    }).catch(() =>
      caches.match(req).then(hit => hit || caches.match('./index.html'))
    )
  );
});
