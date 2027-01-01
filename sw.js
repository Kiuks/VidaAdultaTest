/**
 * VidaAdulta · Service Worker (Web Push nativo + Offline-first shell)
 * - Con red manda la red; sin red, la copia guardada al instalar la versión (todas las piezas de la misma publicación).
 * - Recepción de notificaciones Web Push nativas agrupadas (tag fijo por destinatario) y apertura de módulo.
 */
'use strict';

// Hay que subirla en cada publicación: es lo que renueva la copia sin conexión
const CACHE_VERSION = 'v52';
// Test y producción comparten origen (y este fichero): la carpeta va en el nombre para que ninguno toque lo del otro
const SITIO = new URL(self.registration.scope).pathname.replace(/\//g, '').toLowerCase() || 'raiz';
const CACHE_SHELL = `va-shell-${SITIO}-${CACHE_VERSION}`;
const CACHE_DATOS = `va-datos-${SITIO}`;   // precios, imágenes y librerías externas: sobreviven al cambio de versión

const SHELL_PATHS = [
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './badge-96.png',
  './comun.css',
  './temas.js',
  './sync.js',
  './ui.js',
  './comun.js',
  './menu.js',
  './backup.js',
  './Ahorros/index.html',
  './Tareas/index.html',
  './Inversiones/index.html',
  './Inversiones/engine.js',
  './Impuestos/renta.js',
  './Deudas/index.html',
  './Impuestos/index.html',
  './Simulador/simulador.js',
  './Simulador/index.html',
  './Recuerdos/index.html',
  './Comunes/index.html'
];
// Se intentan guardar al instalar si aún no están, sin que un fallo lo impida. El resto (temas nuevos…) se guarda al verlo
const DATOS_PATHS = [
  './temas/anonuevo/fondo.jpg',
  './temas/anonuevo/fondo_ancho.jpg',
  './temas/anonuevo/cabecera.jpg',
  './Inversiones/precios.json',
  './Inversiones/precios_dia.json',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js',
  'https://unpkg.com/lightweight-charts@4.2.3/dist/lightweight-charts.standalone.production.js',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'
];

function absUrl(rel) {
  return new URL(rel, self.registration.scope).href;
}
// Una sola copia por fichero: sin ?v=… y con index.html explícito
function clave(url) {
  const u = new URL(url);
  return u.origin + u.pathname.replace(/\/$/, '/index.html');
}
const SHELL = new Set(SHELL_PATHS.map(absUrl));

// GitHub Pages sirve todo con max-age=600: durante 10 minutos el navegador reutiliza el fichero de su memoria sin preguntar aquí,
// y tras una publicación juntaría un comun.js viejo con un index.html nuevo. Todo lo propio sale marcado para preguntar siempre.
function sinMemoria(resp) {
  return new Response(resp.body, { headers: { 'Content-Type': resp.headers.get('Content-Type') || '', 'Cache-Control': 'no-cache' } });
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    // Un 404 se salta (fichero que esta versión no tiene); si falla la red no se instala y sigue la versión anterior, entera
    const piezas = await Promise.all([...SHELL].map(async url => {
      const resp = await fetch(url + '?v=' + CACHE_VERSION, { cache: 'reload' });
      if (!resp.ok && resp.status !== 404) throw new Error(resp.status + ' ' + url);
      return [url, resp];
    }));
    const shell = await caches.open(CACHE_SHELL);
    await Promise.all(piezas.filter(([, resp]) => resp.ok).map(([url, resp]) => shell.put(url, sinMemoria(resp))));

    const datos = await caches.open(CACHE_DATOS);
    await Promise.allSettled(DATOS_PATHS.map(absUrl).map(async url => {
      if (await datos.match(url)) return;
      const resp = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (resp.ok) await datos.put(url, resp);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const nombre of await caches.keys()) {
      if (nombre.startsWith(`va-shell-${SITIO}-`) && nombre !== CACHE_SHELL) await caches.delete(nombre);
      // Hasta la v40 el nombre no decía de quién era: se quita lo de este sitio y la caché entera si no queda nada del otro
      if (/^va-shell-v\d+$/.test(nombre)) {
        const vieja = await caches.open(nombre);
        const urls = (await vieja.keys()).map(r => r.url);
        if (urls.some(u => u.startsWith(self.location.origin) && !u.startsWith(self.registration.scope))) {
          await Promise.all(urls.filter(u => u.startsWith(self.registration.scope)).map(u => vieja.delete(u)));
        } else await caches.delete(nombre);
      }
    }
    await self.clients.claim();
  })());
});

// Páginas abiertas desde la copia: todas sus piezas salen también de ella, aunque la red vuelva a medias
const desdeCopia = new Set();

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.href.startsWith(self.registration.scope)) event.respondWith(propio(event));
  // Librerías con la versión en la ruta: no cambian nunca. Firebase (datos y sesión) no pasa por aquí
  else if (url.hostname === 'unpkg.com' || (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/'))) event.respondWith(libreria(url.href));
});

async function propio(event) {
  const req = event.request, k = clave(req.url), navega = req.mode === 'navigate';
  const cache = await caches.open(SHELL.has(k) ? CACHE_SHELL : CACHE_DATOS);
  const copia = await cache.match(k);
  if (copia && !navega && desdeCopia.has(event.clientId)) return copia;

  const ctrl = new AbortController();
  const tope = copia ? setTimeout(() => ctrl.abort(), 3500) : 0;
  try {
    let net = await fetch(req, { cache: 'no-cache', signal: ctrl.signal });
    clearTimeout(tope);
    if (!navega && net.status === 200) net = sinMemoria(net);
    // La copia del shell no se pisa: mezclaría publicaciones
    if (net.status === 200 && !(copia && SHELL.has(k))) event.waitUntil(cache.put(k, net.clone()).catch(() => {}));
    return net;
  } catch (e) {
    clearTimeout(tope);
    if (copia) {
      if (navega) desdeCopia.add(event.resultingClientId);
      return copia;
    }
    if (navega && SHELL.has(k + '/index.html')) return Response.redirect(k + '/');
    return new Response('Sin conexión y recurso no guardado en caché.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

async function libreria(url) {
  const cache = await caches.open(CACHE_DATOS);
  const copia = await cache.match(url);
  if (copia) return copia;
  try {
    const net = await fetch(url);
    if (net.ok) await cache.put(url, net.clone());
    return net;
  } catch (e) {
    return new Response('', { status: 503, statusText: 'Offline' });
  }
}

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
        try { c.postMessage({ type: 'VA_NOTIF_NAV', url: targetUrl }); } catch (e) {}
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
