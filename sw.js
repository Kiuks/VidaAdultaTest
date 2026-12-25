/**
 * VidaAdulta · Service Worker (Web Push nativo + Offline-first shell)
 * - Caché del shell estático (network-first con respaldo offline para Tareas y resto de módulos).
 * - Recepción de notificaciones Web Push nativas agrupadas (tag fijo por destinatario) y apertura de módulo.
 */
'use strict';

const CACHE_VERSION = 'va-shell-v13';
const SHELL_PATHS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './badge-96.png',
  './comun.js',
  './menu.js',
  './backup.js',
  './navidad.js',
  './Ahorros/',
  './Ahorros/index.html',
  './Tareas/',
  './Tareas/index.html',
  './Inversiones/',
  './Inversiones/index.html',
  './Inversiones/engine.js',
  './Deudas/',
  './Deudas/index.html',
  './Impuestos/',
  './Impuestos/index.html',
  './Recuerdos/',
  './Recuerdos/index.html',
  './Comunes/',
  './Comunes/index.html'
];

function absUrl(rel) {
  return new URL(rel, self.registration.scope).href;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    await Promise.allSettled(
      SHELL_PATHS.map(async p => {
        try {
          const url = absUrl(p);
          const resp = await fetch(url, { cache: 'reload' });
          if (resp && resp.ok) await cache.put(url, resp);
        } catch (e) {}
      })
    );
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(k => k.startsWith('va-shell-') && k !== CACHE_VERSION)
        .map(k => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

function shouldBypass(urlObj) {
  const host = urlObj.hostname;
  if (
    host.endsWith('googleapis.com') ||
    host.endsWith('firebaseapp.com') ||
    host.endsWith('firebaseio.com') ||
    host.endsWith('workers.dev') ||
    host.endsWith('ntfy.sh') ||
    host.endsWith('coingecko.com')
  ) return true;
  return false;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let urlObj;
  try { urlObj = new URL(req.url); } catch (e) { return; }
  if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') return;
  if (shouldBypass(urlObj)) return;

  // SDK Firebase versionado en gstatic: cache-first (inmutable por versión 10.12.2)
  if (urlObj.hostname === 'www.gstatic.com' && urlObj.pathname.startsWith('/firebasejs/')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_VERSION);
      const hit = await cache.match(req);
      if (hit) return hit;
      try {
        const net = await fetch(req);
        if (net && net.ok) cache.put(req, net.clone()).catch(() => {});
        return net;
      } catch (e) {
        return new Response('', { status: 503, statusText: 'Offline' });
      }
    })());
    return;
  }

  // Mismo origen dentro del scope de VidaAdulta: Network-first con respaldo offline en caché
  if (urlObj.origin !== self.location.origin) return;
  if (!urlObj.href.startsWith(self.registration.scope)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_VERSION);
    const cleanKey = urlObj.origin + urlObj.pathname;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const tId = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 3500) : null;
    try {
      const net = await fetch(req, ctrl ? { signal: ctrl.signal } : undefined);
      if (tId) clearTimeout(tId);
      if (net && net.ok && net.type === 'basic') {
        cache.put(cleanKey, net.clone()).catch(() => {});
      }
      return net;
    } catch (e) {
      if (tId) clearTimeout(tId);
      let cached = await cache.match(cleanKey);
      if (!cached && req.mode === 'navigate') {
        if (cleanKey.endsWith('/')) cached = await cache.match(cleanKey + 'index.html');
        else cached = await cache.match(cleanKey + '/index.html') || await cache.match(absUrl('./index.html'));
      }
      if (cached) return cached;
      return new Response('Sin conexión y recurso no guardado en caché.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});

// ---------- Web Push nativo ----------
self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let data = {};
    try {
      data = event.data ? event.data.json() : {};
    } catch (e) {
      data = { title: 'VidaAdulta', body: event.data ? event.data.text() : '' };
    }
    const tag = data.tag || 'va-notif';
    if (data.action === 'clear') {
      const ns = await self.registration.getNotifications({ tag });
      ns.forEach(n => n.close());
      return;
    }
    // [K 24-12, #85] Si el usuario ya tiene VidaAdulta abierta y visible en primer plano,
    // limpiar cualquier notificación externa anterior y no volver a mostrar barra del sistema.
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const hayVisible = clients.some(c => c.url && c.url.startsWith(self.registration.scope) && (c.focused || c.visibilityState === 'visible'));
    if (hayVisible) {
      const ns = await self.registration.getNotifications({ tag });
      ns.forEach(n => n.close());
      return;
    }
    const title = data.title || 'VidaAdulta';
    const opts = {
      body: data.body || '',
      icon: absUrl('./icon-192.png'),
      badge: absUrl('./badge-96.png'),
      tag,
      renotify: !data.silent,
      silent: !!data.silent,
      data: {
        url: data.url || './',
        app: data.app || ''
      }
    };
    await self.registration.showNotification(title, opts);
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const rawUrl = (event.notification.data && event.notification.data.url) || './';
  const targetUrl = /^https?:\/\//i.test(rawUrl)
    ? rawUrl
    : rawUrl.startsWith('/')
      ? new URL(rawUrl, self.location.origin).href
      : absUrl(rawUrl);

  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (c.url && c.url.startsWith(self.registration.scope)) {
        try { await c.focus(); } catch (e) {}
        if ('navigate' in c) {
          try { await c.navigate(targetUrl); } catch (e) {}
        }
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(targetUrl);
  })());
});

self.addEventListener('message', event => {
  const msg = event.data || {};
  if (msg.type === 'VA_SKIP_WAITING') {
    self.skipWaiting();
  } else if (msg.type === 'VA_CLEAR_NOTIF' && msg.tag) {
    event.waitUntil(
      self.registration.getNotifications({ tag: msg.tag }).then(ns => ns.forEach(n => n.close()))
    );
  }
});
