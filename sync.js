// Sincronización común de VidaAdulta [K 30-12]: la misma función para todas las apps, con parámetros.
// Reglas:
//  1. Nada se borra por ausencia: si un registro falta aquí y nadie lo ha borrado a propósito, se recupera de la nube.
//  2. Se mezcla por registro y por campo contra la última copia sincronizada (base): dos móviles tocan cosas distintas y no se pisan.
//  3. Una lectura fallida no es «no hay datos»: se para, se avisa y se reintenta; no se escribe nada.
//  4. Un registro se escribe entero: lo que se quita aquí, se quita en la nube.
//  5. Si la memoria del navegador está llena, no se da por recibido lo que no se ha podido guardar.
(function () {
  'use strict';
  const PREF = /\/VidaAdultaTest(\/|$)/i.test(location.pathname) ? 'test-' : '';
  const esObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const clon = x => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

  // Igualdad por contenido: da igual el orden de las claves, y una clave ausente vale lo mismo que undefined.
  function igual(a, b) {
    if (a === b) return true;
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => igual(x, b[i]));
    if (!esObj(a) || !esObj(b)) return false;
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!igual(a[k], b[k])) return false;
    return true;
  }
  const sinTs = x => { if (!esObj(x)) return x; const { ts, ...resto } = x; return resto; };
  const mismo = (a, b) => igual(sinTs(a), sinTs(b));
  const tsDe = x => (esObj(x) && Number(x.ts)) || 0;

  function mezclarCampos(b, l, r, ganaLocal) {
    const out = {};
    for (const k of new Set([...Object.keys(r), ...Object.keys(l)])) {
      const vb = esObj(b) ? b[k] : undefined, vl = l[k], vr = r[k];
      let v;
      if (igual(vl, vr) || igual(vr, vb)) v = vl;
      else if (igual(vl, vb)) v = vr;
      else if (esObj(vl) && esObj(vr)) v = mezclarCampos(vb, vl, vr, ganaLocal);
      else v = ganaLocal ? vl : vr;
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  // Mezcla un registro cambiado en los dos sitios. El ts resultante supera a ambos para que lo acepten también las versiones antiguas.
  function mezclarRegistro(b, l, r) {
    if (mismo(l, r)) return tsDe(l) >= tsDe(r) ? l : r;
    const ganaLocal = tsDe(l) >= tsDe(r);
    if (!esObj(l) || !esObj(r)) return ganaLocal ? l : r;
    if (b === undefined && (tsDe(l) || tsDe(r))) return ganaLocal ? l : r;   // sin base común: gana el más reciente entero
    const m = mezclarCampos(sinTs(b), sinTs(l), sinTs(r), ganaLocal);
    if (mismo(m, r)) return r;
    if (mismo(m, l) && tsDe(l) > tsDe(r)) return l;
    if (tsDe(l) || tsDe(r)) m.ts = Math.max(tsDe(l), tsDe(r)) + 1;
    return m;
  }

  // base / local / remoto: { id: registro }. borrados: ids que la persona ha borrado aquí a propósito.
  // marcas: true si la colección borra con marca (borrado: true); entonces, que un registro falte en la nube no es un borrado: se vuelve a subir.
  function fusion3({ base, local, remoto, borrados, marcas }) {
    const B = base || {}, L = local || {}, R = remoto || {}, borr = new Set(borrados || []);
    const out = { final: {}, subir: {}, borrar: [], cambiaLocal: false, recuperados: [] };
    for (const id of new Set([...Object.keys(R), ...Object.keys(L)])) {
      const l = L[id], r = R[id], b = r !== undefined && tsDe(r) < tsDe(B[id]) ? undefined : B[id];   // nube con ts anterior a la base: la ha pisado una copia vieja, no es un cambio
      let f;
      if (l === undefined) {
        if (borr.has(id)) { out.borrar.push(id); continue; }
        f = r; if (B[id] !== undefined) out.recuperados.push(id);
      } else if (r === undefined) {
        if (!marcas && b !== undefined && mismo(l, b)) { out.cambiaLocal = true; continue; }   // borrado en otro dispositivo y sin tocar aquí
        f = l;
      } else if (b !== undefined && mismo(l, b)) f = mismo(l, r) && tsDe(l) >= tsDe(r) ? l : r;
      else f = mezclarRegistro(b, l, r);
      out.final[id] = f;
      if (r === undefined || !mismo(f, r) || tsDe(f) > tsDe(r)) out.subir[id] = f;
      if (l === undefined || !igual(f, l)) out.cambiaLocal = true;
    }
    return out;
  }

  // ---------- Lectura y escritura en Firestore ----------
  async function leerDoc(fs, ref) {
    const s = await fs.getDoc(ref);
    if (s.metadata && s.metadata.fromCache) throw Object.assign(new Error('sin respuesta de la nube'), { code: 'unavailable' });   // lo guardado aquí no dice qué hay en la nube
    return { existe: s.exists(), datos: s.exists() ? s.data() : null };
  }
  function limpio(x) {   // Firestore rechaza undefined
    if (Array.isArray(x)) return x.filter(v => v !== undefined).map(limpio);
    if (!x || typeof x !== 'object' || Object.getPrototypeOf(x) !== Object.prototype) return x;
    const o = {}; for (const k of Object.keys(x)) if (x[k] !== undefined) o[k] = limpio(x[k]); return o;
  }
  // Cada registro sustituye entero al de la nube; los demás registros del documento no se tocan.
  function ponerRegistros(fs, lote, ref, campo, regs) {
    const ids = Object.keys(regs); if (!ids.length) return Promise.resolve();
    const datos = { [campo]: limpio(regs) }, op = { mergeFields: ids.map(id => new fs.FieldPath(campo, id)) };
    return lote ? lote.set(ref, datos, op) : fs.setDoc(ref, datos, op);
  }
  function quitarRegistros(fs, lote, ref, campo, ids) {
    if (!ids.length) return Promise.resolve();
    const m = {}; ids.forEach(id => { m[id] = fs.deleteField(); });
    return lote ? lote.set(ref, { [campo]: m }, { merge: true }) : fs.setDoc(ref, { [campo]: m }, { merge: true });
  }
  // Para documentos que guardan listas enteras: lee, cambia y escribe sin que nadie se cuele en medio.
  function actualizarDoc(fs, db, ref, fn) {
    return fs.runTransaction(db, async tx => {
      const s = await tx.get(ref);
      const nuevo = fn(s.exists() ? s.data() : null);
      if (nuevo) tx.set(ref, limpio(nuevo));
      return nuevo;
    });
  }
  // Aplica los cambios de fusion3 sobre los registros recién leídos; si alguien los ha tocado desde la lectura, los mezcla.
  function aplicarCambios(frescos, cambios, leidos) {
    const out = Object.assign({}, frescos);
    Object.entries(cambios.subir || {}).forEach(([id, x]) => {
      const f = frescos[id], v = (leidos || {})[id];
      out[id] = f === undefined || igual(f, v) ? x : mezclarRegistro(v, x, f);
    });
    (cambios.borrar || []).forEach(id => { delete out[id]; });
    return out;
  }

  // ---------- Memoria del navegador (5 MB para todo kiuks.github.io, producción y Test juntos) ----------
  const COPIAS_AUTO = ['va-ahorros-copia-antes-de-sincronizar#', 'va-inv-copia-auto#'];
  const claves = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter(Boolean);
  // Libera solo lo que se puede regenerar o sobra: caché de precios y copias automáticas de más. Nunca datos.
  function liberar(aFondo) {
    let n = 0; const quita = k => { localStorage.removeItem(k); n++; };
    try {
      const mia = PREF + 'va-inv-precios', enInv = /\/Inversiones(\/|$)/i.test(location.pathname);
      claves().forEach(k => {
        if (/^(test-)?va-inv-precios$/.test(k) && (aFondo || !enInv || k !== mia)) quita(k);
        else if (aFondo && /^(test-)?va-ahorros-copia-antes-de-sincronizar@/.test(k)) quita(k);
      });
      COPIAS_AUTO.forEach(c => ['', 'test-'].forEach(p => {
        claves().filter(k => k.startsWith(p + c)).sort().reverse().slice(aFondo ? 1 : 2).forEach(quita);
      }));
    } catch (e) {}
    return n;
  }
  // Qué claves no caben ahora mismo: que se guarde otra más pequeña no significa que esta ya esté a salvo.
  const sinGuardar = new Set(), lleno = () => sinGuardar.size > 0;
  function guardarSeguro(clave, valor) {
    const s = typeof valor === 'string' ? valor : JSON.stringify(valor);
    const bien = liberado => { if (sinGuardar.delete(clave) && !lleno()) avisar('memoria', { lleno: false }); return { ok: true, liberado }; };
    try { localStorage.setItem(clave, s); return bien(false); } catch (e) {}
    liberar(true);
    try { localStorage.setItem(clave, s); return bien(true); }
    catch (e) { const antes = lleno(); sinGuardar.add(clave); if (!antes) avisar('memoria', { lleno: true }); return { ok: false, liberado: false, error: e }; }
  }
  const guardar = (clave, valor) => guardarSeguro(clave, valor).ok;
  function avisar(tipo, detalle) { try { window.dispatchEvent(new CustomEvent('va-sync', { detail: Object.assign({ tipo }, detalle) })); } catch (e) {} }

  // ---------- Base: última copia sincronizada (IndexedDB, no gasta los 5 MB). Si se pierde, se mezcla sin borrar nada. ----------
  let dbProm = null;
  function abrirDb() {
    return dbProm ||= new Promise((ok, mal) => {
      const q = indexedDB.open('va-sync-v1', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('base');
      q.onsuccess = () => ok(q.result); q.onerror = () => mal(q.error); q.onblocked = () => mal(new Error('idb'));
    }).catch(e => { dbProm = null; throw e; });
  }
  async function tienda(modo, fn) {
    const db = await abrirDb();
    return new Promise((ok, mal) => { const t = db.transaction('base', modo), q = fn(t.objectStore('base')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => mal(t.error); });
  }
  const base = {
    async leer(clave) { try { return (await tienda('readonly', s => s.get(PREF + clave))) || null; } catch (e) { return null; } },
    async guardar(clave, x) { try { await tienda('readwrite', s => s.put(clon(x), PREF + clave)); return true; } catch (e) { return false; } },
    async borrar(clave) { try { await tienda('readwrite', s => s.delete(PREF + clave)); } catch (e) {} }
  };

  // ---------- Motor ----------
  // cfg: { nombre, uid, leerLocal() → {colección:{id:reg}}, borrados() → {colección:[ids]}, olvidarBorrados({colección:[ids]}),
  //        aplicar({colección:{id:reg}}, {recuperados}) → false si no se ha podido guardar aquí,
  //        leerNube() → {colección:{id:reg}} (lanza si falla), marcas: true | [colecciones que borran con borrado:true], escribir({colección:{subir,borrar}}, leído), alEstado(fase, error), espera }
  // Fases: 'ok' · 'subiendo' · 'pendiente' (hay cambios sin subir) · 'sin-red' · 'error'
  const REINTENTOS = [4000, 15000, 60000, 300000];
  function motor(cfg) {
    const clave = cfg.nombre + ':' + cfg.uid, espera = cfg.espera ?? 800;
    let vivo = true, enCurso = null, otra = false, t = null, fallos = 0, ultima = 0, fase = '', vista = null;   // vista: base de esta pestaña (otra pestaña abierta puede haber avanzado la guardada)
    const sinRed = () => typeof navigator !== 'undefined' && navigator.onLine === false;
    const poner = (f, e) => { fase = f; try { cfg.alEstado && cfg.alEstado(f, e); } catch (x) { console.warn('VASync', x); } };
    async function ciclo() {
      const remoto = await cfg.leerNube(), b = vista || (await base.leer(clave)) || {};
      if (!vivo) return;
      const local = clon(cfg.leerLocal()), borr = clon((cfg.borrados && cfg.borrados()) || {});   // desde aquí hasta aplicar(), sin esperas
      const final = {}, cambios = {}, recuperados = {}, hechos = {}; let baja = false, sube = false;
      for (const col of new Set([...Object.keys(remoto), ...Object.keys(local)])) {
        const f = fusion3({ base: b[col], local: local[col], remoto: remoto[col], borrados: borr[col], marcas: cfg.marcas === true || (cfg.marcas || []).includes(col) });
        final[col] = f.final; baja = baja || f.cambiaLocal;
        if (f.recuperados.length) recuperados[col] = f.recuperados;
        if ((borr[col] || []).length) hechos[col] = borr[col].slice();
        if (Object.keys(f.subir).length || f.borrar.length) { cambios[col] = { subir: f.subir, borrar: f.borrar }; sube = true; }
      }
      const guardado = !baja || cfg.aplicar(clon(final), { recuperados }) !== false;
      if (sube) await cfg.escribir(cambios, remoto);
      if (!guardado || lleno()) throw Object.assign(new Error('memoria-llena'), { code: 'memoria-llena' });   // la base no avanza: nada se da por recibido
      vista = clon(final); await base.guardar(clave, final);
      if (Object.keys(hechos).length && cfg.olvidarBorrados) cfg.olvidarBorrados(hechos);
    }
    function programar(ms) { clearTimeout(t); if (vivo) t = setTimeout(() => { ya(); }, ms); }
    function ya() {
      if (!vivo) return Promise.resolve(false);
      if (enCurso) { otra = true; return enCurso; }
      clearTimeout(t);
      if (sinRed()) { poner('sin-red'); return Promise.resolve(false); }
      enCurso = (async () => {
        let bien = true;
        do {
          otra = false; poner('subiendo');
          try { await ciclo(); fallos = 0; ultima = Date.now(); if (!otra) poner('ok'); }
          catch (e) {
            bien = false; otra = false;
            if (sinRed()) { poner('sin-red'); break; }
            console.warn('VASync ' + cfg.nombre, e); poner('error', e);
            if (!/permission/i.test((e && (e.code || e.message)) || '')) programar(REINTENTOS[Math.min(fallos++, REINTENTOS.length - 1)]);
          }
        } while (otra && vivo);
        return bien;
      })().finally(() => { enCurso = null; });
      return enCurso;
    }
    const alVolver = () => { if (document.visibilityState === 'visible' && Date.now() - ultima > 15000) ya(); };
    const alConectar = () => { fallos = 0; ya(); }, alCaer = () => poner('sin-red');
    window.addEventListener('online', alConectar); window.addEventListener('offline', alCaer); document.addEventListener('visibilitychange', alVolver);
    return {
      ya, fase: () => fase,
      marcar() { if (!vivo) return; if (enCurso) { otra = true; return; } if (!sinRed()) poner('pendiente'); programar(espera); },
      parar() { vivo = false; clearTimeout(t); window.removeEventListener('online', alConectar); window.removeEventListener('offline', alCaer); document.removeEventListener('visibilitychange', alVolver); }
    };
  }

  window.VASync = { igual, mismo, clon, fusion3, mezclarRegistro, aplicarCambios, leerDoc, ponerRegistros, quitarRegistros, actualizarDoc, guardar, guardarSeguro, liberar, memoriaLlena: lleno, base, motor };
})();
