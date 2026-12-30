// VidaAdulta · Común (F1 modelo v4 [K 08-12]): maestro COM_INTERLOCUTOR + COM_AJUSTES + cola de órdenes Test.
// Se carga en todas las apps ANTES de su script. Sin dependencias; nube Firestore opcional (mismo SDK y config que las apps).
//  - Interlocutor = BP tipo SAP: roles plataforma / acreedor / deudor. Privado por defecto (usuarios/{uid}/maestros/interlocutores);
//    compartido → compartidos/pareja/maestros/interlocutores (mismo id). Kike e Inés = fijos de sistema (no se guardan).
//  - COM_AJUSTES: módulos visibles (verAvanzado = «Mostrar Inversión y Deudas»), en usuarios/{uid}/meta/comun.
//  - Cola Test: Comunes pide una orden (copiar/demo/vaciar/restaurar) y cada app la ejecuta con su propia lógica al abrirse.
(function () {
  'use strict';
  const esTest = /VidaAdultaTest|AhorrosTest|InversionesTest/i.test(location.pathname);
  const P = esTest ? 'test-' : '';
  const KEY = P + 'va-comun-v1';
  const COLA_KEY = P + 'va-cola';
  const COLA_DATOS_KEY = P + 'va-cola-datos';
  const PRIV_KEY = P + 'va-ocultar-cifras';
  function cifrasOcultas() {
    try { return localStorage.getItem(PRIV_KEY) === '1'; } catch (e) { return false; }
  }
  function aplicarClasePriv() {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.classList.toggle('va-priv', cifrasOcultas());
    }
  }
  function setCifrasOcultas(on) {
    const v = !!on;
    try {
      if (v) localStorage.setItem(PRIV_KEY, '1');
      else localStorage.removeItem(PRIV_KEY);
    } catch (e) {}
    aplicarClasePriv();
    try { window.dispatchEvent(new CustomEvent('va-priv-cambio', { detail: { oculto: v } })); } catch (e) {}
    return v;
  }
  function toggleCifrasOcultas() { return setCifrasOcultas(!cifrasOcultas()); }
  function maskTextoCifras(txt) {
    const s = String(txt == null ? '' : txt);
    if (!cifrasOcultas() || !s) return s;
    return s
      .replace(/([+\-−]?\s*)\d{1,3}(?:[.\s\u00a0\u202f]\d{3})*(?:,\d+)?\s*(?:€|EUR\b|\$|USD\b|GBP\b|£)/gi, '$1•••• €')
      .replace(/([+\-−]?\s*)\d+(?:[.,]\d+)?\s*(?:€|EUR\b|\$|USD\b|GBP\b|£)/gi, '$1•••• €')
      .replace(/(?:€|EUR|USD|\$|£)\s*([+\-−]?\s*)\d[\d.,\s\u00a0\u202f]*/gi, '•••• €')
      .replace(/(saldo\s+(?:de|en|del\s+pocket)\s+(?:eur|usd)?\s*:?\s*)\d[\d.,\s\u00a0\u202f]*/gi, '$1•••• ');
  }
  aplicarClasePriv();
  const ROOT = esTest ? 'test_usuarios' : 'usuarios';
  const COMP = esTest ? 'test_compartidos' : 'compartidos';
  const FB_SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const FIREBASE_CONFIG = {
    apiKey: 'AIzaSyCMnl4CMBpSMVJzC1vBw4kGOPFwDq3y6_M',
    authDomain: 'vidaadulta-388d8.firebaseapp.com',
    projectId: 'vidaadulta-388d8',
    storageBucket: 'vidaadulta-388d8.firebasestorage.app',
    messagingSenderId: '138424289640',
    appId: '1:138424289640:web:8ece34477a2c0566602edd'
  };
  const ROLES = ['plataforma', 'acreedor', 'deudor', 'cuenta'];
  const SISTEMA = [
    { id: 'int-kike', nombre: 'Kike', roles: ['acreedor', 'deudor'], compartido: true, sistema: true, ts: 1 },
    { id: 'int-ines', nombre: 'Inés', roles: ['acreedor', 'deudor'], compartido: true, sistema: true, ts: 1 }
  ];

  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const nid = () => 'int-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  // [K 23-12] Protección contra QuotaExceededError en localStorage (5 MiB compartidos por todo kiuks.github.io):
  // libera cachés regenerables (precios de Inversiones ahora en IndexedDB y exceso de copias locales auto) sin tocar nunca datos de usuario.
  function liberarEspacioLocal(agresivo) {
    let liberados = 0;
    try {
      const enInv = /\/Inversiones(\/|$)/i.test(location.pathname);
      ['va-inv-precios', 'test-va-inv-precios'].forEach(k => {
        if (!agresivo && enInv && k === P + 'va-inv-precios') return;
        if (localStorage.getItem(k) !== null) { localStorage.removeItem(k); liberados++; }
      });
      const maxAuto = agresivo ? 1 : 2;
      const prefAuto = [
        'va-ahorros-copia-antes-de-sincronizar#',
        'test-va-ahorros-copia-antes-de-sincronizar#',
        'va-inv-copia-auto#',
        'test-va-inv-copia-auto#'
      ];
      prefAuto.forEach(pref => {
        const ks = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(pref)) ks.push(k);
        }
        ks.sort().slice(0, Math.max(0, ks.length - maxAuto)).forEach(k => { localStorage.removeItem(k); liberados++; });
      });
      if (agresivo) {
        const ksAt = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && (k.startsWith('va-ahorros-copia-antes-de-sincronizar@') || k.startsWith('test-va-ahorros-copia-antes-de-sincronizar@'))) ksAt.push(k);
        }
        ksAt.forEach(k => { localStorage.removeItem(k); liberados++; });
      }
    } catch (e) {}
    return liberados;
  }
  function guardarSeguro(clave, valor) {
    try {
      localStorage.setItem(clave, valor);
      return { ok: true, liberado: false };
    } catch (e) {
      liberarEspacioLocal(true);
      try {
        localStorage.setItem(clave, valor);
        return { ok: true, liberado: true };
      } catch (e2) {
        return { ok: false, liberado: false, error: e2 };
      }
    }
  }
  function cargar() {
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 1) { s.items ||= {}; s.ajustes ||= {}; s.pend ||= {}; s.deudas ||= {}; s.imp ||= {}; s.imp.perdidas ||= {}; s.imp.ejercicios ||= {}; s.bandeja ||= {}; s.notifComp ||= {}; s.avisos ||= {}; return s; } } catch (e) {}
    return { v: 1, items: {}, ajustes: {}, pend: {}, deudas: {}, imp: { perdidas: {}, ejercicios: {} }, bandeja: {}, notifComp: {}, avisos: {} };
  }
  let st = cargar();
  function guardar() { guardarSeguro(KEY, JSON.stringify(st)); }

  const oyentes = [];
  function emitir() { oyentes.forEach(f => { try { f(); } catch (e) { console.warn('VAComun', e); } }); }

  // ---------- Interlocutores ----------
  function todos(incluirBorrados) {
    const out = SISTEMA.map(x => Object.assign({}, x));
    Object.values(st.items).forEach(x => { if (x && x.id && (incluirBorrados || !x.borrado)) out.push(x); });
    return out;
  }
  function lista(rol) {
    return todos(false).filter(x => !rol || (x.roles || []).includes(rol))
      .sort((a, b) => (b.sistema ? 1 : 0) - (a.sistema ? 1 : 0) || String(a.nombre).localeCompare(String(b.nombre), 'es'));
  }
  function get(id) { return SISTEMA.find(x => x.id === id) || st.items[id] || null; }
  function buscarPorNombre(nombre) {
    const n = norm(nombre); if (!n) return null;
    return todos(false).find(x => norm(x.nombre) === n || (x.alias || []).some(a => norm(a) === n)) || null;
  }
  function limpiar(o) {
    const r = { id: o.id, nombre: String(o.nombre || '').trim().slice(0, 80), roles: (o.roles || []).filter(x => ROLES.includes(x)),
      compartido: !!o.compartido, ts: Number(o.ts) || Date.now() };
    if ((r.roles || []).includes('plataforma')) {
      r.fiscalidad = o.fiscalidad === 'negro' ? 'negro' : 'blanco';
      r.divisa = o.divisa || 'EUR';
      if (o.w8ben && typeof o.w8ben === 'object' && o.w8ben.activo) {
        const w8 = { activo: true };
        if (/^\d{4}-\d{2}-\d{2}$/.test(String(o.w8ben.desde || ''))) w8.desde = String(o.w8ben.desde);
        if (/^\d{4}-\d{2}-\d{2}$/.test(String(o.w8ben.hasta || ''))) w8.hasta = String(o.w8ben.hasta);
        r.w8ben = w8;
      }
    }
    if ((r.roles || []).includes('cuenta') && o.exentoIrpf) r.exentoIrpf = true;
    if (Array.isArray(o.alias) && o.alias.length) r.alias = o.alias.map(a => String(a).slice(0, 80)).slice(0, 20);
    if (o.creadoPor) r.creadoPor = o.creadoPor;
    if (o.demo) r.demo = true;
    if (o.borrado) r.borrado = true;
    return r;
  }
  function upsert(o, opciones) {
    if (!o) return null;
    if (SISTEMA.some(x => x.id === o.id)) return get(o.id);
    const prev = o.id ? st.items[o.id] : null;
    const obj = limpiar(Object.assign({}, prev || {}, o, { id: o.id || nid(), ts: (opciones && opciones.conservarTs && o.ts) ? o.ts : Date.now() }));
    if (!obj.creadoPor && nube.user) obj.creadoPor = nube.user.email || nube.user.uid;
    st.items[obj.id] = obj; st.pend[obj.id] = prev && prev.compartido !== obj.compartido ? 'mover' : 1;
    guardar(); programar(); emitir();
    if (obj.compartido && !obj.demo && !(opciones && opciones.silencioso)) {
      const quien = rolActual() === 'ines' ? 'Inés' : 'Kike';
      const acc = obj.borrado ? 'ha eliminado' : prev ? 'ha editado' : 'ha añadido';
      avisarPareja('comunes', 'Interlocutor compartido', `${quien} ${acc} «${obj.nombre}»`);
    }
    return obj;
  }
  function borrar(id) {
    const o = st.items[id]; if (!o) return false;
    if (enUso(id).length) return false;
    upsert(Object.assign({}, o, { borrado: true }));
    return true;
  }
  // Dónde se usa (solo lo que hay en ESTE navegador): ops/caja de Inversiones y textos de Ahorros.
  function enUso(id) {
    const usos = []; const o = get(id); if (!o) return usos;
    try {
      const inv = JSON.parse(localStorage.getItem(P + 'va-inv-v1') || 'null');
      if (inv) {
        const n = (inv.ops || []).filter(x => x && !x.borrado && x.cuentaId === id).length + (inv.caja || []).filter(x => x && !x.borrado && x.cuentaId === id).length;
        if (n) usos.push(`${n} en Inversiones`);
      }
      const ah = JSON.parse(localStorage.getItem(P + 'va-ahorros-v1') || 'null');
      if (ah && Array.isArray(ah.movs)) {
        const nombres = [o.nombre].concat(o.alias || []).map(norm);
        const n = ah.movs.filter(m => m && (m.interlocutorId === id || m.bolsaId === id || m.bolsaDestinoId === id || m.bolsaRecibeId === id || (m.entidad && nombres.includes(norm(m.entidad))))).length;
        if (n) usos.push(`${n} en Ahorros`);
      }
    } catch (e) {}
    return usos;
  }
  // Fusionar duplicados: el origen desaparece y su nombre queda como alias del destino (lo usará la migración de F2).
  function fusionar(origenId, destinoId) {
    const a = st.items[origenId], b = get(destinoId);
    if (!a || !b || a.id === b.id || b.sistema) return false;
    const alias = new Set([...(b.alias || []), a.nombre, ...(a.alias || [])].filter(x => norm(x) && norm(x) !== norm(b.nombre)));
    const roles = new Set([...(b.roles || []), ...(a.roles || [])]);
    upsert(Object.assign({}, b, { alias: [...alias], roles: [...roles] }));
    st.items[origenId] = Object.assign({}, a, { borrado: true, fusionadoEn: b.id, ts: Date.now() }); st.pend[origenId] = 1;
    guardar(); programar(); emitir();
    return true;
  }
  // Inversiones: INV_CUENTA pasa a ser el rol plataforma (mismo id → INV_OP.cuentaId sigue valiendo).
  function plataformas() {
    return todos(true).filter(x => (x.roles || []).includes('plataforma'))
      .map(x => ({ id: x.id, nombre: x.nombre, fiscalidad: x.fiscalidad || 'blanco', divisa: x.divisa || 'EUR', ts: x.ts, ...(x.w8ben && x.w8ben.activo ? { w8ben: x.w8ben } : {}), ...(x.alias ? { alias: x.alias } : {}), ...(x.borrado ? { borrado: true } : {}), ...(x.demo ? { demo: true } : {}) }));
  }
  function w8benVigente(platId, fechaIso) {
    const o = platId ? get(platId) : null;
    if (!o || o.borrado || !o.w8ben || !o.w8ben.activo) return false;
    const f = (fechaIso && /^\d{4}-\d{2}-\d{2}$/.test(fechaIso)) ? fechaIso : hoyIso();
    if (o.w8ben.desde && f < o.w8ben.desde) return false;
    if (o.w8ben.hasta && f > o.w8ben.hasta) return false;
    return true;
  }
  function w8benEstado(platId, fechaIso) {
    const o = platId ? get(platId) : null;
    if (!o || o.borrado || !o.w8ben || !o.w8ben.activo) return { activo: false, vigente: false, estado: 'sin', desde: '', hasta: '' };
    const f = (fechaIso && /^\d{4}-\d{2}-\d{2}$/.test(fechaIso)) ? fechaIso : hoyIso();
    const desde = o.w8ben.desde || '', hasta = o.w8ben.hasta || '';
    if (hasta && f > hasta) return { activo: true, vigente: false, estado: 'caducado', desde, hasta };
    if (desde && f < desde) return { activo: true, vigente: false, estado: 'pendiente', desde, hasta };
    let pronto = false;
    if (hasta) {
      const dF = new Date(f + 'T12:00:00').getTime(), dH = new Date(hasta + 'T12:00:00').getTime();
      pronto = (dH - dF) / 864e5 <= 60;
    }
    return { activo: true, vigente: true, estado: pronto ? 'pronto' : 'vigente', desde, hasta };
  }
  function importarPlataformas(cuentas, forzar) {
    let n = 0;
    (cuentas || []).forEach(c => {
      if (!c || !c.id) return;
      const l = st.items[c.id], cts = Number(c.ts) || 0;
      // forzar (Copiar de producción / Recuperar copia): revive la plataforma que «Vaciar» dejó borrada con ts más nuevo
      const revive = !!(forzar && l && l.borrado && !c.borrado);
      if (l && (Number(l.ts) || 0) >= cts && !revive) return;
      const otrosRoles = (l && l.roles || []).filter(r => r !== 'plataforma');
      const borradoReal = !!c.borrado && !otrosRoles.length;
      const roles = c.borrado ? new Set(otrosRoles) : new Set([...(l && l.roles || []), 'plataforma']);
      st.items[c.id] = limpiar(Object.assign({}, l || {}, { id: c.id, nombre: c.nombre, fiscalidad: c.fiscalidad, divisa: c.divisa, roles: [...roles],
        compartido: l ? l.compartido : false, borrado: borradoReal, demo: !!(c.demo || /^demo-/.test(c.id)), ts: revive ? Math.max(Date.now(), (Number(l.ts) || 0) + 1) : (cts || Date.now()) }));
      st.pend[c.id] = 1; n++;
    });
    if (n) { guardar(); programar(); emitir(); }
    return n;
  }
  // Textos libres «Dónde / Con quién» de Ahorros → interlocutores privados (rol según tipo). Devuelve cuántos crea.
  function migrarTextosAhorros() {
    let movs = [];
    try { const ah = JSON.parse(localStorage.getItem(P + 'va-ahorros-v1') || 'null'); if (ah && Array.isArray(ah.movs)) movs = ah.movs; } catch (e) {}
    const rolDe = t => (t === 'inversion' || t === 'rescate') ? 'plataforma' : (t === 'deuda' || t === 'amortizacion') ? 'acreedor' : '';
    const creados = []; const tocados = new Set();
    movs.forEach(m => {
      if (!m || !m.entidad || !String(m.entidad).trim()) return;
      const rol = rolDe(m.tipo); if (!rol) return;
      let o = buscarPorNombre(m.entidad);
      if (o && o.sistema) return;
      if (!o) { o = upsert({ nombre: String(m.entidad).trim(), roles: [rol], compartido: false }); creados.push(o.nombre); return; }
      if (!(o.roles || []).includes(rol) && !tocados.has(o.id)) { tocados.add(o.id); upsert(Object.assign({}, o, { roles: [...(o.roles || []), rol] })); }
    });
    return creados;
  }

  // ---------- [K 08-12, F4] DEU_DEUDA (cabecera; el saldo sale siempre de AHO_MOV.deudaId) ----------
  // Privada: usuarios/{uid}/maestros/deudas · compartida (préstamo formal Kike↔Inés): compartidos/pareja/maestros/deudas.
  // Compartida: sentidos = {kike, ines}; cada uno ve el suyo y el interlocutor es el otro.
  const invSentido = x => x === 'debo' ? 'me_deben' : 'debo';
  const nidD = () => 'deu-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  function deudas(incluirBorradas) { return Object.values(st.deudas || {}).filter(d => d && d.id && (incluirBorradas || !d.borrado)); }
  function getDeuda(id) { return (st.deudas || {})[id] || null; }
  function miRol() { return st.rol || ''; }
  function setMiRol(r) { if ((r === 'kike' || r === 'ines') && st.rol !== r) { st.rol = r; guardar(); } }
  function sentidoDe(d) { if (!d) return ''; if (d.compartido && d.sentidos) return d.sentidos[miRol()] || d.sentido || 'debo'; return d.sentido || 'debo'; }
  function interlocutorDe(d) { if (!d) return null; if (d.compartido && !d.interlocutorId) return get(miRol() === 'ines' ? 'int-kike' : 'int-ines'); return get(d.interlocutorId); }
  function upsertDeuda(o, opciones) {
    if (!o) return null;
    const prev = o.id ? st.deudas[o.id] : null;
    const d = Object.assign({}, prev || {}, o, { id: o.id || nidD(), ts: Date.now() });
    if (!d.borrado) delete d.borrado;
    d.sentido = d.sentido === 'me_deben' ? 'me_deben' : 'debo';
    // Préstamo entre Kike e Inés (sin interlocutorId): cada uno ve el sentido contrario. Deuda compartida con un tercero (hipoteca): mismo sentido para los dos.
    if (d.compartido && !d.sentidos) { const yo = miRol() || 'kike'; d.sentidos = { [yo]: d.sentido, [yo === 'kike' ? 'ines' : 'kike']: d.interlocutorId ? d.sentido : invSentido(d.sentido) }; }
    if (!d.estado) d.estado = 'abierta';
    if (!d.creadoPor && nube.user) d.creadoPor = nube.user.email || nube.user.uid;
    st.deudas[d.id] = d; st.pend['deu:' + d.id] = 1;
    guardar(); programar(); emitir();
    if (d.compartido && !d.demo && !(opciones && opciones.silencioso)) {
      const quien = rolActual() === 'ines' ? 'Inés' : 'Kike';
      const acc = d.borrado ? 'ha eliminado' : prev ? 'ha editado' : 'ha añadido';
      const nomInt = (interlocutorDe(d) && interlocutorDe(d).nombre) || '';
      avisarPareja('deudas', 'Deuda compartida', `${quien} ${acc} deuda${nomInt ? ' (' + nomInt + ')' : ''}${d.nota ? ': ' + d.nota : ''}`);
    }
    return d;
  }
  // Cabecera abierta para ese interlocutor (o la pareja); si no hay, la crea mínima.
  function deudaAbierta(interlocutorId, sentido, crear, compartido) {
    const esPareja = interlocutorId === 'int-kike' || interlocutorId === 'int-ines';
    const ok = x => x.estado !== 'cerrada' && (!sentido || sentidoDe(x) === sentido) &&
      (esPareja ? (x.compartido && !x.interlocutorId) : (x.interlocutorId === interlocutorId && !!x.compartido === !!compartido));
    const d = deudas().find(ok);
    if (d || !crear) return d || null;
    return upsertDeuda(esPareja ? { compartido: true, sentido: sentido || 'debo' } : { interlocutorId, sentido: sentido || 'debo', compartido: !!compartido });
  }

  // ---------- [K 08-12, F5] Impuestos: IMP_PERDIDA (pendiente de compensar según la Renta) + IMP_EJERCICIO (lo declarado por año) ----------
  // Privado: usuarios/{uid}/imp/perdidas {items} · usuarios/{uid}/imp/ejercicios {items}. Sin fiscalidad: lo declarado es blanco.
  const IMP_COL = { perdidas: 'perd', ejercicios: 'ejer' };
  function impLista(col, incluirBorrados) { return Object.values((st.imp || {})[col] || {}).filter(x => x && x.id && (incluirBorrados || !x.borrado)); }
  function impUpsert(col, o, opciones) {
    if (!o) return null;
    st.imp ||= {}; st.imp[col] ||= {};
    const prev = o.id ? st.imp[col][o.id] : null;
    const x = Object.assign({}, prev || {}, o, { id: o.id || (IMP_COL[col] + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)), ts: (opciones && opciones.conservarTs && o.ts) ? o.ts : Date.now() });
    if (!x.borrado) delete x.borrado;
    st.imp[col][x.id] = x; st.pend[IMP_COL[col] + ':' + x.id] = 1;
    guardar(); programar(); emitir();
    return x;
  }

  // ---------- COM_AJUSTES ----------
  function verAvanzado() {
    if (typeof st.ajustes.verAvanzado === 'boolean') return st.ajustes.verAvanzado;
    try { const ah = JSON.parse(localStorage.getItem(P + 'va-ahorros-v1') || 'null'); if (ah && typeof ah.verAvanzado === 'boolean') return ah.verAvanzado; } catch (e) {}
    return null;
  }
  // [K 08-12, F9; 13-12 Bolsas Q5; 24-12 Recuerdos] Un interruptor por módulo (solo ocultan menú y pantallas: las tablas existen siempre).
  // Por defecto Ahorros y Tareas; Bolsas y Recuerdos apagados por defecto (Inés no ve cambios hasta activarlo).
  const MODULOS = ['ahorros', 'tareas', 'inversiones', 'deudas', 'impuestos', 'bolsas', 'recuerdos'];
  function modulos() {
    const av = verAvanzado() === true, m = st.ajustes.modulos;
    return Object.assign({ ahorros: true, tareas: true, inversiones: av, deudas: av, impuestos: av, bolsas: false, recuerdos: false }, m && typeof m === 'object' ? m : {});
  }
  function cuentas(soloLiquidas) { return lista('cuenta').filter(x => !x.sistema && (!soloLiquidas || !x.exentoIrpf)); }
  function esBolsaExenta(id) { const o = id ? get(id) : null; return !!(o && !o.borrado && (o.roles || []).includes('cuenta') && o.exentoIrpf); }
  function setModulos(cambios) {
    const m = Object.assign(modulos(), cambios || {});
    MODULOS.forEach(k => { m[k] = !!m[k]; });
    st.ajustes = Object.assign({}, st.ajustes, { modulos: m, verAvanzado: !!(m.inversiones || m.deudas), ts: Date.now() }); st.pend._aj = 1;
    guardar(); programar(); emitir();
  }
  function setVerAvanzado(b) { setModulos({ inversiones: !!b, deudas: !!b, impuestos: !!b }); }

  // ---------- [K 13-12, Paso 4] COM_BANDEJA (notificaciones recibidas para revisar en lote, en nube) ----------
  const nidB = () => 'bn-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const ingestaBandejaId = docId => {
    const limpio = String(docId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    return limpio ? 'bn-ing-' + limpio : '';
  };
  const normRawNotif = (app, raw) => norm(app) + '|' + String(raw || '').replace(/[\u00a0\u202f\s]+/g, ' ').trim().toLowerCase();
  const tieneSaldoRaw = raw => /\bsaldo\s+(?:de|en|del\s+pocket)\s+(?:eur|usd)\s*:\s*[\d.,]+/i.test(String(raw || '').replace(/[\u00a0\u202f]/g, ' '));
  function ingestaYaProcesada(docId) {
    if (!docId) return null;
    const detId = ingestaBandejaId(docId);
    if (detId && st.bandeja && st.bandeja[detId]) return st.bandeja[detId];
    return Object.values(st.bandeja || {}).find(x => x && (x.ingestaId === docId || (Array.isArray(x.ingestaIds) && x.ingestaIds.includes(docId)))) || null;
  }
  const hoyIso = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  function numNotif(t) {
    t = String(t || '').replace(/\s/g, '');
    if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
    else if (t.includes(',')) t = t.replace(',', '.');
    else if (/\.\d{3}$/.test(t)) t = t.replace(/\./g, '');
    const n = parseFloat(t); return isNaN(n) ? null : Math.round(n * 100) / 100;
  }
  function bandeja(incluirTodo) {
    return Object.values(st.bandeja || {})
      .filter(x => x && x.id && !x.borrado && (incluirTodo || x.estado === 'pendiente'))
      .sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
  }
  function upsertBandeja(o, opciones) {
    if (!o) return null;
    st.bandeja ||= {};
    const prev = o.id ? st.bandeja[o.id] : null;
    const x = Object.assign({ estado: 'pendiente', modulo: 'ahorros', fecha: hoyIso(), tipo: 'gasto' }, prev || {}, o, { id: o.id || nidB(), ts: Date.now() });
    if (!x.borrado) delete x.borrado;
    st.bandeja[x.id] = x; st.pend['bn:' + x.id] = 1;
    guardar(); programar(); emitir();
    if (!(opciones && opciones.silencioso) && prev && prev.estado === 'pendiente' && x.estado !== 'pendiente') sincronizarNtfyTrasLectura(rolActual());
    return x;
  }
  function buscarBolsaPorTexto(app, todo) {
    const ctas = cuentas();
    const aN = norm(app), tN = norm(todo);
    for (const c of ctas) {
      const names = [c.nombre].concat(c.alias || []).map(norm).filter(Boolean);
      if (names.some(n => aN && (aN.includes(n) || n.includes(aN)))) return c.id;
    }
    for (const c of ctas) {
      const names = [c.nombre].concat(c.alias || []).map(norm).filter(Boolean);
      if (names.some(n => n.length >= 3 && tN.includes(n))) return c.id;
    }
    return '';
  }
  function buscarPlatPorTexto(app, todo) {
    const plats = plataformas().filter(x => !x.borrado);
    const aN = norm(app), tN = norm(todo);
    for (const c of plats) {
      const names = [c.nombre].concat(c.alias || []).map(norm).filter(Boolean);
      if (names.some(n => aN && (aN.includes(n) || n.includes(aN)))) return c.id;
    }
    for (const c of plats) {
      const names = [c.nombre].concat(c.alias || []).map(norm).filter(Boolean);
      if (names.some(n => n.length >= 3 && tN.includes(n))) return c.id;
    }
    return '';
  }
  function decodificarNotif(raw) {
    let s = String(raw || '');
    if (/%[0-9A-Fa-f]{2}/.test(s)) {
      try { s = decodeURIComponent(s.replace(/\+/g, '%20')); } catch (e) {}
    }
    return s;
  }
  function parseNotif(raw, fechaForzada) {
    const s = decodificarNotif(raw).replace(/[\u00a0\u202f]/g, ' ');
    const fecha = (fechaForzada && /^\d{4}-\d{2}-\d{2}$/.test(fechaForzada)) ? fechaForzada : hoyIso();
    const partes = s.split('|');
    const app = (partes.length >= 3 ? partes[0] : '').trim();
    const titulo = (partes.length >= 3 ? partes[1] : partes.length === 2 ? partes[0] : '').trim();
    const texto = (partes.length >= 3 ? partes.slice(2).join('|') : partes[partes.length - 1]).trim();
    const todo = (titulo + ' ' + texto).trim();
    const platId = buscarPlatPorTexto(app, todo);
    const bolsaId = buscarBolsaPorTexto(app, todo);

    // [K 18-12 / 20-12 / 24-12, Paso 5 + #82] Reglas reales por banco extraídas de notificaciones.txt y PRD
    // 1) Google Wallet duplicando Revolut o tarjeta rechazada → auto-descartar
    if (/google\s*wallet/i.test(app) && (/\bcon\s+revolut\b/i.test(todo) || /\brechazada\b/i.test(todo))) {
      const mot = /\brechazada\b/i.test(todo) ? 'rechazada' : 'duplicado_wallet';
      return { app, raw: todo, importe: null, modulo: 'ahorros', tipo: 'gasto', concepto: titulo || app, bolsaId: '', pago: '', fecha, estado: 'descartada', motivo: mot, regla: true };
    }
    // 2) Revolut gasolinera (retención / pago actualizado) o resumen de viaje → auto-descartar
    if (/revolut/i.test(app) && (/temporary\s+hold/i.test(todo) || /pago\s+actualizado\s+de\s+/i.test(todo) || /resumen\s+de\s+tu\s+viaje/i.test(todo))) {
      const mot = /resumen\s+de\s+tu\s+viaje/i.test(todo) ? 'promo' : 'retencion';
      return { app, raw: todo, importe: null, modulo: 'ahorros', tipo: 'gasto', concepto: titulo || 'Revolut', bolsaId, pago: '', fecha, estado: 'descartada', motivo: mot, regla: true };
    }
    // 3) Revolut / Trade Republic promos y ruido comercial sin operación real → auto-descartar
    if (/revolut|trade\s*republic/i.test(app)
      && !/has\s+gastado|has\s+pagado|has\s+recibido|te\s+ha\s+enviado|pago\s+exitoso|dividendo/i.test(todo)
      && /revpoints|prueba\s+(de\s+)?premium|premium\s+gratis|sorteo\s+de|bienvenida\s+a\s+|%\s*tae\s+para\s+ti|sujeto\s+a\s+tyc|\besim\b/i.test(todo)) {
      return { app, raw: todo, importe: null, modulo: 'ahorros', tipo: 'gasto', concepto: titulo || app, bolsaId, pago: '', fecha, estado: 'descartada', motivo: 'promo', regla: true };
    }
    // 4) Cobee / Pluxee real (app Cobee/Pluxee o Google Wallet con Tarjeta Pluxee/Cobee): rechazada → descartar; pago → gasto Cobee (con bolsa exentoIrpf si existe)
    if (/cobee|pluxee/i.test(app) || (/google\s*wallet/i.test(app) && /cobee|pluxee/i.test(todo))) {
      if (/no\s+est[aá]\s+permitido|no\s+podemos\s+procesar\s+el\s+pago|pago\s+rechazado|rechazada/i.test(todo)) {
        return { app, raw: todo, importe: null, modulo: 'ahorros', tipo: 'gasto', concepto: titulo || (/pluxee/i.test(app + ' ' + todo) ? 'Pluxee' : 'Cobee'), bolsaId: '', pago: '', fecha, estado: 'descartada', motivo: 'rechazada', regla: true };
      }
      const bCb = (cuentas().find(c => c.exentoIrpf || /cobee|pluxee/i.test(c.nombre)) || {}).id || '';
      const reCb = /pago\s+exitoso\s+de\s+(\d{1,3}(?:[.\s]\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*€\s+en\s+([^\n|]+)/i;
      const mCb = titulo.match(reCb) || texto.match(reCb);
      if (mCb) {
        const impCb = numNotif(mCb[1]);
        const conCb = mCb[2].replace(/\s+tarjeta\s+.*$/i, '').trim();
        if (impCb > 0) return { app, raw: todo, importe: impCb, modulo: 'ahorros', tipo: 'gasto', concepto: conCb || titulo || 'Cobee', bolsaId: bCb, pago: 'cobee', fecha, regla: true };
      }
      const mImpCb = todo.match(/([+\-−]?)\s*(\d{1,3}(?:[.\s]\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:€|EUR\b)/i);
      const impPl = mImpCb ? numNotif(mImpCb[2]) : null;
      if (impPl > 0) {
        const esDevCb = /devoluci|reembols|abono|refund/i.test(todo);
        let conPl = (titulo && !/€|\d|^(pago|cobee|pluxee|google\s*wallet)/i.test(titulo)) ? titulo : '';
        if (!conPl) {
          const mEnCb = texto.match(/\ben\s+([^.,·|\n]{2,40}?)(?:\s+(?:con|por|el|desde)\b|[.,·|\n]|$)/i);
          if (mEnCb && !/^\d/.test(mEnCb[1])) conPl = mEnCb[1].trim();
        }
        return { app, raw: todo, importe: impPl, modulo: 'ahorros', tipo: esDevCb ? 'ingreso' : 'gasto', concepto: conPl || 'Cobee', bolsaId: bCb, pago: 'cobee', fecha, regla: true };
      }
    }
    // 5) Revolut traspaso propio: «Has recibido 250 € | Enrique Balbás Vaquero te ha enviado dinero» → Traspaso hacia Revolut
    if (/revolut/i.test(app)) {
      const mRecTit = titulo.match(/has\s+recibido\s+(\d{1,3}(?:[.\s]\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*€/i);
      if (mRecTit && /enrique\s+balb[aá]s/i.test(texto)) {
        const impTr = numNotif(mRecTit[1]);
        if (impTr > 0) {
          const bOrig = buscarBolsaPorTexto('Trade Republic', '') || '';
          const nomOri = (bOrig && get(bOrig) && get(bOrig).nombre) || '';
          const nomDest = (bolsaId && get(bolsaId) && get(bolsaId).nombre) || 'Revolut';
          return {
            app, raw: todo, importe: impTr, modulo: 'ahorros', tipo: 'traspaso',
            concepto: nomOri ? `Traspaso ${nomOri} → ${nomDest}` : `Traspaso → ${nomDest}`,
            bolsaId: bOrig, bolsaDestinoId: bolsaId, pago: '', fecha, regla: true
          };
        }
      }
      // 6) Revolut pago normal: «Phie Bascou | ❤️ Has gastado 6,60 € Saldo de EUR: 133,23 €» (comercio en título, importe en Has gastado)
      const mRevG = texto.match(/has\s+gastado\s+(\d{1,3}(?:[.\s]\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*€/i);
      if (mRevG) {
        const impRev = numNotif(mRevG[1]);
        if (impRev > 0) {
          const conRev = (titulo && !/^(pago|revolut)$/i.test(titulo)) ? titulo : 'Revolut';
          return { app, raw: todo, importe: impRev, modulo: 'ahorros', tipo: 'gasto', concepto: conRev, bolsaId, pago: '', fecha, regla: true };
        }
      }
    }
    // 7) Trade Republic Bizum recibido + intereses mensuales (ya netos tras retención [K 20-12])
    if (/trade\s*republic/i.test(app)) {
      const mBiz = texto.match(/^([^.,|\n]{2,50}?)\s+te\s+ha\s+enviado\s+un\s+bizum\s+de\s+(\d{1,3}(?:[.\s]\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*€/i);
      if (mBiz) {
        const impBiz = numNotif(mBiz[2]);
        if (impBiz > 0) return { app, raw: todo, importe: impBiz, modulo: 'ahorros', tipo: 'ingreso', concepto: 'Bizum ' + mBiz[1].trim(), bolsaId, pago: '', fecha, regla: true };
      }
      if (/inter[eé]s(es)?/i.test(todo)) {
        const mInt = todo.match(/(\d{1,3}(?:[.\s]\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*€/i);
        const impInt = mInt ? numNotif(mInt[1]) : null;
        if (impInt > 0) return { app, raw: todo, importe: impInt, modulo: 'ahorros', tipo: 'ingreso', concepto: 'Intereses Trade Republic', bolsaId, pago: '', fecha, regla: true };
      }
    }

    const mImp = todo.match(/([+\-−]?)\s*(\d{1,3}(?:[.\s]\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:€|EUR\b|\$|USD\b)/i)
      || todo.match(/(?:€|EUR|\$|USD)\s*([+\-−]?)\s*(\d+(?:[.,]\d{1,2})?)/i);
    const importe = mImp ? numNotif(mImp[2]) : null;
    const esDiv = /dividendo|dividend|staking|cup[oó]n|recompensa|reward/i.test(todo);
    const soloPlat = platId && !bolsaId;
    if (esDiv || soloPlat) {
      let retencion = 0;
      const mRet = todo.match(/retenci[oó]n[^0-9]{0,12}(\d+(?:[.,]\d{1,2})?)/i);
      if (mRet) retencion = numNotif(mRet[1]) || 0;
      const concepto = (titulo && !/€|\$|\d/.test(titulo)) ? titulo : (esDiv ? ('Dividendo ' + (app || '')).trim() : (app || 'Dividendo'));
      return { app, raw: todo, importe, modulo: 'inversiones', tipo: 'dividendo_staking', concepto, plataformaId: platId, retencion, fecha, regla: false };
    }
    if (!(importe > 0)) {
      const esSeg = /inicio de sesi[oó]n|iniciar sesi[oó]n|sign[\s-]?in|log[\s-]?in|c[oó]digo de verificaci[oó]n|pulsa y dinos si has sido t[uú]|pulsa para revisarlo|autorizar (el )?acceso|confirmar (el )?acceso|verificaci[oó]n en dos pasos/i.test(todo);
      return Object.assign({ app, raw: todo, importe: null, modulo: 'ahorros', tipo: 'gasto', concepto: app || 'Notificación', bolsaId, pago: '', fecha, regla: false }, esSeg ? { estado: 'descartada', motivo: 'seguridad' } : {});
    }
    const entra = /recibid|has recibido|te ha (enviado|pagado|devuelto)|te han|ingreso|abono|devoluci|reembols|n[oó]mina|cobro|received|refund/i.test(todo) || (mImp && mImp[1] === '+');
    let concepto = '';
    const txtSinSaldo = texto.replace(/saldo\s+(?:de|en)\s+(?:eur|usd)\s*:?.*$/i, '').trim();
    const mEn = txtSinSaldo.match(/\b(?:en|a|de|at|to|from)\s+([^.,·|\n]{2,40}?)(?:\s+(?:con|por|el|desde)\b|[.,·|\n]|$)/i);
    if (mEn && !/^\d/.test(mEn[1])) concepto = mEn[1].trim();
    if (!concepto) concepto = titulo && !/€|\$|\d/.test(titulo) ? titulo : (app || 'Notificación');
    const pago = /cobee|pluxee/i.test(app + ' ' + todo) ? 'cobee' : '';
    const bCbGen = pago === 'cobee' ? ((cuentas().find(c => c.exentoIrpf || /cobee|pluxee/i.test(c.nombre)) || {}).id || '') : bolsaId;
    return { app, raw: todo, importe, modulo: 'ahorros', tipo: entra ? 'ingreso' : 'gasto', concepto, bolsaId: bCbGen, pago, fecha, regla: false };
  }
  function recibirEnBandeja(raw, extra) {
    const ingestaId = extra && extra.ingestaId ? String(extra.ingestaId).trim() : '';
    const tsIng = extra && Number(extra.tsIngesta) > 0 ? Number(extra.tsIngesta) : 0;
    // [K 25-12, #88] 1) Idempotencia exacta por documentId de ingesta (navegación abortada, doble pestaña o reintento)
    if (ingestaId) {
      const yaDoc = ingestaYaProcesada(ingestaId);
      if (yaDoc) return yaDoc;
    }
    let fechaF = '';
    if (tsIng > 0) {
      const d = new Date(tsIng);
      if (!isNaN(d.getTime())) fechaF = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
    const o = parseNotif(raw, fechaF);
    const metaIng = Object.assign(
      {},
      ingestaId ? { id: ingestaBandejaId(ingestaId), ingestaId, ingestaIds: [ingestaId] } : {},
      tsIng > 0 ? { tsIngesta: tsIng } : {}
    );
    // [K 25-12, #88] 2) Deduplicación segura de aviso repetido con distinto documentId (MacroDroid/Android):
    // - Con saldo resultante en el texto (p. ej. Revolut "Saldo de EUR: 183,13 €"): mismo día + mismo app+raw = mismo pago seguro → colapsar.
    // - Sin saldo en el texto (p. ej. Pluxee/Wallet): solo eco inmediato <= 10 s con mismo app+raw → colapsar; más allá, conservar como posible duplicado sin marcar.
    const sig = normRawNotif(o.app, o.raw);
    const conSaldo = tieneSaldoRaw(o.raw);
    const refTs = tsIng || Date.now();
    const repetido = Object.values(st.bandeja || {}).find(x => {
      if (!x || x.borrado || normRawNotif(x.app, x.raw) !== sig) return false;
      if (conSaldo) return x.fecha === o.fecha;
      const xTs = Number(x.tsIngesta) || Number(x.ts) || 0;
      return Math.abs(refTs - xTs) <= 10000;
    });
    if (repetido) {
      if (ingestaId) {
        const prevIds = Array.isArray(repetido.ingestaIds) ? repetido.ingestaIds : (repetido.ingestaId ? [repetido.ingestaId] : []);
        if (!prevIds.includes(ingestaId)) {
          repetido.ingestaIds = prevIds.concat(ingestaId).slice(-10);
          st.pend['bn:' + repetido.id] = 1;
          guardar(); programar();
        }
      }
      return repetido;
    }
    if (o.estado === 'descartada') return upsertBandeja(Object.assign({}, o, metaIng));
    // [Q8] Emparejar traspaso entre bolsas: 2 notificaciones opuestas del mismo importe (±0,01 €), ±2 días y bolsas distintas → 1 fila Traspaso
    if (o.modulo === 'ahorros' && o.importe > 0 && o.bolsaId && (o.tipo === 'gasto' || o.tipo === 'ingreso')) {
      const f0 = new Date(o.fecha + 'T12:00:00').getTime();
      const opuesto = o.tipo === 'gasto' ? 'ingreso' : 'gasto';
      const par = bandeja(false).find(x =>
        x.modulo === 'ahorros' && x.tipo === opuesto && x.bolsaId && x.bolsaId !== o.bolsaId &&
        Math.abs((Number(x.importe) || 0) - o.importe) <= 0.011 &&
        Math.abs((new Date((x.fecha || hoyIso()) + 'T12:00:00').getTime() - f0) / 864e5) <= 2
      );
      if (par) {
        const oriId = o.tipo === 'gasto' ? o.bolsaId : par.bolsaId;
        const destId = o.tipo === 'ingreso' ? o.bolsaId : par.bolsaId;
        const nomOri = (get(oriId) && get(oriId).nombre) || 'Bolsa';
        const nomDest = (get(destId) && get(destId).nombre) || 'Bolsa';
        const prevIds = Array.isArray(par.ingestaIds) ? par.ingestaIds : (par.ingestaId ? [par.ingestaId] : []);
        const ingIds = ingestaId && !prevIds.includes(ingestaId) ? prevIds.concat(ingestaId) : prevIds;
        return upsertBandeja(Object.assign({}, par, {
          tipo: 'traspaso', bolsaId: oriId, bolsaDestinoId: destId,
          concepto: `Traspaso ${nomOri} → ${nomDest}`,
          raw: `${par.raw || ''} // ${o.raw || ''}`.trim(), emparejado: true,
          ...(ingIds.length ? { ingestaIds: ingIds } : {})
        }));
      }
    }
    return upsertBandeja(Object.assign({ estado: 'pendiente' }, o, metaIng));
  }
  function migrarNotifRaras() {
    const k = P + 'va-notif-raras';
    let l = []; try { l = JSON.parse(localStorage.getItem(k) || '[]'); } catch (e) {}
    if (!Array.isArray(l) || !l.length) return 0;
    let n = 0;
    l.forEach((r, idx) => {
      if (!r) return;
      const id = 'bn-mig-' + String(r.ts || idx).replace(/[^a-zA-Z0-9]/g, '').slice(-14) + '-' + idx;
      if (st.bandeja && st.bandeja[id]) return;
      const p = r.propuesta || {};
      const ap = r.apuntado || null;
      upsertBandeja({
        id, estado: ap ? 'aceptada' : 'pendiente', modulo: 'ahorros',
        fecha: String(r.ts || hoyIso()).slice(0, 10),
        tipo: (ap && ap.tipo) || p.tipo || 'gasto',
        importe: (ap && ap.importe) || p.importe || null,
        concepto: (ap && ap.concepto) || p.concepto || r.app || 'Notificación',
        pago: (ap && ap.pago) || p.pago || '',
        app: r.app || '', raw: r.texto || '', apuntado: ap
      });
      n++;
    });
    try { localStorage.removeItem(k); } catch (e) {}
    return n;
  }

  // ---------- [K 13-12, Paso 4; K 20-12 2 flags por app: propias (flujo automático) y compartidas (acción de la pareja); K 23-12 gobiernan campana 🔔 + push] ----------
  const NOTIF_APPS = ['ahorros', 'tareas', 'inversiones', 'deudas', 'impuestos', 'recuerdos', 'comunes'];
  const NOTIF_APPS_PROPIAS = ['ahorros', 'inversiones'];
  function normAppsNotif(c) {
    c = c || {};
    const raw = (c.apps && typeof c.apps === 'object') ? c.apps : {};
    const out = {};
    NOTIF_APPS.forEach(m => {
      const am = raw[m] && typeof raw[m] === 'object' ? raw[m] : null;
      const legacyComp = (m === 'tareas' || m === 'ahorros' || m === 'recuerdos')
        ? (c[m] !== undefined ? !!c[m] : true)
        : false;
      out[m] = {
        propias: NOTIF_APPS_PROPIAS.includes(m) && am ? !!am.propias : false,
        compartidas: am && am.compartidas !== undefined ? !!am.compartidas : legacyComp
      };
    });
    return out;
  }
  function notifCfg(rol) {
    const r = rol || miRol() || 'kike';
    const c = (st.notifComp || {})[r] || {};
    const apps = normAppsNotif(c);
    const pushSubs = Array.isArray(c.pushSubs) ? c.pushSubs.filter(s => s && s.endpoint && s.keys) : [];
    return { canal: String(c.canal || ''), tareas: !!apps.tareas.compartidas, ahorros: !!apps.ahorros.compartidas, apps, pushSubs, ts: Number(c.ts) || 0 };
  }
  function notifAppCfg(appKey, rol) {
    const m = String(appKey || 'ahorros').toLowerCase();
    const apps = notifCfg(rol).apps;
    return apps[m] || { propias: false, compartidas: false };
  }
  function setNotifCfg(cambios, rol) {
    const r = rol || miRol() || 'kike';
    st.notifComp ||= {};
    const prev = notifCfg(r);
    const apps = {};
    NOTIF_APPS.forEach(m => {
      const p = prev.apps[m] || { propias: false, compartidas: false };
      const inA = cambios && cambios.apps && cambios.apps[m] && typeof cambios.apps[m] === 'object' ? cambios.apps[m] : null;
      let comp = inA && inA.compartidas !== undefined ? !!inA.compartidas : p.compartidas;
      if (!inA && cambios && (m === 'tareas' || m === 'ahorros') && cambios[m] !== undefined) comp = !!cambios[m];
      apps[m] = {
        propias: inA && inA.propias !== undefined ? !!inA.propias : p.propias,
        compartidas: comp
      };
    });
    const next = {
      canal: String(cambios && cambios.canal !== undefined ? cambios.canal : prev.canal).trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64),
      tareas: !!apps.tareas.compartidas,
      ahorros: !!apps.ahorros.compartidas,
      apps,
      pushSubs: Array.isArray(cambios && cambios.pushSubs) ? cambios.pushSubs : prev.pushSubs,
      ts: Date.now()
    };
    st.notifComp[r] = next; st.pend['ntf:' + r] = 1;
    guardar(); programar(); emitir();
    if (r === rolActual()) sincronizarNtfyTrasLectura(r);
    return next;
  }
  function setNotifApp(appKey, flags, rol) {
    const m = String(appKey || 'ahorros').toLowerCase();
    if (!NOTIF_APPS.includes(m)) return notifCfg(rol);
    const prev = notifAppCfg(m, rol);
    return setNotifCfg({
      apps: {
        [m]: {
          propias: flags && flags.propias !== undefined ? !!flags.propias : prev.propias,
          compartidas: flags && flags.compartidas !== undefined ? !!flags.compartidas : prev.compartidas
        }
      }
    }, rol);
  }
  function pintarAjustesNotif(el, appKey) {
    if (!el) return;
    const m = String(appKey || 'ahorros').toLowerCase();
    const cfg = notifCfg();
    const a = cfg.apps[m] || { propias: false, compartidas: false };
    const idP = 'vaNtfProp_' + m, idC = 'vaNtfComp_' + m;
    const tieneProp = NOTIF_APPS_PROPIAS.includes(m);
    const nDisp = (cfg.pushSubs || []).length;
    const estTxt = nDisp > 0
      ? `Avisos nativos activos (${nDisp} ${nDisp === 1 ? 'dispositivo' : 'dispositivos'}) · `
      : cfg.canal ? 'Canal configurado en ' : 'Activa los avisos en ';
    const descComp = m === 'tareas'
      ? 'Cuando tu pareja crea, marca como hecha o borra una tarea o lista (campana 🔔 y móvil; tus cambios nunca te avisan)'
      : m === 'recuerdos'
        ? 'Cuando tu pareja quita una foto de Pareja o modifica recuerdos compartidos (campana 🔔 y móvil; tus cambios nunca te avisan)'
        : 'Cuando tu pareja crea, edita o borra algo compartido (campana 🔔 y móvil; tus cambios nunca te avisan)';
    el.innerHTML = `<div style="display:flex;flex-direction:column;gap:8px">
      ${tieneProp ? `<label class="chk" style="display:flex;align-items:flex-start;gap:10px;font-weight:600;cursor:pointer;margin:0"><input type="checkbox" id="${idP}" style="width:18px;height:18px;margin-top:2px;flex:none"${a.propias ? ' checked' : ''}><span>Activar notificaciones propias <small style="display:block;font-weight:400;opacity:.75">Flujos automáticos sin acción tuya (p. ej. pagos del banco o staking en Bandeja)</small></span></label>` : ''}
      <label class="chk" style="display:flex;align-items:flex-start;gap:10px;font-weight:600;cursor:pointer;margin:0"><input type="checkbox" id="${idC}" style="width:18px;height:18px;margin-top:2px;flex:none"${a.compartidas ? ' checked' : ''}><span>Activar notificaciones compartidas <small style="display:block;font-weight:400;opacity:.75">${descComp}</small></span></label>
      <div style="font-size:.8rem;opacity:.75">${estTxt}<a href="../Comunes/#notif">⚙️ Comunes</a></div>
    </div>`;
    const chP = tieneProp ? el.querySelector('#' + idP) : null, chC = el.querySelector('#' + idC);
    const onCh = () => setNotifApp(m, { propias: chP ? chP.checked : false, compartidas: chC.checked });
    if (chP) chP.onchange = onCh;
    if (chC) chC.onchange = onCh;
  }
  const NTFY_APP_NOM = { tareas: 'Tareas', ahorros: 'Ahorros', inversiones: 'Inversiones', deudas: 'Deudas', impuestos: 'Impuestos', recuerdos: 'Recuerdos', comunes: 'Comunes' };
  const PUSH_APP_DIR = { tareas: 'Tareas/', ahorros: 'Ahorros/', inversiones: 'Inversiones/', deudas: 'Deudas/', impuestos: 'Impuestos/', recuerdos: 'Recuerdos/', comunes: 'Comunes/' };
  const VAPID_PUBLIC_KEY_DEF = 'BDoxDK9YYplyNhmNNTKGtFRcX9VH2d9sK0L_5HCEnfswLqmbVb7rWnqMD3JCSIEvJH7h6khSW_Lb3TpkCacngBE';
  const ntfySeqId = rol => (esTest ? 'test-' : '') + 'va-' + (rol || 'kike');

  // ---------- [K 22-12] Service Worker (offline-first + Web Push nativo) ----------
  let swRegProm = null;
  function swRoot() {
    return /\/(Ahorros|Tareas|Inversiones|Deudas|Impuestos|Recuerdos|Comunes)\//i.test(location.pathname) ? '../' : './';
  }
  function registrarSW() {
    if (swRegProm) return swRegProm;
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || esEmbebido()) {
      return Promise.resolve(null);
    }
    if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
      return Promise.resolve(null);
    }
    const root = swRoot();
    swRegProm = navigator.serviceWorker.register(root + 'sw.js', { scope: root })
      .then(reg => reg)
      .catch(() => null);
    return swRegProm;
  }
  function urlB64ToU8(b64u) {
    const pad = '='.repeat((4 - (String(b64u || '').length % 4)) % 4);
    const b64 = (String(b64u || '') + pad).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(b64);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function pushConfig() {
    const c = (st.notifComp && st.notifComp._cfg) || {};
    return {
      workerUrl: String(c.workerUrl || '').trim().replace(/\/+$/, ''),
      vapidPublicKey: String(c.vapidPublicKey || VAPID_PUBLIC_KEY_DEF).trim(),
      ts: Number(c.ts) || 0
    };
  }
  function setPushConfig(cambios) {
    st.notifComp ||= {};
    const prev = pushConfig();
    let wUrl = cambios && cambios.workerUrl !== undefined ? String(cambios.workerUrl || '').trim().replace(/\/+$/, '') : prev.workerUrl;
    if (wUrl && !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(wUrl)) wUrl = '';
    const vPub = cambios && cambios.vapidPublicKey !== undefined
      ? (String(cambios.vapidPublicKey || '').trim() || VAPID_PUBLIC_KEY_DEF)
      : prev.vapidPublicKey;
    const next = { workerUrl: wUrl, vapidPublicKey: vPub, ts: Date.now() };
    st.notifComp._cfg = next;
    st.pend['ntf:_cfg'] = 1;
    guardar(); programar(); emitir();
    return next;
  }
  async function getAuthIdToken(forceRefresh) {
    try {
      if (auth && auth.currentUser && typeof auth.currentUser.getIdToken === 'function') {
        return await auth.currentUser.getIdToken(!!forceRefresh);
      }
    } catch (e) {}
    return '';
  }
  function guardarSubsRol(rol, subs) {
    st.notifComp ||= {};
    const prev = notifCfg(rol);
    const clean = (subs || [])
      .filter(s => s && s.endpoint && s.keys && s.keys.p256dh && s.keys.auth)
      .slice(-5);
    st.notifComp[rol] = Object.assign({}, st.notifComp[rol] || {}, {
      canal: prev.canal,
      tareas: prev.tareas,
      ahorros: prev.ahorros,
      apps: prev.apps,
      pushSubs: clean,
      ts: Date.now()
    });
    st.pend['ntf:' + rol] = 1;
    guardar(); programar(); emitir();
    return clean;
  }
  async function pushEstado() {
    const r = rolActual();
    const cfg = notifCfg(r);
    const pcfg = pushConfig();
    const totalDisp = (cfg.pushSubs || []).length;
    if (window.VA_PUSH_MOCK) {
      const sub = window.VA_PUSH_MOCK.sub || null;
      const permiso = window.VA_PUSH_MOCK.permission || 'default';
      return { soportado: true, permiso, suscrito: !!(sub && sub.endpoint), endpoint: sub ? sub.endpoint : '', totalDispositivos: totalDisp, workerUrl: pcfg.workerUrl };
    }
    const soportado = typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    if (!soportado) return { soportado: false, permiso: 'unsupported', suscrito: false, endpoint: '', totalDispositivos: totalDisp, workerUrl: pcfg.workerUrl };
    const permiso = Notification.permission || 'default';
    let sub = null;
    try {
      const reg = await registrarSW();
      if (reg && reg.pushManager) sub = await reg.pushManager.getSubscription();
    } catch (e) {}
    return { soportado: true, permiso, suscrito: !!(sub && sub.endpoint), endpoint: sub ? sub.endpoint : '', totalDispositivos: totalDisp, workerUrl: pcfg.workerUrl };
  }
  async function syncSubConWorker(sub, remove) {
    const pcfg = pushConfig();
    if (!pcfg.workerUrl) return { ok: false, motivo: 'sin-worker' };
    if (typeof window.VA_PUSH_HOOK === 'function') {
      try { window.VA_PUSH_HOOK({ accion: remove ? 'unsubscribe' : 'subscribe', env: esTest ? 'test' : 'prod', rol: rolActual(), endpoint: sub.endpoint }); } catch (e) {}
      return { ok: true, mock: true };
    }
    const token = await getAuthIdToken();
    if (!token) return { ok: false, motivo: 'sin-token' };
    try {
      const resp = await fetch(pcfg.workerUrl + '/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
        body: JSON.stringify({ env: esTest ? 'test' : 'prod', rol: rolActual(), subscription: sub, remove: !!remove, ua: (navigator.userAgent || '').slice(0, 80) })
      });
      return await resp.json().catch(() => ({ ok: resp.ok }));
    } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
  }
  async function activarPushEsteDispositivo() {
    const pcfg = pushConfig();
    const rol = rolActual();
    let subObj = null;
    if (window.VA_PUSH_MOCK) {
      if (window.VA_PUSH_MOCK.permission === 'denied') return { ok: false, error: 'Permiso bloqueado en el navegador' };
      window.VA_PUSH_MOCK.permission = 'granted';
      subObj = window.VA_PUSH_MOCK.sub || {
        endpoint: 'https://push.mock.local/va/' + rol + '/' + Date.now(),
        keys: { p256dh: 'BOrAg-mock-p256dh-key-0000000000000000000000000000000000000000000000000000000000000000000', auth: 'mock-auth-16bytes-ok' }
      };
      window.VA_PUSH_MOCK.sub = subObj;
    } else {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        return { ok: false, error: 'Este navegador no soporta avisos Web Push (en iPhone instala antes la app en pantalla de inicio)' };
      }
      const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (perm !== 'granted') return { ok: false, error: perm === 'denied' ? 'Permiso bloqueado en los ajustes del navegador' : 'Permiso no concedido' };
      const reg = await registrarSW();
      if (!reg || !reg.pushManager) return { ok: false, error: 'Service Worker no disponible todavía' };
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlB64ToU8(pcfg.vapidPublicKey)
        });
      }
      const j = sub.toJSON ? sub.toJSON() : sub;
      subObj = { endpoint: j.endpoint, keys: { p256dh: j.keys && j.keys.p256dh, auth: j.keys && j.keys.auth }, ua: (navigator.userAgent || '').slice(0, 80), ts: Date.now() };
    }
    if (!subObj || !subObj.endpoint || !subObj.keys || !subObj.keys.p256dh || !subObj.keys.auth) {
      return { ok: false, error: 'Suscripción incompleta' };
    }
    const cur = (notifCfg(rol).pushSubs || []).filter(s => s && s.endpoint !== subObj.endpoint);
    cur.push(subObj);
    const guardadas = guardarSubsRol(rol, cur);
    await syncSubConWorker(subObj, false);
    return { ok: true, endpoint: subObj.endpoint, count: guardadas.length };
  }
  async function desactivarPushEsteDispositivo() {
    const rol = rolActual();
    let endpoint = '';
    if (window.VA_PUSH_MOCK) {
      endpoint = (window.VA_PUSH_MOCK.sub && window.VA_PUSH_MOCK.sub.endpoint) || '';
      window.VA_PUSH_MOCK.sub = null;
    } else if ('serviceWorker' in navigator) {
      try {
        const reg = await registrarSW();
        const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
        if (sub) { endpoint = sub.endpoint; await sub.unsubscribe(); }
      } catch (e) {}
    }
    if (endpoint) {
      const rest = (notifCfg(rol).pushSubs || []).filter(s => s && s.endpoint !== endpoint);
      guardarSubsRol(rol, rest);
      await syncSubConWorker({ endpoint }, true);
    }
    return { ok: true, endpoint };
  }
  function appVisible() {
    return typeof document !== 'undefined' && document.visibilityState === 'visible';
  }
  function limpiarNotifLocalSW(tag) {
    if (!tag) return;
    if (typeof window !== 'undefined' && typeof window.VA_CLEAR_LOCAL_HOOK === 'function') {
      try { window.VA_CLEAR_LOCAL_HOOK(tag); } catch (e) {}
    }
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    try {
      navigator.serviceWorker.ready.then(reg => {
        if (reg && reg.active) reg.active.postMessage({ type: 'VA_CLEAR_NOTIF', tag });
        else if (reg && reg.getNotifications) reg.getNotifications({ tag }).then(ns => ns.forEach(n => n.close()));
      }).catch(() => {});
    } catch (e) {}
  }
  function enviarWebPush(rol, appKey, titulo, mensaje, opts) {
    opts = opts || {};
    const cfg = notifCfg(rol);
    const subs = cfg.pushSubs || [];
    const pcfg = pushConfig();
    const action = opts.action === 'clear' ? 'clear' : 'send';
    const tag = String(opts.sequenceId || ntfySeqId(rol));
    const tit = (esTest ? '[TEST] ' : '') + String(titulo || 'VidaAdulta');
    const body = String(mensaje || '');
    const basePath = esTest ? '/VidaAdultaTest/' : '/VidaAdulta/';
    const targetUrl = basePath + (PUSH_APP_DIR[appKey] || '') + '#bandeja=1';
    if (action === 'clear' && rol === rolActual()) limpiarNotifLocalSW(tag);
    if (typeof window.VA_PUSH_HOOK === 'function') {
      try { window.VA_PUSH_HOOK({ to: rol, env: esTest ? 'test' : 'prod', app: appKey, title: tit, body, tag, url: targetUrl, accion: action, subsCount: subs.length }); } catch (e) {}
      return Promise.resolve({ ok: true, mock: true, sent: subs.length });
    }
    if (!pcfg.workerUrl) return Promise.resolve({ ok: false, error: 'Falta la URL del Cloudflare Worker en Comunes › Configuración avanzada' });
    if (!subs.length) return Promise.resolve({ ok: false, error: 'Sin dispositivos activados para ' + (rol === 'ines' ? 'Inés' : 'Kike') });
    return getAuthIdToken().then(token => {
      if (!token) return { ok: false, error: 'Entra con Google para enviar avisos Web Push' };
      return fetch(pcfg.workerUrl + '/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
        body: JSON.stringify({ env: esTest ? 'test' : 'prod', to: rol, action, app: appKey, title: tit, body, tag, url: targetUrl, subscriptions: subs })
      }).then(async r => {
        const j = await r.json().catch(() => ({ ok: r.ok }));
        if (Array.isArray(j.goneEndpoints) && j.goneEndpoints.length) {
          const vivas = (notifCfg(rol).pushSubs || []).filter(s => s && !j.goneEndpoints.includes(s.endpoint));
          guardarSubsRol(rol, vivas);
        }
        return Object.assign({ ok: r.ok && !!j.ok, status: r.status }, j);
      });
    }).catch(e => ({ ok: false, error: String(e && e.message || e) }));
  }
  function tieneWebPushPara(rol) {
    const subs = (notifCfg(rol).pushSubs || []);
    return subs.length > 0 && (!!pushConfig().workerUrl || typeof window.VA_PUSH_HOOK === 'function');
  }
  function enviarNtfy(canal, appKey, titulo, mensaje, opts) {
    if (!canal) return Promise.resolve({ ok: false, error: 'sin-canal' });
    const tit = (esTest ? '[TEST] ' : '') + String(titulo || 'VidaAdulta');
    const body = String(mensaje || '');
    const seqId = opts && opts.sequenceId ? String(opts.sequenceId) : '';
    if (typeof window.VA_NTFY_HOOK === 'function') {
      try { window.VA_NTFY_HOOK(Object.assign({ canal, app: appKey, titulo: tit, mensaje: body, accion: 'enviar' }, seqId ? { sequenceId: seqId } : {})); } catch (e) {}
      return Promise.resolve({ ok: true, mock: true });
    }
    const safeTitle = tit.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, '').trim() || 'VidaAdulta';
    const headers = { Title: safeTitle, Tags: appKey === 'tareas' ? 'white_check_mark' : appKey === 'ahorros' ? 'moneybag' : 'bell' };
    if (seqId) headers['Sequence-ID'] = seqId;   // [docs.ntfy.sh] cabecera oficial Sequence-ID (server 2.16+) para sustituir en sitio
    return fetch('https://ntfy.sh/' + encodeURIComponent(canal), {
      method: 'POST',
      headers,
      body
    }).then(r => ({ ok: r.ok, status: r.status, error: r.ok ? '' : (r.status === 403 ? 'HTTP 403 (ntfy.sh bloquea envíos directos desde navegador)' : ('HTTP ' + r.status)) }))
      .catch(e => ({ ok: false, error: String(e && e.message || e) }));
  }
  function limpiarNtfy(canal, seqId) {
    if (!canal || !seqId) return Promise.resolve({ ok: false, error: 'sin-datos' });
    if (typeof window.VA_NTFY_HOOK === 'function') {
      try { window.VA_NTFY_HOOK({ canal, sequenceId: seqId, accion: 'clear' }); } catch (e) {}
      return Promise.resolve({ ok: true, mock: true });
    }
    // [docs.ntfy.sh] PUT /<topic>/<sequence_id>/clear descarta la notificación en el móvil
    return fetch('https://ntfy.sh/' + encodeURIComponent(canal) + '/' + encodeURIComponent(seqId) + '/clear', {
      method: 'PUT'
    }).then(r => ({ ok: r.ok, status: r.status })).catch(e => ({ ok: false, error: String(e && e.message || e) }));
  }
  function resumenNtfyPara(rol) {
    const cfg = notifCfg(rol);
    const items = [];
    Object.values(st.avisos || {})
      .filter(a => a && a.id && !a.borrado && !a.leido && a.para === rol && a.de !== rol)
      .sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0))
      .forEach(a => {
        const m = String(a.modulo || 'ahorros').toLowerCase();
        if (cfg.apps[m] && cfg.apps[m].compartidas) items.push({ app: m, titulo: String(a.titulo || 'VidaAdulta'), mensaje: String(a.mensaje || ''), ts: Number(a.ts) || 0 });
      });
    if (rol === rolActual()) {
      bandeja(false).forEach(b => {
        const m = String(b.modulo || 'ahorros').toLowerCase();
        if (cfg.apps[m] && cfg.apps[m].propias) {
          const impTxt = b.origen === 'staking' && b.cantidad > 0
            ? (' · +' + Number(b.cantidad).toFixed(8).replace(/\.?0+$/, '').replace('.', ',') + ' ' + (b.simbolo || '') + (b.importe > 0 ? ' (≈ ' + Number(b.importe).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €)' : ''))
            : (b.importe > 0 ? (' · ' + Number(b.importe).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €') : '');
          items.push({ app: m, titulo: (NTFY_APP_NOM[m] || 'VidaAdulta') + ' · Bandeja', mensaje: String(b.concepto || b.app || 'Movimiento pendiente') + impTxt, ts: Number(b.ts) || 0 });
        }
      });
    }
    if (!items.length) return null;
    items.sort((a, b) => b.ts - a.ts);
    if (items.length === 1) return { app: items[0].app, titulo: items[0].titulo, mensaje: items[0].mensaje };
    const mods = [...new Set(items.map(x => x.app))];
    if (mods.length === 1) {
      const m = mods[0], nom = NTFY_APP_NOM[m] || (m.charAt(0).toUpperCase() + m.slice(1));
      return { app: m, titulo: 'VidaAdulta', mensaje: `Tienes ${items.length} notificaciones en ${nom}` };
    }
    return { app: 'comunes', titulo: 'VidaAdulta', mensaje: `Tienes notificaciones en ${mods.length} aplicaciones de VidaAdulta` };
  }
  function algunaNotifActiva(cfg) {
    return NOTIF_APPS.some(m => cfg.apps && cfg.apps[m] && (cfg.apps[m].propias || cfg.apps[m].compartidas));
  }
  function sincronizarNtfyTrasLectura(rol) {
    const r = rol || rolActual();
    const cfg = notifCfg(r);
    const seqId = ntfySeqId(r);
    const res = resumenNtfyPara(r);
    const enApp = r === rolActual() && appVisible();
    if ((!res || enApp) && r === rolActual()) limpiarNotifLocalSW(seqId);
    if (!res && !algunaNotifActiva(cfg) && !tieneWebPushPara(r) && !cfg.canal) return;
    // [K 24-12, #85] Si estás DENTRO de VidaAdulta y tras aceptar/leer aún quedan avisos en otra app,
    // limpia la barra local pero NO vuelvas a disparar un push externo (ya se ve la campanita 🔔 naranja).
    if (res && enApp) return;
    const usaWebPush = tieneWebPushPara(r);
    if (usaWebPush) {
      if (!res) enviarWebPush(r, 'comunes', 'VidaAdulta', '', { sequenceId: seqId, action: 'clear' });
      else enviarWebPush(r, res.app, res.titulo, res.mensaje, { sequenceId: seqId, action: 'send' });
    }
    if (cfg.canal && (typeof window.VA_NTFY_HOOK === 'function' || !usaWebPush)) {
      if (!res) limpiarNtfy(cfg.canal, seqId);
      else enviarNtfy(cfg.canal, res.app, res.titulo, res.mensaje, { sequenceId: seqId });
    }
  }
  function notificarPropias(modulo) {
    // [K 24-12, #85] Si ya estás dentro de VidaAdulta en primer plano, no lances notificación externa (ya se enciende 🔔).
    if (appVisible()) return false;
    const yo = rolActual();
    const m = String(modulo || 'ahorros').toLowerCase();
    const cfg = notifCfg(yo);
    if (!(cfg.apps[m] && cfg.apps[m].propias)) return false;
    const res = resumenNtfyPara(yo);
    if (!res) return false;
    const seqId = ntfySeqId(yo);
    let enviado = false;
    if (tieneWebPushPara(yo)) {
      enviarWebPush(yo, res.app, res.titulo, res.mensaje, { sequenceId: seqId, action: 'send' });
      enviado = true;
    }
    if (cfg.canal && (typeof window.VA_NTFY_HOOK === 'function' || !enviado)) {
      enviarNtfy(cfg.canal, res.app, res.titulo, res.mensaje, { sequenceId: seqId });
      enviado = true;
    }
    return enviado;
  }
  const rolConfirmado = () => {
    let yo = miRol();
    if (!yo && nube.user && nube.user.email) { yo = /^lound/i.test(nube.user.email) ? 'kike' : 'ines'; setMiRol(yo); }
    return yo || '';
  };
  const rolActual = () => rolConfirmado() || 'kike';
  const nidAv = () => 'av-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  function avisosPareja(incluirLeidos) {
    const yo = rolActual();
    const cfg = notifCfg(yo);
    return Object.values(st.avisos || {})
      .filter(a => {
        if (!a || !a.id || a.borrado || a.para !== yo || a.de === yo) return false;
        if (incluirLeidos) return true;
        if (a.leido) return false;
        if (a.prueba) return true;
        const m = String(a.modulo || 'ahorros').toLowerCase();
        return !!(cfg.apps && cfg.apps[m] && cfg.apps[m].compartidas);
      })
      .sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
  }
  function guardarAvisoPareja(av) {
    if (!av || !av.id) return null;
    st.avisos ||= {};
    st.avisos[av.id] = av;
    st.pend['av:' + av.id] = 1;
    guardar();
    if (nube.user) subir(); else programar();
    emitir();
    return av;
  }
  function marcarAvisoLeido(id) {
    const a = (st.avisos || {})[id]; if (!a) return false;
    guardarAvisoPareja(Object.assign({}, a, { leido: true, ts: Date.now() }));
    sincronizarNtfyTrasLectura(a.para || rolActual());
    return true;
  }
  function marcarAvisosModuloLeidos(modulo) {
    const m = String(modulo || '').toLowerCase();
    const yo = rolActual();
    const REC_ACCIONES = ['rec_borrado', 'rec_quitado', 'rec_tarjeta_quitada', 'rec_compartir'];
    const pendAv = avisosPareja(false).filter(a => (!m || String(a.modulo || '').toLowerCase() === m) && !REC_ACCIONES.includes(a.accion));
    if (!pendAv.length) return 0;
    const now = Date.now();
    pendAv.forEach((a, i) => {
      st.avisos[a.id] = Object.assign({}, a, { leido: true, ts: now + i });
      st.pend['av:' + a.id] = 1;
    });
    guardar();
    if (nube.user) subir(); else programar();
    emitir();
    sincronizarNtfyTrasLectura(yo);
    return pendAv.length;
  }
  function avisarPareja(appKey, titulo, mensaje) {
    let accion = '', datos = null;
    if (appKey && typeof appKey === 'object') {
      const o = appKey;
      appKey = o.modulo || o.app || 'ahorros';
      titulo = o.titulo || 'VidaAdulta';
      mensaje = o.mensaje || '';
      if (o.accion) accion = String(o.accion);
      if (o.datos && typeof o.datos === 'object') datos = o.datos;
    }
    const mod = String(appKey || 'ahorros').toLowerCase();
    const yo = rolConfirmado();
    if (!yo) return false;
    const otro = yo === 'kike' ? 'ines' : 'kike';
    const cfg = notifCfg(otro);
    // [K 23-12] El interruptor Compartidas gobierna TODO (campana 🔔, toast in-app y push externo); tus acciones nunca te avisan.
    if (!(cfg.apps && cfg.apps[mod] && cfg.apps[mod].compartidas)) return false;
    // 1) Aviso en tiempo real para la campana 🔔 / Bandeja de la otra ventana/dispositivo (vía Firestore compartido)
    const objAv = {
      id: nidAv(), para: otro, de: yo, modulo: mod,
      titulo: String(titulo || 'VidaAdulta'), mensaje: String(mensaje || ''),
      fecha: hoyIso(), leido: false, ts: Date.now()
    };
    if (accion) objAv.accion = accion;
    if (datos) objAv.datos = datos;
    guardarAvisoPareja(objAv);
    // 2) Push externo agrupado (Web Push nativo + respaldo legacy ntfy)
    const r = resumenNtfyPara(otro);
    if (r) {
      const seqId = ntfySeqId(otro);
      const usaWp = tieneWebPushPara(otro);
      if (usaWp) enviarWebPush(otro, r.app, r.titulo, r.mensaje, { sequenceId: seqId, action: 'send' });
      if (cfg.canal && (typeof window.VA_NTFY_HOOK === 'function' || !usaWp)) enviarNtfy(cfg.canal, r.app, r.titulo, r.mensaje, { sequenceId: seqId });
    }
    return true;
  }
  function probarNotifPareja() {
    const yo = rolActual(), otro = yo === 'kike' ? 'ines' : 'kike';
    const msg = (yo === 'kike' ? 'Kike' : 'Inés') + ' ha enviado un aviso de prueba.';
    guardarAvisoPareja({
      id: nidAv(), para: otro, de: yo, modulo: 'ahorros', prueba: true,
      titulo: 'VidaAdulta · prueba de pareja', mensaje: msg,
      fecha: hoyIso(), leido: false, ts: Date.now()
    });
    const cfg = notifCfg(otro);
    const r = resumenNtfyPara(otro) || { app: 'ahorros', titulo: 'VidaAdulta · prueba de pareja', mensaje: msg };
    const seqId = ntfySeqId(otro);
    if (tieneWebPushPara(otro)) return enviarWebPush(otro, r.app, r.titulo, r.mensaje, { sequenceId: seqId, action: 'send' });
    if (!cfg.canal) return Promise.resolve({ ok: true, soloApp: true });
    return enviarNtfy(cfg.canal, r.app, r.titulo, r.mensaje, { sequenceId: seqId });
  }
  function probarNotif() {
    const yo = rolActual();
    const cfg = notifCfg(yo);
    if (tieneWebPushPara(yo)) {
      return enviarWebPush(yo, 'tareas', 'VidaAdulta · prueba', 'Avisos nativos activos correctamente.', { sequenceId: ntfySeqId(yo), action: 'send' });
    }
    if (!cfg.canal) return Promise.resolve({ ok: false, error: 'Activa primero los avisos en este dispositivo (o configura la URL del Worker)' });
    return enviarNtfy(cfg.canal, 'tareas', 'VidaAdulta · prueba', 'Notificaciones activas correctamente.');
  }

  // ---------- Nube ----------
  const nube = { user: null, estado: 'sin-nube', compartidoOk: null, error: '' };
  let M = null, auth = null, db = null, tSubir = null, subiendo = false, unsubNotif = null, unsubAvisos = null, unsubIngesta = null, drenandoIngesta = false;
  const hayMock = () => !!(window.VA_NUBE || window.VA_INV_NUBE || window.VA_TAR_NUBE);
  async function cargarSdk() {
    if (M) return true;
    if (window.VA_COMUN_NUBE) { M = { mock: window.VA_COMUN_NUBE }; return true; }
    if (hayMock()) return false;
    try {
      const [a, au, fs] = await Promise.all(['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'].map(f => import(FB_SDK + f)));
      const app = a.getApps().length ? a.getApp() : a.initializeApp(FIREBASE_CONFIG);
      M = { au, fs }; auth = au.getAuth(app); db = fs.getFirestore(app);
      return true;
    } catch (e) { nube.estado = 'sin-nube'; return false; }
  }
  const docPriv = uid => M.fs.doc(db, ROOT, uid, 'maestros', 'interlocutores');
  const docComp = () => M.fs.doc(db, COMP, 'pareja', 'maestros', 'interlocutores');
  const docAj = uid => M.fs.doc(db, ROOT, uid, 'meta', 'comun');
  const docDeuPriv = uid => M.fs.doc(db, ROOT, uid, 'maestros', 'deudas');
  const docDeuComp = () => M.fs.doc(db, COMP, 'pareja', 'maestros', 'deudas');
  const docImp = (uid, col) => M.fs.doc(db, ROOT, uid, 'imp', col);
  const docBandeja = uid => M.fs.doc(db, ROOT, uid, 'bandeja', 'items');
  const docNotifComp = () => M.fs.doc(db, COMP, 'pareja', 'maestros', 'notif');
  const docAvisosComp = () => M.fs.doc(db, COMP, 'pareja', 'maestros', 'avisos');
  const colIngesta = uid => M.fs.collection(db, ROOT, uid, 'ingesta');
  const colCopiasFull = uid => M.fs.collection(db, ROOT, uid, 'copias_full');
  const COPIA_SEM_KEY = P + 'va-copia-sem';
  const MAX_COPIAS_AUTO = 3;
  function lunesIso(d) {
    const x = d ? new Date(d) : new Date();
    const day = (x.getDay() + 6) % 7;
    x.setDate(x.getDate() - day);
    const p = n => String(n).padStart(2, '0');
    return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`;
  }
  function construirCopiaFull() {
    const leerLS = k => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v && typeof v === 'object' ? v : null; } catch (e) { return null; } };
    const ahorros = leerLS(P + 'va-ahorros-v1');
    const tareas = leerLS(P + 'tareas-v1');
    const inversiones = leerLS(P + 'va-inv-v1');
    const comun = Object.assign({}, st, { pend: {} });
    const modulos = {};
    if (ahorros) modulos.ahorros = ahorros;
    if (tareas) modulos.tareas = tareas;
    if (inversiones) modulos.inversiones = inversiones;
    modulos.comun = comun;
    const resumen = {};
    if (ahorros && Array.isArray(ahorros.movs)) resumen.ahorros = ahorros.movs.length;
    if (tareas && Array.isArray(tareas.tareas)) resumen.tareas = tareas.tareas.filter(x => x && !x.eliminado).length;
    if (inversiones && Array.isArray(inversiones.ops)) resumen.inversiones = inversiones.ops.filter(x => x && !x.borrado).length;
    resumen.comun = Object.values(st.items || {}).filter(x => x && !x.borrado).length;
    const payload = { v: 1, tipo: 'vidaadulta-completa', auto: true, entorno: esTest ? 'test' : 'prod', fecha: new Date().toISOString(), modulos };
    return { payload, resumen };
  }
  // [K 15-12] Copia automática unificada semanal en la nube (usuarios/{uid}/copias_full/AAAA-MM-DD), rotando a las 3 más recientes
  async function copiaSemanalAuto(forzar, semOverride) {
    const u = nube.user && nube.user.uid;
    if (!u || !M) return { ok: false, motivo: 'sin-nube' };
    const sem = semOverride || lunesIso();
    try { if (!forzar && localStorage.getItem(COPIA_SEM_KEY) === sem) return { ok: true, omitida: true, semana: sem }; } catch (e) {}
    const { payload, resumen } = construirCopiaFull();
    const json = JSON.stringify(payload);
    if (json.length > 900000) return { ok: false, motivo: 'tamano' };
    const docObj = { semana: sem, fecha: payload.fecha, resumen, json };
    try {
      let ids = [];
      if (M.mock) {
        if (M.mock.guardarCopiaFull) await M.mock.guardarCopiaFull(u, sem, docObj);
        if (M.mock.listarCopiasFull) ids = (await M.mock.listarCopiasFull(u)).map(x => x.id || x.semana).filter(Boolean);
        ids.sort((a, b) => b.localeCompare(a));
        if (M.mock.borrarCopiaFull) {
          for (const viejo of ids.slice(MAX_COPIAS_AUTO)) await M.mock.borrarCopiaFull(u, viejo);
        }
      } else if (M.fs && M.fs.setDoc) {
        await M.fs.setDoc(M.fs.doc(db, ROOT, u, 'copias_full', sem), docObj);
        const snap = await M.fs.getDocs(colCopiasFull(u));
        snap.forEach(d => ids.push(d.id));
        ids.sort((a, b) => b.localeCompare(a));
        for (const viejo of ids.slice(MAX_COPIAS_AUTO)) {
          await M.fs.deleteDoc(M.fs.doc(db, ROOT, u, 'copias_full', viejo));
        }
      }
      if (!semOverride) try { localStorage.setItem(COPIA_SEM_KEY, sem); } catch (e) {}
      return { ok: true, semana: sem, total: Math.min(ids.length, MAX_COPIAS_AUTO), borradas: Math.max(0, ids.length - MAX_COPIAS_AUTO) };
    } catch (e) { return { ok: false, motivo: String(e && e.message || e) }; }
  }
  async function copiasFullListar() {
    const u = nube.user && nube.user.uid;
    if (!u || !M) return [];
    try {
      const out = [];
      if (M.mock) {
        if (M.mock.listarCopiasFull) return (await M.mock.listarCopiasFull(u)).slice().sort((a, b) => String(b.semana || b.id || '').localeCompare(String(a.semana || a.id || '')));
        return [];
      }
      if (M.fs && M.fs.getDocs) {
        const snap = await M.fs.getDocs(colCopiasFull(u));
        snap.forEach(d => { const v = d.data() || {}; out.push(Object.assign({ id: d.id }, v)); });
        out.sort((a, b) => String(b.semana || b.id || '').localeCompare(String(a.semana || a.id || '')));
      }
      return out;
    } catch (e) { return []; }
  }
  // [K 15-12] Drenado silencioso de notificaciones recibidas en segundo plano (MacroDroid HTTP POST → usuarios/{uid}/ingesta)
  // Solo corre si el módulo Bolsas está activo (Inés: 0 lecturas, 0 impacto). Borra de ingesta SOLO tras subir a bandeja/items.
  async function drenarIngesta(uid) {
    const u = uid || (nube.user && nube.user.uid);
    if (!u || !M || drenandoIngesta || !modulos().bolsas) return 0;
    drenandoIngesta = true;
    try {
      let docs = [];
      if (M.mock) {
        docs = M.mock.leerIngesta ? (await M.mock.leerIngesta(u)) || [] : [];
      } else if (M.fs && M.fs.getDocs) {
        const snap = await M.fs.getDocs(colIngesta(u));
        snap.forEach(d => { const v = d.data() || {}; docs.push({ id: d.id, raw: v.raw, ts: v.ts }); });
      }
      if (!docs.length) return 0;
      docs.sort((a, b) => (Number(a.ts) || 0) - (Number(b.ts) || 0));
      const ids = [], bnPendKeys = [], modsNuevos = new Set();
      docs.forEach(d => {
        if (d.raw) {
          const yaEstaba = !!(d.id && ingestaYaProcesada(d.id));
          const b = recibirEnBandeja(d.raw, { ingestaId: d.id, tsIngesta: d.ts });
          if (b && b.id) {
            const k = 'bn:' + b.id;
            if (st.pend[k] && !bnPendKeys.includes(k)) bnPendKeys.push(k);
            if (!yaEstaba && b.estado === 'pendiente') modsNuevos.add(String(b.modulo || 'ahorros').toLowerCase());
          }
        }
        if (d.id) ids.push(d.id);
      });
      if (modsNuevos.size) modsNuevos.forEach(m => notificarPropias(m));
      if (bnPendKeys.length) await subir();
      const falloSubida = !!nube.error || bnPendKeys.some(k => !!st.pend[k]);
      if (ids.length && !falloSubida) {
        if (M.mock) {
          if (M.mock.borrarIngesta) await M.mock.borrarIngesta(u, ids);
        } else if (M.fs && M.fs.writeBatch) {
          const b = M.fs.writeBatch(db);
          ids.forEach(id => b.delete(M.fs.doc(db, ROOT, u, 'ingesta', id)));
          await b.commit();
        }
      }
      return ids.length;
    } catch (e) { return 0; }
    finally { drenandoIngesta = false; }
  }
  async function leerNube(uid) {
    if (M.mock) return M.mock.leer(uid);
    const { fs } = M;
    const [p, a] = await Promise.all([fs.getDoc(docPriv(uid)), fs.getDoc(docAj(uid))]);
    let c = null;
    try { const s = await fs.getDoc(docComp()); c = s.exists() ? (s.data().items || {}) : {}; nube.compartidoOk = true; }
    catch (e) { nube.compartidoOk = false; }
    let dp = {}, dc = null;
    try { const s = await fs.getDoc(docDeuPriv(uid)); dp = s.exists() ? (s.data().items || {}) : {}; } catch (e) {}
    try { const s = await fs.getDoc(docDeuComp()); dc = s.exists() ? (s.data().items || {}) : {}; } catch (e) {}
    const imp = {};
    for (const col of Object.keys(IMP_COL)) { try { const s = await fs.getDoc(docImp(uid, col)); imp[col] = s.exists() ? (s.data().items || {}) : {}; } catch (e) {} }
    let bn = {}, ntf = null, avs = null;
    try { const s = await fs.getDoc(docBandeja(uid)); bn = s.exists() ? (s.data().items || {}) : {}; } catch (e) {}
    try { const s = await fs.getDoc(docNotifComp()); ntf = s.exists() ? (s.data().items || {}) : {}; } catch (e) {}
    try { const s = await fs.getDoc(docAvisosComp()); avs = s.exists() ? (s.data().items || {}) : {}; } catch (e) {}
    return { priv: p.exists() ? (p.data().items || {}) : {}, comp: c, aj: a.exists() ? a.data() : null, deuPriv: dp, deuComp: dc, imp, bandeja: bn, notifComp: ntf, avisos: avs };
  }
  function fusionarRemoto(r) {
    let cambio = false;
    // r.revivir (Copiar de producción / Recuperar copia): lo que llega vivo gana a lo que «Vaciar» dejó borrado aunque sea más antiguo
    const rev = (x, l) => (r.revivir && l && l.borrado && !x.borrado) ? Object.assign({}, x, { ts: Math.max(Date.now(), (Number(l.ts) || 0) + 1) }) : x;
    const mezcla = items => Object.values(items || {}).forEach(x0 => {
      if (!x0 || !x0.id) return;
      const l = st.items[x0.id], x = rev(x0, l), revivido = x !== x0;
      if (!l || (Number(x.ts) || 0) > (Number(l.ts) || 0)) { st.items[x.id] = x; if (revivido || r.revivir) st.pend[x.id] = 1; else delete st.pend[x.id]; cambio = true; }
      else if ((Number(l.ts) || 0) > (Number(x.ts) || 0) && !st.pend[x.id]) st.pend[x.id] = 1;
    });
    mezcla(r.priv); if (r.comp) mezcla(r.comp);
    st.deudas ||= {};
    [r.deuPriv, r.deuComp].forEach(items => Object.values(items || {}).forEach(x0 => {
      if (!x0 || !x0.id) return;
      const l = st.deudas[x0.id], x = rev(x0, l), revivido = x !== x0;
      if (!l || (Number(x.ts) || 0) > (Number(l.ts) || 0)) { st.deudas[x.id] = x; if (revivido || r.revivir) st.pend['deu:' + x.id] = 1; else delete st.pend['deu:' + x.id]; cambio = true; }
      else if ((Number(l.ts) || 0) > (Number(x.ts) || 0)) st.pend['deu:' + x.id] = 1;
    }));
    st.imp ||= {};
    Object.keys(IMP_COL).forEach(col => {
      st.imp[col] ||= {};
      Object.values((r.imp || {})[col] || {}).forEach(x0 => {
        if (!x0 || !x0.id) return;
        const l = st.imp[col][x0.id], k = IMP_COL[col] + ':' + x0.id, x = rev(x0, l), revivido = x !== x0;
        if (!l || (Number(x.ts) || 0) > (Number(l.ts) || 0)) { st.imp[col][x.id] = x; if (revivido || r.revivir) st.pend[k] = 1; else delete st.pend[k]; cambio = true; }
        else if ((Number(l.ts) || 0) > (Number(x.ts) || 0)) st.pend[k] = 1;
      });
    });
    st.bandeja ||= {};
    Object.values(r.bandeja || {}).forEach(x0 => {
      if (!x0 || !x0.id) return;
      const l = st.bandeja[x0.id], x = rev(x0, l), revivido = x !== x0;
      if (!l || (Number(x.ts) || 0) > (Number(l.ts) || 0)) { st.bandeja[x.id] = x; if (revivido || r.revivir) st.pend['bn:' + x.id] = 1; else delete st.pend['bn:' + x.id]; cambio = true; }
      else if ((Number(l.ts) || 0) > (Number(x.ts) || 0)) st.pend['bn:' + x.id] = 1;
    });
    st.notifComp ||= {};
    Object.entries(r.notifComp || {}).forEach(([rol, c]) => {
      if (!c || (rol !== 'kike' && rol !== 'ines' && rol !== '_cfg')) return;
      const l = st.notifComp[rol];
      if (!l || (Number(c.ts) || 0) > (Number(l.ts) || 0)) { st.notifComp[rol] = c; delete st.pend['ntf:' + rol]; cambio = true; }
      else if ((Number(l.ts) || 0) > (Number(c.ts) || 0)) st.pend['ntf:' + rol] = 1;
    });
    st.avisos ||= {};
    Object.values(r.avisos || {}).forEach(x0 => {
      if (!x0 || !x0.id) return;
      const l = st.avisos[x0.id];
      if (!l || (Number(x0.ts) || 0) > (Number(l.ts) || 0)) { st.avisos[x0.id] = x0; delete st.pend['av:' + x0.id]; cambio = true; }
      else if ((Number(l.ts) || 0) > (Number(x0.ts) || 0)) st.pend['av:' + x0.id] = 1;
    });
    const remotos = new Set([...Object.keys(r.priv || {}), ...Object.keys(r.comp || {})]);
    Object.keys(st.items).forEach(id => { if (!remotos.has(id) && !st.pend[id]) st.pend[id] = 1; });
    if (r.aj && typeof r.aj.verAvanzado === 'boolean' && (Number(r.aj.ts) || 0) > (Number(st.ajustes.ts) || 0)) { st.ajustes = Object.assign({ verAvanzado: r.aj.verAvanzado, ts: r.aj.ts }, r.aj.modulos && typeof r.aj.modulos === 'object' ? { modulos: r.aj.modulos } : {}); delete st.pend._aj; cambio = true; }
    else if (typeof st.ajustes.verAvanzado === 'boolean' && (!r.aj || (Number(st.ajustes.ts) || 0) > (Number(r.aj.ts) || 0))) st.pend._aj = 1;
    guardar(); if (cambio) emitir();
  }
  let subirProm = null;
  async function subir() {
    if (!nube.user || !M) return;
    if (subiendo && subirProm) { await subirProm; if (!Object.keys(st.pend).length) return; }
    subiendo = true;
    subirProm = (async () => {
    try {
      const uid = nube.user.uid, ids = Object.keys(st.pend);
      // [K 23-12] Agrupar todos los avisos pendientes (p. ej. "Marcar todos como vistos") en 1 solo setDoc para evitar 100+ escrituras en serie y avisos zombis
      const avIds = ids.filter(id => id.startsWith('av:'));
      if (avIds.length && nube.compartidoOk !== false) {
        const loteAv = {}, avMeta = [];
        avIds.forEach(id => {
          const av = (st.avisos || {})[id.slice(3)];
          if (!av) { delete st.pend[id]; return; }
          const avW = Object.assign({ borrado: false }, av);
          loteAv[av.id] = avW;
          avMeta.push({ id, avId: av.id, ts: av.ts, avW });
        });
        if (avMeta.length) {
          if (M.mock) {
            if (M.mock.escribirAviso) { for (const m of avMeta) await M.mock.escribirAviso(m.avW); }
          } else {
            await M.fs.setDoc(docAvisosComp(), { items: loteAv }, { merge: true });
          }
          avMeta.forEach(m => { if (st.avisos[m.avId] && st.avisos[m.avId].ts === m.ts) delete st.pend[m.id]; });
        }
      }
      for (const id of ids) {
        if (id.startsWith('av:')) continue;
        const marca = st.pend[id];
        if (id === '_aj') {
          if (M.mock) await M.mock.escribirAj(uid, st.ajustes); else await M.fs.setDoc(docAj(uid), st.ajustes);
          if (st.pend._aj === marca) delete st.pend._aj; continue;
        }
        if (id.startsWith('bn:')) {
          const x = (st.bandeja || {})[id.slice(3)]; if (!x) { delete st.pend[id]; continue; }
          const xW = Object.assign({ borrado: false }, x);
          if (M.mock) { if (M.mock.escribirBandeja) await M.mock.escribirBandeja(uid, xW); }
          else await M.fs.setDoc(docBandeja(uid), { items: { [x.id]: xW } }, { merge: true });
          if (st.bandeja[x.id] && st.bandeja[x.id].ts === x.ts) delete st.pend[id];
          continue;
        }
        if (id.startsWith('ntf:')) {
          const rol = id.slice(4), c = (st.notifComp || {})[rol]; if (!c) { delete st.pend[id]; continue; }
          if (nube.compartidoOk === false) continue;
          if (M.mock) { if (M.mock.escribirNotif) await M.mock.escribirNotif(rol, c); }
          else await M.fs.setDoc(docNotifComp(), { items: { [rol]: c } }, { merge: true });
          if (st.notifComp[rol] && st.notifComp[rol].ts === c.ts) delete st.pend[id];
          continue;
        }
        if (id.startsWith('av:')) {
          const av = (st.avisos || {})[id.slice(3)]; if (!av) { delete st.pend[id]; continue; }
          if (nube.compartidoOk === false) continue;
          const avW = Object.assign({ borrado: false }, av);
          if (M.mock) { if (M.mock.escribirAviso) await M.mock.escribirAviso(avW); }
          else await M.fs.setDoc(docAvisosComp(), { items: { [av.id]: avW } }, { merge: true });
          if (st.avisos[av.id] && st.avisos[av.id].ts === av.ts) delete st.pend[id];
          continue;
        }
        const colImp = Object.keys(IMP_COL).find(col => id.startsWith(IMP_COL[col] + ':'));
        if (colImp) {
          const x = (st.imp[colImp] || {})[id.slice(IMP_COL[colImp].length + 1)]; if (!x) { delete st.pend[id]; continue; }
          const xW = Object.assign({ borrado: false }, x);
          if (M.mock) { if (M.mock.escribirImp) await M.mock.escribirImp(uid, colImp, xW); }
          else await M.fs.setDoc(docImp(uid, colImp), { items: { [x.id]: xW } }, { merge: true });
          if (st.imp[colImp][x.id] && st.imp[colImp][x.id].ts === x.ts) delete st.pend[id];
          continue;
        }
        if (id.startsWith('deu:')) {
          const d = st.deudas[id.slice(4)]; if (!d) { delete st.pend[id]; continue; }
          if (d.compartido && nube.compartidoOk === false) continue;
          const dW = Object.assign({ borrado: false }, d);
          if (M.mock) { if (M.mock.escribirDeuda) await M.mock.escribirDeuda(uid, dW); }
          else await M.fs.setDoc(d.compartido ? docDeuComp() : docDeuPriv(uid), { items: { [d.id]: dW } }, { merge: true });
          if (st.deudas[d.id] && st.deudas[d.id].ts === d.ts) delete st.pend[id];
          continue;
        }
        const o = st.items[id]; if (!o) { delete st.pend[id]; continue; }
        if (o.compartido && nube.compartidoOk === false) continue;   // reglas aún sin publicar: se queda pendiente
        try {
          const oW = Object.assign({ borrado: false }, o);
          if (M.mock) await M.mock.escribir(uid, oW);
          else {
            const { fs } = M;
            await fs.setDoc(o.compartido ? docComp() : docPriv(uid), { items: { [id]: oW } }, { merge: true });
            if (marca === 'mover') { try { await fs.updateDoc(o.compartido ? docPriv(uid) : docComp(), { ['items.' + id]: fs.deleteField() }); } catch (e) {} }
          }
          if (st.items[id] && st.items[id].ts === o.ts) delete st.pend[id];
        } catch (e) {
          if (o.compartido && /permission/i.test(e && (e.code || e.message) || '')) nube.compartidoOk = false; else throw e;
        }
      }
      nube.error = ''; guardar();
    } catch (e) {
      const sinPerm = /permission/i.test(e && (e.code || e.message) || '');
      nube.error = sinPerm ? 'Sin permiso en la nube para el maestro común.' : (navigator.onLine === false ? '' : 'Sin conexión con la nube; se reintentará.');
    } finally { subiendo = false; subirProm = null; emitir(); }
    })();
    return subirProm;
  }
  function programar() { if (!nube.user) return; clearTimeout(tSubir); tSubir = setTimeout(subir, 800); }
  async function arrancar() {
    if (!(await cargarSdk())) return;
    const alEntrar = async u => {
      if (unsubNotif) { try { unsubNotif(); } catch (e) {} unsubNotif = null; }
      if (unsubAvisos) { try { unsubAvisos(); } catch (e) {} unsubAvisos = null; }
      if (unsubIngesta) { try { unsubIngesta(); } catch (e) {} unsubIngesta = null; }
      nube.user = u ? { uid: u.uid, email: u.email || '' } : null;
      if (!u) { nube.estado = 'sin-cuenta'; emitir(); return; }
      if (u.email) setMiRol(/^lound/i.test(u.email) ? 'kike' : 'ines');
      if (st.uid && st.uid !== u.uid && Object.keys(st.items).length) { nube.estado = 'otra-cuenta'; nube.error = 'Este navegador tiene interlocutores de otra cuenta: no se sincronizan.'; nube.user = null; emitir(); return; }
      st.uid = u.uid; guardar();
      try { fusionarRemoto(await leerNube(u.uid)); nube.estado = 'ok'; await subir(); await drenarIngesta(u.uid); setTimeout(() => { copiaSemanalAuto(false); }, 3500); }
      catch (e) { nube.error = navigator.onLine === false ? '' : 'No se pudo leer el maestro común de la nube.'; }
      // Escucha en tiempo real de canales ntfy y avisos in-app de la pareja (instantáneo entre 2 ventanas)
      if (!M.mock && M.fs && M.fs.onSnapshot) {
        try {
          unsubNotif = M.fs.onSnapshot(docNotifComp(), snap => {
            if (!snap.exists()) return;
            const ntf = snap.data().items || {};
            let cambio = false;
            st.notifComp ||= {};
            Object.entries(ntf).forEach(([rol, c]) => {
              if (!c || (rol !== 'kike' && rol !== 'ines' && rol !== '_cfg')) return;
              const l = st.notifComp[rol];
              if (!l || (Number(c.ts) || 0) > (Number(l.ts) || 0)) { st.notifComp[rol] = c; delete st.pend['ntf:' + rol]; cambio = true; }
            });
            if (cambio) { guardar(); emitir(); }
          }, () => {});
        } catch (e) {}
        try {
          let priAv = true;
          unsubAvisos = M.fs.onSnapshot(docAvisosComp(), snap => {
            if (!snap.exists()) { priAv = false; return; }
            const avs = snap.data().items || {};
            let cambio = false; const nuevos = [];
            st.avisos ||= {};
            const yo = rolActual();
            const cfgYo = notifCfg(yo);
            Object.values(avs).forEach(x0 => {
              if (!x0 || !x0.id) return;
              const l = st.avisos[x0.id];
              if (!l || (Number(x0.ts) || 0) > (Number(l.ts) || 0)) {
                const modAv = String(x0.modulo || 'ahorros').toLowerCase();
                const permite = x0.prueba || !!(cfgYo.apps && cfgYo.apps[modAv] && cfgYo.apps[modAv].compartidas);
                if (!priAv && !l && x0.para === yo && x0.de !== yo && !x0.leido && !x0.borrado && permite) nuevos.push(x0);
                st.avisos[x0.id] = x0; delete st.pend['av:' + x0.id]; cambio = true;
              }
            });
            priAv = false;
            if (cambio) {
              guardar(); emitir();
              nuevos.forEach(av => { try { window.dispatchEvent(new CustomEvent('va-aviso-pareja', { detail: av })); } catch (e) {} });
            }
          }, () => {});
        } catch (e) {}
        if (modulos().bolsas) {
          try {
            unsubIngesta = M.fs.onSnapshot(colIngesta(u.uid), snap => {
              if (!snap.empty) drenarIngesta(u.uid);
            }, () => {});
          } catch (e) {}
        }
      }
      emitir();
    };
    if (M.mock) { M.mock.init(alEntrar); return; }
    M.au.onAuthStateChanged(auth, alEntrar);
  }
  async function entrar() {
    if (!(await cargarSdk()) || M.mock) return;
    const p = new M.au.GoogleAuthProvider();
    try { await M.au.signInWithPopup(auth, p); }
    catch (e) { if (/popup-blocked|operation-not-supported/.test(e && e.code || '')) await M.au.signInWithRedirect(auth, p); else throw e; }
  }
  async function salir() { if (M && M.au) await M.au.signOut(auth); }
  // Solo Test: lee el maestro de PRODUCCIÓN (usuarios/, compartidos/) sin escribir nunca allí.
  async function leerProd() {
    if (!esTest || !nube.user || !M || M.mock) return null;
    const { fs } = M; const uid = nube.user.uid;
    const [p, a] = await Promise.all([fs.getDoc(fs.doc(db, 'usuarios', uid, 'maestros', 'interlocutores')), fs.getDoc(fs.doc(db, 'usuarios', uid, 'meta', 'comun'))]);
    let c = {}; try { const s = await fs.getDoc(fs.doc(db, 'compartidos', 'pareja', 'maestros', 'interlocutores')); c = s.exists() ? (s.data().items || {}) : {}; } catch (e) {}
    let dp = {}, dc = {};
    try { const s = await fs.getDoc(fs.doc(db, 'usuarios', uid, 'maestros', 'deudas')); dp = s.exists() ? (s.data().items || {}) : {}; } catch (e) {}
    try { const s = await fs.getDoc(fs.doc(db, 'compartidos', 'pareja', 'maestros', 'deudas')); dc = s.exists() ? (s.data().items || {}) : {}; } catch (e) {}
    const imp = {};
    for (const col of Object.keys(IMP_COL)) { try { const s = await fs.getDoc(fs.doc(db, 'usuarios', uid, 'imp', col)); imp[col] = s.exists() ? (s.data().items || {}) : {}; } catch (e) {} }
    return { priv: p.exists() ? (p.data().items || {}) : {}, comp: c, aj: a.exists() ? a.data() : null, deuPriv: dp, deuComp: dc, imp };
  }

  // Solo Test: espejo completo desde producción (ddmm interlocutores/deudas + ddvv impuestos + customizing módulos),
  // elevando ts para ganar a lápidas de «Vaciar» y marcando todo como pendiente de subir a la nube de Test.
  function aplicarDesdeProd(p) {
    if (!p || typeof p !== 'object') return { ints: 0, deus: 0, perds: 0, ejers: 0, aj: false };
    const now = Date.now();
    const bump = (x, prev) => Object.assign({}, x, { ts: Math.max(now, (Number(prev && prev.ts) || 0) + 1) });
    const espejoMap = (dest, incomingObj, pref) => {
      const seen = new Set(); let vivos = 0;
      Object.values(incomingObj || {}).forEach(x => {
        if (!x || !x.id) return;
        seen.add(x.id);
        dest[x.id] = bump(x, dest[x.id]);
        st.pend[pref + x.id] = 1;
        if (!x.borrado) vivos++;
      });
      Object.keys(dest).forEach(id => {
        if (!seen.has(id) && dest[id] && !dest[id].borrado) {
          dest[id] = Object.assign({}, dest[id], { borrado: true, ts: Math.max(now, (Number(dest[id].ts) || 0) + 1) });
          st.pend[pref + id] = 1;
        }
      });
      return vivos;
    };
    const allInt = Object.assign({}, p.priv || {}, p.comp || {});
    const ints = espejoMap(st.items, allInt, '');
    st.deudas ||= {};
    const allDeu = Object.assign({}, p.deuPriv || {}, p.deuComp || {});
    const deus = espejoMap(st.deudas, allDeu, 'deu:');
    st.imp ||= { perdidas: {}, ejercicios: {} };
    const perds = espejoMap(st.imp.perdidas ||= {}, (p.imp && p.imp.perdidas) || {}, 'perd:');
    const ejers = espejoMap(st.imp.ejercicios ||= {}, (p.imp && p.imp.ejercicios) || {}, 'ejer:');
    let aj = false;
    if (p.aj && typeof p.aj === 'object') {
      st.ajustes = Object.assign({}, p.aj, { ts: Math.max(now, (Number(st.ajustes && st.ajustes.ts) || 0) + 1) });
      st.pend._aj = 1; aj = true;
    }
    guardar(); programar(); emitir();
    return { ints, deus, perds, ejers, aj };
  }

  // ---------- Cola de órdenes Test (Comunes → Ahorros → Tareas → Inversiones → Recuerdos → Comunes) ----------
  const APPS = ['Ahorros', 'Tareas', 'Inversiones', 'Recuerdos'];
  function colaLeer() { try { const q = JSON.parse(localStorage.getItem(COLA_KEY) || 'null'); return q && Date.now() - q.ts < 15 * 60e3 ? q : null; } catch (e) { return null; } }
  function colaGuardar(q) { try { if (q) localStorage.setItem(COLA_KEY, JSON.stringify(q)); else { localStorage.removeItem(COLA_KEY); localStorage.removeItem(COLA_DATOS_KEY); } } catch (e) {} }
  function colaPedir(cmd, datos) {
    if (datos !== undefined) { try { localStorage.setItem(COLA_DATOS_KEY, JSON.stringify(datos)); } catch (e) { return false; } }
    colaGuardar({ cmd, i: 0, apps: APPS, ts: Date.now(), res: {} });
    location.href = '../' + APPS[0] + '/';
    return true;
  }
  // La llama cada app cuando ya sabe si hay cuenta y ha sincronizado. handlers = {copiar, demo, vaciar, restaurar} → async, devuelven texto.
  async function colaEjecutar(app, handlers) {
    const q = colaLeer(); if (!q || q.apps[q.i] !== app || q.enCurso === app) return false;
    q.enCurso = app; colaGuardar(q);
    let res;
    try {
      const h = handlers && handlers[q.cmd];
      let datos; try { datos = JSON.parse(localStorage.getItem(COLA_DATOS_KEY) || 'null'); } catch (e) {}
      res = h ? (await h(datos)) || 'hecho' : 'no aplica';
    } catch (e) { res = 'error: ' + (e && e.message || e); }
    const q2 = colaLeer() || q; q2.res = Object.assign({}, q2.res, { [app]: res }); q2.i = q.i + 1; delete q2.enCurso; colaGuardar(q2);
    const sig = q2.i < q2.apps.length ? q2.apps[q2.i] : 'Comunes';
    setTimeout(() => { location.href = '../' + sig + '/'; }, 300);
    return true;
  }
  function colaDetalle(txt) {
    const q = colaLeer(); if (!q) return;
    q.detalle = String(txt || '');
    colaGuardar(q);
    const el = document.getElementById('vaColaDet');
    if (el) el.textContent = q.detalle;
  }
  const colaActiva = app => { const q = colaLeer(); return !!(q && q.apps[q.i] === app); };

  // ---------- Diálogos propios (sustituyen prompt/confirm/alert del navegador) [K 08-12, F9] ----------
  // dlg({titulo, texto, campo:{valor, placeholder}, ok, cancelar, peligro, soloOk}) → Promise: texto (con campo), true, o null si cancela
  function dlg(o) {
    o = o || {};
    return new Promise(res => {
      if (!document.getElementById('vaDlgSt')) {
        const s = document.createElement('style'); s.id = 'vaDlgSt';
        s.textContent = `#vaDlg{position:fixed;inset:0;background:rgba(12,24,42,.52);z-index:1200;display:flex;align-items:center;justify-content:center;padding:18px}
#vaDlg .h{background:#fff;width:100%;max-width:420px;max-height:88vh;overflow:auto;border-radius:16px;padding:16px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#172233;box-shadow:0 10px 40px rgba(0,0,0,.25)}
#vaDlg .t{font-weight:700;font-size:16px;color:#0c3a6d;margin-bottom:6px}#vaDlg .x{font-size:14px;line-height:1.45;color:#3b4a5e;white-space:pre-line}
#vaDlg input,#vaDlg select{width:100%;box-sizing:border-box;margin-top:10px;padding:11px 12px;border:1px solid #cfd8e3;border-radius:10px;font-size:15px;background:#fff;color:#172233}
#vaDlg .slbl{display:block;font-size:12.5px;color:#68778d;margin-top:10px;margin-bottom:-6px}
#vaDlg .bs{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:14px}#vaDlg button{border:0;border-radius:10px;padding:10px 14px;font-size:14px;font-weight:700;cursor:pointer}
#vaDlg .no{background:#eef2f7;color:#0c3a6d}#vaDlg .si{background:#0c3a6d;color:#fff}#vaDlg .si.red{background:#c0392b}
#vaDlg .cbox{margin-top:12px}#vaDlg .cchips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
#vaDlg .cchip{display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:99px;background:#e6effa;color:#0c3a6d;font-size:13px;font-weight:600}
#vaDlg .cchip.her{background:#eef2f7;color:#5a6a80;font-weight:500}
#vaDlg .cchip button{padding:0 2px;background:none;color:#0c3a6d;font-size:13px;line-height:1;border-radius:4px}
#vaDlg .crow{display:flex;gap:6px;margin-top:8px}#vaDlg .crow input{margin-top:0;flex:1;padding:9px 10px;font-size:14px}#vaDlg .crow button{padding:8px 13px;flex:none;background:#e4eaf2;color:#0c3a6d}`;
        document.head.appendChild(s);
      }
      const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      const bg = document.createElement('div'); bg.id = 'vaDlg';
      const hasCaracs = !!(o.caracs && typeof o.caracs === 'object');
      const hasBtns = Array.isArray(o.botones) && o.botones.length > 0;
      const btnsHtml = hasBtns
        ? o.botones.map(b => `<button type="button" class="${esc(b.clase || 'no')}" data-btn-id="${esc(b.id)}">${esc(b.texto || '')}</button>`).join('')
        : `${o.soloOk ? '' : `<button type="button" class="no">${esc(o.cancelar || 'Cancelar')}</button>`}<button type="button" class="si${o.peligro ? ' red' : ''}">${esc(o.ok || 'Aceptar')}</button>`;
      bg.innerHTML = `<div class="h" role="dialog" aria-modal="true">${o.titulo ? `<div class="t">${esc(o.titulo)}</div>` : ''}${o.texto ? `<div class="x">${esc(o.texto)}</div>` : ''}
        ${o.campo ? `<input type="text" value="${esc(o.campo.valor || '')}" placeholder="${esc(o.campo.placeholder || '')}">` : ''}
        ${o.select ? `${o.select.label ? `<label class="slbl">${esc(o.select.label)}</label>` : ''}<select data-sel>${(o.select.opciones || []).map(op => `<option value="${esc(op.value)}"${op.value === o.select.valor ? ' selected' : ''}>${esc(op.label)}</option>`).join('')}</select>` : ''}
        ${o.check ? `<label style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:14px;cursor:pointer"><input type="checkbox" data-chk style="width:18px;height:18px;margin:0"${o.check.valor ? ' checked' : ''}>${esc(o.check.texto || '')}</label>` : ''}
        ${hasCaracs ? `<div class="cbox"><label class="slbl" style="margin-top:0;margin-bottom:0">${esc(o.caracs.label || 'Características opcionales')}</label><div class="cchips" data-carac-chips></div><div class="crow"><input type="text" data-carac-inp placeholder="${esc(o.caracs.placeholder || 'Ej. Ubicación…')}" autocomplete="off"><button type="button" data-carac-add title="Añadir característica">+</button></div></div>` : ''}
        <div class="bs">${btnsHtml}</div></div>`;
      document.body.appendChild(bg);
      unificarSelects(bg);
      const inp = bg.querySelector('input[type=text]:not(.va-mc-sel-inp):not([data-carac-inp])');
      const fin = v => { bg.remove(); document.removeEventListener('keydown', kd, true); res(v); };
      const chk = bg.querySelector('[data-chk]');
      const sel = bg.querySelector('[data-sel]');
      const cList = [];
      const cHer = hasCaracs && Array.isArray(o.caracs.heredadas) ? o.caracs.heredadas.map(x => String(x || '').trim()).filter(Boolean) : [];
      const addCarac = raw => {
        String(raw || '').split(/[,;]/).forEach(part => {
          const s = part.trim().slice(0, 40);
          if (!s) return;
          if (cList.some(x => x.toLowerCase() === s.toLowerCase())) return;
          if (cHer.some(x => x.toLowerCase() === s.toLowerCase())) return;
          if (cList.length < 12) cList.push(s);
        });
      };
      if (hasCaracs) {
        (o.caracs.valores || []).forEach(addCarac);
        const chipsBox = bg.querySelector('[data-carac-chips]');
        const cInp = bg.querySelector('[data-carac-inp]');
        const cAdd = bg.querySelector('[data-carac-add]');
        const renderChips = () => {
          chipsBox.innerHTML =
            cHer.map(x => `<span class="cchip her" title="Heredada de la lista">${esc(x)}</span>`).join('') +
            cList.map((x, i) => `<span class="cchip">${esc(x)}<button type="button" data-carac-del="${i}" aria-label="Quitar ${esc(x)}">✕</button></span>`).join('');
          chipsBox.querySelectorAll('[data-carac-del]').forEach(b => b.onclick = () => { cList.splice(Number(b.dataset.caracDel), 1); renderChips(); });
        };
        const commitCarac = () => { if (!cInp.value.trim()) return; addCarac(cInp.value); cInp.value = ''; renderChips(); cInp.focus(); };
        cAdd.onclick = commitCarac;
        cInp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); commitCarac(); } });
        renderChips();
      }
      const ok = () => {
        if (hasCaracs) { const cInp = bg.querySelector('[data-carac-inp]'); if (cInp && cInp.value.trim()) addCarac(cInp.value); }
        if (inp) {
          const v = inp.value.trim(); if (!v) { inp.focus(); return; }
          if (chk || sel || hasCaracs) fin(Object.assign({ texto: v }, chk ? { check: chk.checked } : {}, sel ? { select: sel.value } : {}, hasCaracs ? { caracs: cList.slice() } : {}));
          else fin(v);
        } else if (chk || sel || hasCaracs) {
          fin(Object.assign({}, chk ? { check: chk.checked } : {}, sel ? { select: sel.value } : {}, hasCaracs ? { caracs: cList.slice() } : {}));
        } else fin(true);
      };
      const kd = e => {
        if (e.key === 'Escape') {
          const mcOpen = document.querySelector('.va-mc:not([hidden])');
          if (mcOpen) { e.preventDefault(); e.stopPropagation(); mcOpen.hidden = true; return; }
          e.preventDefault(); fin(o.soloOk ? true : null);
        } else if (e.key === 'Enter' && !hasBtns) {
          if (document.activeElement && document.activeElement.hasAttribute('data-carac-inp')) return;
          e.preventDefault(); ok();
        }
      };
      document.addEventListener('keydown', kd, true);
      if (hasBtns) {
        bg.querySelectorAll('[data-btn-id]').forEach(b => b.onclick = () => fin(b.dataset.btnId));
      } else {
        bg.querySelector('.si').onclick = ok;
        const no = bg.querySelector('.no'); if (no) no.onclick = () => fin(null);
      }
      bg.addEventListener('click', e => { if (e.target === bg && !o.soloOk) fin(null); });
      setTimeout(() => (inp || bg.querySelector('.si') || bg.querySelector('[data-btn-id]'))?.focus(), 30);
    });
  }


  // ---------- Editor ÚNICO de interlocutor (regla global 4 [K 08-12]): lo usan Comunes, Inversiones (plataformas) y quien cree uno ----------
  // editarInterlocutor(x | null, {roles:['plataforma'], nombre}) → Promise<id | null>. Cambiar aquí = cambia en todas las apps.
  function editarInterlocutor(x, o) {
    o = o || {};
    return new Promise(res => {
      if (x && x.sistema) { dlg({ texto: 'Kike e Inés son fijos: no se editan.', soloOk: true, ok: 'Vale' }).then(() => res(null)); return; }
      if (!document.getElementById('vaIntSt')) {
        const s = document.createElement('style'); s.id = 'vaIntSt';
        s.textContent = `#vaInt{position:fixed;inset:0;background:rgba(12,24,42,.52);z-index:1150;display:flex;align-items:flex-end;justify-content:center}
#vaInt .m{background:#fff;width:100%;max-width:560px;border-radius:18px 18px 0 0;padding:16px 16px calc(22px + env(safe-area-inset-bottom));max-height:92vh;overflow:auto;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#172233}
#vaInt .hd{display:flex;align-items:center;justify-content:space-between;margin-bottom:4px}#vaInt .hd b{font-size:17px;color:#0c3a6d}
#vaInt .hd button{border:0;background:#eef2f7;border-radius:50%;width:32px;height:32px;font-size:15px;color:#0c3a6d;cursor:pointer}
#vaInt label.f{display:block;font-size:.8rem;color:#68778d;margin:10px 0 4px}#vaInt input[type=text],#vaInt select{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #cfd8e3;border-radius:10px;font-size:15px;background:#fff}
#vaInt .chk{display:flex;align-items:center;gap:10px;font-weight:600;cursor:pointer;margin:0}#vaInt .chk input{width:20px;height:20px;accent-color:#0c3a6d}
#vaInt .roles{display:flex;gap:14px;flex-wrap:wrap}#vaInt .sm{font-size:.8rem;color:#68778d;margin-top:8px}
#vaInt .b{width:100%;border:0;border-radius:11px;padding:12px;font-size:14px;font-weight:700;cursor:pointer;margin-top:12px}#vaInt .b.pri{background:#0c3a6d;color:#fff}#vaInt .b.red{background:#fdecea;color:#c0392b}#vaInt [hidden]{display:none!important}`;
        document.head.appendChild(s);
      }
      const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      const rolesIni = x ? (x.roles || []) : (o.roles || []);
      const uso = x ? enUso(x.id) : [];
      const enComunes = /\/Comunes\//i.test(location.pathname);
      const navBtns = [];
      if (x && !x.sistema) {
        if (!enComunes) navBtns.push({ lbl: '⚙️ Ver en Comunes', url: '../Comunes/#int=' + encodeURIComponent(x.id) });
        else {
          if ((x.roles || []).includes('plataforma')) navBtns.push({ lbl: '📈 Ver en Inversiones', url: '../Inversiones/#tab=operaciones&cuenta=' + encodeURIComponent(x.id) });
          if (deudas().some(d => d.interlocutorId === x.id)) navBtns.push({ lbl: '🤝 Ver en Deudas', url: '../Deudas/#int=' + encodeURIComponent(x.id) });
        }
      }
      const bg = document.createElement('div'); bg.id = 'vaInt';
      bg.innerHTML = `<div class="m" role="dialog" aria-modal="true"><div class="hd"><b>${esc(x ? x.nombre : 'Nuevo interlocutor')}</b><button type="button" data-x>✕</button></div>
        <label class="f">Nombre</label><input type="text" data-k="nombre" maxlength="80" autocomplete="off" value="${esc(x ? x.nombre : (o.nombre || ''))}">
        <label class="f">Roles</label><div class="roles">${['plataforma', 'acreedor', 'deudor', 'cuenta'].map(r => `<label class="chk"><input type="checkbox" data-rol="${r}"${rolesIni.includes(r) ? ' checked' : ''}>${{ plataforma: 'Plataforma', acreedor: 'Acreedor', deudor: 'Deudor', cuenta: 'Bolsa / Cuenta' }[r]}</label>`).join('')}</div>
        <div data-plat><label class="f">Fiscalidad</label><select data-k="fisc"><option value="blanco">Blanco</option><option value="negro">Negro</option></select>
          <label class="f">Divisa</label><select data-k="div"><option>EUR</option><option>USD</option><option>GBP</option><option>CHF</option></select>
          <div style="margin-top:10px;padding:10px;border:1px solid #e3e9f1;border-radius:10px;background:#f7fafe">
            <label class="chk"><input type="checkbox" data-k="w8Activo"${(x && x.w8ben && x.w8ben.activo) ? ' checked' : ''}>W-8BEN activo (retención EE. UU. 15 % en vez de 30 %)</label>
            <div data-w8-dates style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px"${(x && x.w8ben && x.w8ben.activo) ? '' : ' hidden'}>
              <div><label class="f" style="margin-top:0">Fecha de alta</label><input type="date" data-k="w8Desde" value="${esc((x && x.w8ben && x.w8ben.desde) || '')}" style="width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #cfd8e3;border-radius:10px;font-size:14px;background:#fff"></div>
              <div><label class="f" style="margin-top:0">Caducidad</label><input type="date" data-k="w8Hasta" value="${esc((x && x.w8ben && x.w8ben.hasta) || '')}" style="width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #cfd8e3;border-radius:10px;font-size:14px;background:#fff"></div>
            </div>
            <div class="sm" style="margin-top:6px">El W-8BEN se presenta por bróker y caduca el 31 de diciembre del 3.er año tras la firma.</div>
          </div></div>
        <div data-cta style="margin-top:10px"><label class="chk"><input type="checkbox" data-k="exentoIrpf"${(x ? x.exentoIrpf : o.exentoIrpf) ? ' checked' : ''}>Exento de IRPF (p. ej. Cobee · nómina en especie, sin saldo líquido en Patrimonio)</label></div>
        <label class="chk" style="margin-top:12px"><input type="checkbox" data-k="comp"${(x ? x.compartido : o.compartido) ? ' checked' : ''}>Compartido (lo ve también tu pareja)</label>
        <div class="sm">${uso.length ? 'En uso en este navegador: ' + esc(uso.join(' · ')) + ' (no se puede borrar).' : ''}</div>
        ${x ? `<label class="f">Fusionar con (este desaparece y su nombre queda como alias de aquel; para juntar duplicados)</label><select data-k="fus"><option value="">— no fusionar —</option>${lista().filter(y => y.id !== x.id && !y.sistema).map(y => `<option value="${esc(y.id)}">${esc(y.nombre)}</option>`).join('')}</select>` : ''}
        <button type="button" class="b pri" data-ok>${o.volver ? 'Guardar y volver' : 'Guardar'}</button>${navBtns.map((nb, i) => `<button type="button" class="b" style="background:#eef2f7;color:#0c3a6d" data-nav="${i}">${esc(nb.lbl)}</button>`).join('')}${x && !uso.length ? '<button type="button" class="b red" data-del>Borrar</button>' : ''}</div>`;
      document.body.appendChild(bg);
      bg.querySelectorAll('[data-nav]').forEach(b => { b.onclick = () => { const u = navBtns[+b.dataset.nav].url; bg.remove(); location.href = u; }; });
      const q = s => bg.querySelector(s);
      q('[data-k="fisc"]').value = (x && x.fiscalidad) || 'blanco'; q('[data-k="div"]').value = (x && x.divisa) || 'EUR';
      unificarSelects(bg);
      const platVis = () => {
        q('[data-plat]').hidden = !q('[data-rol="plataforma"]').checked;
        if (q('[data-cta]')) q('[data-cta]').hidden = !q('[data-rol="cuenta"]').checked;
      };
      bg.querySelectorAll('[data-rol]').forEach(c => { c.onchange = platVis; }); platVis();
      const w8Chk = q('[data-k="w8Activo"]'), w8Dates = q('[data-w8-dates]'), w8Desde = q('[data-k="w8Desde"]'), w8Hasta = q('[data-k="w8Hasta"]');
      if (w8Chk && w8Dates) w8Chk.onchange = () => { w8Dates.hidden = !w8Chk.checked; };
      if (w8Desde && w8Hasta) w8Desde.onchange = () => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(w8Desde.value) && !w8Hasta.value) {
          w8Hasta.value = (Number(w8Desde.value.slice(0, 4)) + 3) + '-12-31';
        }
      };
      const fin = v => { bg.remove(); res(v); };
      q('[data-x]').onclick = () => fin(null);
      bg.addEventListener('click', e => { if (e.target === bg) fin(null); });
      q('[data-ok]').onclick = () => {
        const nombre = q('[data-k="nombre"]').value.trim(); if (!nombre) { q('[data-k="nombre"]').focus(); return; }
        const roles = [...bg.querySelectorAll('[data-rol]:checked')].map(c => c.dataset.rol);
        if (!roles.length) { dlg({ texto: 'Marca al menos un rol.', soloOk: true, ok: 'Vale' }); return; }
        const otro = buscarPorNombre(nombre); if (otro && (!x || otro.id !== x.id)) { dlg({ texto: 'Ya existe «' + otro.nombre + '».', soloOk: true, ok: 'Vale' }); return; }
        const fus = q('[data-k="fus"]'); if (x && fus && fus.value) { fusionar(x.id, fus.value); fin(fus.value); return; }
        const w8Obj = (roles.includes('plataforma') && w8Chk && w8Chk.checked)
          ? { activo: true, ...(w8Desde && w8Desde.value ? { desde: w8Desde.value } : {}), ...(w8Hasta && w8Hasta.value ? { hasta: w8Hasta.value } : {}) }
          : null;
        const g = upsert(Object.assign({}, x || {}, { id: x ? x.id : (o.id || undefined), nombre, roles, compartido: q('[data-k="comp"]').checked, fiscalidad: q('[data-k="fisc"]').value, divisa: q('[data-k="div"]').value, w8ben: w8Obj, exentoIrpf: roles.includes('cuenta') && !!(q('[data-k="exentoIrpf"]') && q('[data-k="exentoIrpf"]').checked) }));
        fin(g ? g.id : null);
      };
      const del = q('[data-del]');
      if (del) del.onclick = () => dlg({ titulo: 'Borrar interlocutor', texto: '¿Borrar «' + x.nombre + '»?', ok: 'Borrar', peligro: true }).then(si => { if (si) fin(borrar(x.id) ? x.id : null); });
      setTimeout(() => q('[data-k="nombre"]').focus(), 30);
    });
  }

  // ---------- Matchcode común ÚNICO (regla transversal [K 13-12 / 14-12]): todos los desplegables de VidaAdulta pasan por aquí ----------
  // Modos: texto libre (defecto), selector de objeto filtrable (cfg.objeto = true), o lista cerrada sin teclado (cfg.soloElegir = true).
  function matchcode(inp, cfg) {
    if (!inp || inp._vaMc) return inp && inp._vaMcApi || null;
    cfg = cfg || {};
    inp._vaMc = true;
    inp.removeAttribute('list');
    inp.classList.add('va-mc-inp');
    if (cfg.soloElegir) { inp.readOnly = true; inp.style.cursor = 'pointer'; }
    if (!document.getElementById('vaMcSt')) {
      const s = document.createElement('style'); s.id = 'vaMcSt';
      s.textContent = `.va-mc-inp{padding-right:26px!important;text-overflow:ellipsis;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%2368778d' d='M2.2 4.1 6 7.9l3.8-3.8.9.9L6 9.7 1.3 5z'/%3E%3C/svg%3E")!important;background-repeat:no-repeat!important;background-position:right 8px center!important;background-size:11px 11px!important}
.va-mc-inp:disabled{opacity:.65;cursor:default}
.va-mc{position:fixed;z-index:1400;background:#fff;border:1px solid #cfd8e3;border-radius:12px;box-shadow:0 8px 28px rgba(12,24,42,.22);max-height:240px;overflow-y:auto;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
.va-mc[hidden]{display:none}
.va-mc button{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;text-align:left;border:0;background:transparent;padding:10px 12px;font-size:14.5px;color:#172233;cursor:pointer;border-bottom:1px solid #eef2f7}
.va-mc button:last-child{border-bottom:0}
.va-mc button:hover,.va-mc button:active{background:#f0f5fc}
.va-mc button.on{background:#e9f1fc;color:#0c3a6d;font-weight:700}
.va-mc button.va-mc-ind{padding-left:24px;font-size:13.5px;color:#3b4a5e}
.va-mc button .va-mc-sub{font-size:11.5px;color:#68778d;font-weight:500;flex:none}
.va-mc button.va-mc-new{color:#0c3a6d;font-weight:700;background:#f5f8fd;justify-content:flex-start}
.va-mc button.va-mc-new:hover{background:#e6effa}`;
      document.head.appendChild(s);
    }
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const host = inp.closest('dialog') || document.body;
    if (inp.id) { const old = document.querySelector('.va-mc[data-mc-for="' + inp.id + '"]'); if (old) old.remove(); }
    const box = document.createElement('div');
    box.className = 'va-mc'; box.hidden = true;
    if (inp.id) box.dataset.mcFor = inp.id;
    host.appendChild(box);
    let escribiendo = false, interno = false, abiertoTs = 0, pickLock = 0;
    const getItems = () => (cfg.getItems ? cfg.getItems() : []) || [];
    const getVal = () => cfg.objeto ? String(inp.dataset.val ?? '') : String(inp.value ?? '');
    const setVal = id => {
      const sid = String(id ?? '');
      const items = getItems();
      const it = items.find(x => String(x.id ?? '') === sid);
      if (cfg.objeto) {
        if (it) { inp.dataset.val = String(it.id ?? ''); inp.value = it.nombre; }
        else if (sid === '' && items.some(x => String(x.id ?? '') === '')) {
          const v0 = items.find(x => String(x.id ?? '') === '');
          inp.dataset.val = ''; inp.value = v0 ? v0.nombre : '';
        } else {
          inp.dataset.val = ''; inp.value = '';
        }
      } else if (it) {
        inp.value = it.nombre;
      }
      escribiendo = false;
      return it || null;
    };
    const posicionar = () => {
      const r = inp.getBoundingClientRect();
      const w = Math.min(window.innerWidth - 16, Math.max(180, r.width));
      box.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
      box.style.width = w + 'px';
      const abajo = window.innerHeight - r.bottom - 10;
      if (abajo >= 120 || abajo >= r.top) {
        box.style.top = (r.bottom + 4) + 'px';
        box.style.bottom = '';
        box.style.maxHeight = Math.min(240, Math.max(110, abajo)) + 'px';
      } else {
        box.style.top = '';
        box.style.bottom = (window.innerHeight - r.top + 4) + 'px';
        box.style.maxHeight = Math.min(240, Math.max(110, r.top - 10)) + 'px';
      }
    };
    const cerrar = () => { box.hidden = true; };
    const pintar = (mostrarTodos) => {
      if (inp.disabled) { cerrar(); return; }
      const q = (inp.value || '').trim();
      const qn = norm(q);
      const todosIt = getItems();
      const filtrar = !cfg.soloElegir && !mostrarTodos && escribiendo && qn;
      const vis = filtrar ? todosIt.filter(x => norm(x.busqueda || x.nombre).includes(qn)) : todosIt;
      const exacto = qn && todosIt.some(x => norm(x.nombre) === qn);
      const lblBase = typeof cfg.labelNuevo === 'function' ? cfg.labelNuevo() : (cfg.labelNuevo || '+ Crear nuevo…');
      const lblNew = (!cfg.soloElegir && escribiendo && q && !exacto) ? `+ Crear «${q}»…` : lblBase;
      const curVal = cfg.objeto ? String(inp.dataset.val ?? '') : null;
      const mostrarCrear = cfg.onCreate && (typeof cfg.mostrarCrear === 'function' ? cfg.mostrarCrear() : cfg.mostrarCrear !== false);
      box.innerHTML = vis.slice(0, 80).map((x, i) => {
        const isSel = cfg.objeto ? (String(x.id ?? '') === curVal) : (qn && norm(x.nombre) === qn);
        const cls = [isSel ? 'on' : '', x.indent ? 'va-mc-ind' : ''].filter(Boolean).join(' ');
        const sub = x.sub ? `<span class="va-mc-sub">${esc(x.sub)}</span>` : '';
        return `<button type="button"${cls ? ` class="${cls}"` : ''} data-mc-i="${i}"><span>${esc(x.etiqueta || x.nombre)}</span>${sub}</button>`;
      }).join('') + (mostrarCrear ? `<button type="button" class="va-mc-new" data-mc-new>${esc(lblNew)}</button>` : '');
      box.querySelectorAll('[data-mc-i]').forEach(b => {
        const elegir = ev => {
          ev.preventDefault();
          ev.stopPropagation();
          const ahora = Date.now();
          if (ahora - pickLock < 120) return;
          pickLock = ahora;
          const it = vis[+b.dataset.mcI];
          if (it) {
            const cambio = cfg.objeto ? (String(inp.dataset.val ?? '') !== String(it.id ?? '')) : (inp.value !== it.nombre);
            if (cfg.objeto) inp.dataset.val = String(it.id ?? '');
            inp.value = it.nombre;
            escribiendo = false;
            cerrar();
            interno = true;
            try {
              if (cambio) {
                inp.dispatchEvent(new Event('input', { bubbles: true }));
                inp.dispatchEvent(new Event('change', { bubbles: true }));
              }
              if (cfg.onSelect) cfg.onSelect(it);
            } finally { interno = false; }
            try { inp.blur(); } catch (e) {}
          }
        };
        b.onmousedown = elegir;
        b.onclick = elegir;
      });
      const bNew = box.querySelector('[data-mc-new]');
      if (bNew) {
        const crear = ev => {
          ev.preventDefault();
          ev.stopPropagation();
          const ahora = Date.now();
          if (ahora - pickLock < 120) return;
          pickLock = ahora;
          const txt = escribiendo ? (inp.value || '').trim() : '';
          escribiendo = false;
          cerrar();
          try { inp.blur(); } catch (e) {}
          if (cfg.onCreate) cfg.onCreate(txt);
        };
        bNew.onmousedown = crear;
        bNew.onclick = crear;
      }
      posicionar();
      box.hidden = false;
    };
    const abrir = () => {
      if (inp.disabled) return;
      // Cerrar cualquier otro matchcode abierto antes de abrir este
      document.querySelectorAll('.va-mc:not([hidden])').forEach(o => { if (o !== box) o.hidden = true; });
      escribiendo = false;
      abiertoTs = Date.now();
      pintar(true);
    };
    inp.addEventListener('focus', () => { if (box.hidden) abrir(); });
    inp.addEventListener('click', ev => {
      ev.stopPropagation();
      if (!box.hidden && Date.now() - abiertoTs > 220) {
        cerrar();
        try { inp.blur(); } catch (e) {}
      } else if (box.hidden) {
        abrir();
      }
    });
    inp.addEventListener('input', () => {
      if (interno || cfg.soloElegir) return;
      escribiendo = true;
      pintar(false);
    });
    inp.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !box.hidden) { ev.stopPropagation(); cerrar(); } });
    inp.addEventListener('blur', () => setTimeout(() => {
      if (box.contains(document.activeElement)) return;
      cerrar();
      if (cfg.objeto && escribiendo) {
        const qn = norm(inp.value || '');
        const items = getItems();
        const match = qn ? items.find(x => norm(x.nombre) === qn) : null;
        if (match) {
          inp.dataset.val = String(match.id ?? '');
          inp.value = match.nombre;
          if (cfg.onSelect) cfg.onSelect(match);
        } else {
          setVal(inp.dataset.val ?? '');
        }
        escribiendo = false;
      }
    }, 120));
    const destroy = () => {
      box.remove();
      document.removeEventListener('mousedown', onDocDown, true);
      window.removeEventListener('resize', onWinMove);
      window.removeEventListener('scroll', onWinMove, true);
    };
    const onWinMove = () => {
      if (!document.contains(inp)) { destroy(); return; }
      if (!box.hidden) posicionar();
    };
    const onDocDown = ev => {
      if (!document.contains(inp)) { destroy(); return; }
      if (!box.hidden && ev.target !== inp && !box.contains(ev.target)) cerrar();
    };
    document.addEventListener('mousedown', onDocDown, true);
    window.addEventListener('resize', onWinMove);
    window.addEventListener('scroll', onWinMove, true);
    const api = { pintar, cerrar, getVal, setVal, destroy, el: box };
    inp._vaMcApi = api;
    return api;
  }

  // Envuelve cualquier <select> con la MISMA función matchcode() (cero <select> nativos visibles, 100 % compatible con .value/.onchange)
  function unificarSelect(sel) {
    if (!sel || sel.tagName !== 'SELECT' || sel._vaMcSel || sel.dataset.noMc) return sel && sel._vaMcInp || null;
    sel._vaMcSel = true;
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.autocomplete = 'off';
    inp.className = (sel.className ? sel.className + ' ' : '') + 'va-mc-sel-inp';
    if (sel.id) inp.dataset.mcSrc = sel.id;
    if (sel.getAttribute('aria-label')) inp.setAttribute('aria-label', sel.getAttribute('aria-label'));
    if (sel.title) inp.title = sel.title;
    if (sel.style.cssText) inp.style.cssText = sel.style.cssText;
    inp.disabled = sel.disabled;
    inp.hidden = sel.hidden;
    sel.style.display = 'none';
    sel.insertAdjacentElement('afterend', inp);
    const leerOps = () => [...sel.options].filter(o => !o.hidden).map(o => ({ id: o.value, nombre: o.textContent.trim() }));
    const syncDesdeSel = () => {
      inp.disabled = sel.disabled;
      inp.hidden = sel.hidden;
      const op = sel.options[sel.selectedIndex] || [...sel.options].find(o => o.value === sel.value);
      inp.dataset.val = sel.value;
      inp.value = op ? op.textContent.trim() : '';
    };
    const protoDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    if (protoDesc && protoDesc.set) {
      Object.defineProperty(sel, 'value', {
        configurable: true,
        get() { return protoDesc.get.call(this); },
        set(v) { protoDesc.set.call(this, v); syncDesdeSel(); }
      });
    }
    const api = matchcode(inp, {
      objeto: true,
      soloElegir: true,
      getItems: leerOps,
      onSelect: it => {
        if (protoDesc && protoDesc.set) protoDesc.set.call(sel, it.id); else sel.value = it.id;
        syncDesdeSel();
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    if (sel.id && api && api.el) api.el.dataset.mcFor = sel.id;
    sel.addEventListener('change', syncDesdeSel);
    new MutationObserver(syncDesdeSel).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'selected'] });
    syncDesdeSel();
    sel._vaMcInp = inp;
    sel._vaMcApi = api;
    return inp;
  }
  function unificarSelects(root) {
    const r = root || document;
    r.querySelectorAll('select').forEach(s => { if (!s._vaMcSel && !s.dataset.noMc) unificarSelect(s); });
  }

  // ---------- Pop-up de otro módulo (regla global 4): se carga esa app oculta en un marco con #editar=… y solo se ve su hoja ----------
  // abrirEnModulo('Ahorros', 'editar=<id>', alCerrar). La app destino llama a embebido('#suHoja') y avisa al cerrarla.
  function abrirEnModulo(app, hash, alCerrar) {
    const fr = document.createElement('iframe');
    fr.src = '../' + app + '/#' + hash; fr.title = 'Editar';
    fr.setAttribute('allowtransparency', 'true');
    fr.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:1250;background:transparent;color-scheme:normal';
    const fin = ev => {
      if (ev.source !== fr.contentWindow || !ev.data) return;
      if (ev.data.va === 'ir-ahorros') {
        window.removeEventListener('message', fin);
        fr.remove();
        location.href = '../Ahorros/#fecha=' + encodeURIComponent(ev.data.fecha || '') + (ev.data.id ? '&mov=' + encodeURIComponent(ev.data.id) : '');
        return;
      }
      if (ev.data.va === 'ir-modulo' && ev.data.url) {
        window.removeEventListener('message', fin);
        fr.remove();
        location.href = ev.data.url;
        return;
      }
      if (ev.data.va !== 'edit-cerrado') return;
      window.removeEventListener('message', fin);
      fr.style.visibility = 'hidden'; fr.style.pointerEvents = 'none';
      try { if (alCerrar) alCerrar(ev.data); } catch (e) {}
      setTimeout(() => { fr.remove(); try { if (alCerrar) alCerrar({ tarde: true }); } catch (e) {} }, 6000);   // deja unos segundos para subir a la nube
    };
    window.addEventListener('message', fin);
    document.body.appendChild(fr);
    return fr;
  }
  const esEmbebido = () => document.documentElement.classList.contains('va-emb');
  function embebido(sel, error) {
    if (!esEmbebido()) return false;
    const avisa = extra => { try { parent.postMessage(Object.assign({ va: 'edit-cerrado' }, extra || {}), location.origin); } catch (e) {} };
    if (error) { avisa({ error }); return true; }
    const el = document.querySelector(sel); if (!el) { avisa({ error: 'sin-hoja' }); return true; }
    new MutationObserver(() => { if (el.hidden) avisa(); }).observe(el, { attributes: true, attributeFilter: ['hidden'] });
    return true;
  }

  // ---------- Reproductor de vídeo unificado VidaAdulta [K 29-12] ----------
  // Todos los <video> de cualquier app pasan por aquí: sin menú 3 puntitos ni fullscreen nativo de Chrome (sin cartel kiuks.github.io),
  // ocultando el icono [ ] gris nativo, permitiendo Cast/TV (sin noremoteplayback) y con ⛶ + doble clic.
  // En vídeos de Inicio (fullscreen:true), entra en Fullscreen API real (oculta barra navegación Android) y auto-oculta ⤡ tras 2,5 s.
  function asegurarEstiloVideo() {
    if (typeof document === 'undefined' || !document.head || document.getElementById('vaVidCss')) return;
    const st = document.createElement('style');
    st.id = 'vaVidCss';
    st.textContent = 'video[controlsList*="nofullscreen"]::-webkit-media-controls-fullscreen-button{display:none!important}'
      + '.hv-exit-fs{transition:opacity .35s ease}'
      + '.hv-fs-idle .hv-exit-fs{opacity:0!important;pointer-events:none!important}';
    document.head.appendChild(st);
  }
  function videoHtml(opts) {
    asegurarEstiloVideo();
    opts = opts || {};
    const escAttr = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const attrs = [
      opts.id ? `id="${escAttr(opts.id)}"` : '',
      opts.cls ? `class="${escAttr(opts.cls)}"` : '',
      opts.controls === false ? '' : 'controls',
      'controlsList="nodownload noplaybackrate nofullscreen"',
      'disablePictureInPicture',
      'playsinline',
      opts.autoplay ? 'autoplay' : '',
      opts.muted ? 'muted' : '',
      opts.loop ? 'loop' : '',
      opts.preload ? `preload="${escAttr(opts.preload)}"` : '',
      opts.poster ? `poster="${escAttr(opts.poster)}"` : '',
      opts.src ? `src="${escAttr(opts.src)}"` : ''
    ].filter(Boolean).join(' ');
    return `<video ${attrs}></video>`;
  }

  function salirVideoFs(container, fsClass) {
    const cls = fsClass || 'hv-fs';
    if (container) {
      if (container._vaFsIdleTimer) { clearTimeout(container._vaFsIdleTimer); container._vaFsIdleTimer = null; }
      container.classList.remove(cls);
      container.classList.remove('hv-fs-idle');
      const curFs = document.fullscreenElement || document.webkitFullscreenElement;
      if (curFs && (curFs === container || container.contains(curFs))) {
        try {
          const ex = document.exitFullscreen ? document.exitFullscreen() : (document.webkitExitFullscreen ? document.webkitExitFullscreen() : null);
          if (ex && typeof ex.catch === 'function') ex.catch(() => {});
        } catch (e) {}
      }
    }
    document.body.classList.remove('va-vid-fs');
  }

  function montarVideo(container, opts) {
    if (!container) return null;
    asegurarEstiloVideo();
    opts = opts || {};
    const fsCls = opts.fsClass || 'hv-fs';
    if (container._vaFsCleanup) { try { container._vaFsCleanup(); } catch (e) {} container._vaFsCleanup = null; }
    salirVideoFs(container, fsCls);
    if (opts.fullscreen) {
      const btnId = opts.fsBtnId || 'vaVidBtnFs';
      const exitId = opts.fsExitId || 'vaVidExitFs';
      const fsLabel = opts.fsLabel || '⛶ Ampliar';
      const idleMs = Number(opts.fsIdleMs) > 0 ? Number(opts.fsIdleMs) : 2500;
      const useNativeFs = opts.nativeFullscreen !== false;
      container.innerHTML = videoHtml(opts)
        + `<button type="button" class="hv-fs-btn" id="${btnId}" aria-label="Pantalla completa" title="Pantalla completa real (o doble clic en el vídeo)">${fsLabel}</button>`
        + `<button type="button" class="hv-exit-fs" id="${exitId}" aria-label="Salir de pantalla completa" title="Salir de pantalla completa">⤡</button>`;
      const bIn = container.querySelector('#' + btnId);
      const bOut = container.querySelector('#' + exitId);
      const vid = container.querySelector('video');
      let enteredNativeFs = false;
      const resetIdle = () => {
        if (!container.classList.contains(fsCls)) return;
        container.classList.remove('hv-fs-idle');
        if (container._vaFsIdleTimer) clearTimeout(container._vaFsIdleTimer);
        container._vaFsIdleTimer = setTimeout(() => {
          if (container.classList.contains(fsCls)) container.classList.add('hv-fs-idle');
        }, idleMs);
      };
      const entrarFs = () => {
        enteredNativeFs = false;
        container.classList.add(fsCls);
        document.body.classList.add('va-vid-fs');
        resetIdle();
        if (useNativeFs) {
          const req = container.requestFullscreen || container.webkitRequestFullscreen;
          if (typeof req === 'function') {
            try {
              const pr = req.call(container, { navigationUI: 'hide' });
              if (pr && typeof pr.then === 'function') {
                pr.then(() => { enteredNativeFs = true; resetIdle(); }).catch(() => {});
              } else {
                enteredNativeFs = true;
              }
            } catch (e) {}
          }
        }
      };
      const toggleFs = () => {
        if (container.classList.contains(fsCls)) salirVideoFs(container, fsCls);
        else entrarFs();
      };
      const onFsChange = () => {
        const curFs = document.fullscreenElement || document.webkitFullscreenElement;
        if (curFs === container) {
          enteredNativeFs = true;
          container.classList.add(fsCls);
          document.body.classList.add('va-vid-fs');
          resetIdle();
        } else if (enteredNativeFs && container.classList.contains(fsCls)) {
          enteredNativeFs = false;
          salirVideoFs(container, fsCls);
        }
      };
      const onWake = () => resetIdle();
      document.addEventListener('fullscreenchange', onFsChange);
      document.addEventListener('webkitfullscreenchange', onFsChange);
      container.addEventListener('pointerdown', onWake, { passive: true });
      container.addEventListener('pointermove', onWake, { passive: true });
      container.addEventListener('touchstart', onWake, { passive: true });
      container._vaFsCleanup = () => {
        document.removeEventListener('fullscreenchange', onFsChange);
        document.removeEventListener('webkitfullscreenchange', onFsChange);
        container.removeEventListener('pointerdown', onWake);
        container.removeEventListener('pointermove', onWake);
        container.removeEventListener('touchstart', onWake);
        if (container._vaFsIdleTimer) { clearTimeout(container._vaFsIdleTimer); container._vaFsIdleTimer = null; }
      };
      if (bIn) bIn.onclick = entrarFs;
      if (bOut) bOut.onclick = () => salirVideoFs(container, fsCls);
      if (vid) vid.addEventListener('dblclick', e => { e.preventDefault(); toggleFs(); });
      return vid;
    } else {
      container.innerHTML = videoHtml(opts);
      return container.querySelector('video');
    }
  }

  // ---------- Pantalla de progreso mientras una orden de Test pasa por las apps [K 08-12, F9] ----------
  const COLA_NOM = { copiar: 'Copiar de producción', demo: 'Cargar demo', vaciar: 'Vaciar', restaurar: 'Recuperar copia' };
  function colaVelo() {
    const q = colaLeer(); if (!q || q.i >= q.apps.length) return;
    const pintar = () => {
      const q2 = colaLeer(); if (!q2) { const v = document.getElementById('vaCola'); if (v) v.remove(); return; }
      let v = document.getElementById('vaCola');
      if (!v) {
        v = document.createElement('div'); v.id = 'vaCola';
        v.style.cssText = 'position:fixed;inset:0;z-index:1300;background:rgba(244,247,251,.97);display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#172233';
        document.body.appendChild(v);
      }
      const pasos = ['Comunes'].concat(q2.apps), hecho = k => k === 'Comunes' ? true : q2.apps.indexOf(k) < q2.i;
      const pct = Math.round(100 * (q2.i + 1) / (q2.apps.length + 1));
      v.innerHTML = `<div style="width:100%;max-width:360px;padding:20px;text-align:center">
        <div style="font-weight:800;font-size:17px;color:#0c3a6d">${COLA_NOM[q2.cmd] || q2.cmd}</div>
        <div style="font-size:13px;color:#68778d;margin:4px 0 8px">Trabajando… no cierres la app</div>
        <div id="vaColaDet" style="font-size:12px;color:#0c3a6d;font-weight:600;min-height:16px;margin-bottom:8px">${q2.detalle || ''}</div>
        <div style="height:8px;background:#e3e9f1;border-radius:6px;overflow:hidden"><div style="height:100%;width:${pct}%;background:#0c3a6d;transition:width .4s"></div></div>
        <div style="text-align:left;margin-top:14px;font-size:14px;line-height:1.9">${pasos.map(k => `<div>${hecho(k) ? '✔' : (k === q2.apps[q2.i] ? '⏳' : '·')} ${k}</div>`).join('')}</div></div>`;
    };
    const go = () => { pintar(); setInterval(pintar, 700); };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
  }
  colaVelo();

  window.VAComun = {
    esTest, P, ROLES, norm, liberarEspacioLocal, guardarSeguro,
    cifrasOcultas, setCifrasOcultas, toggleCifrasOcultas, maskTextoCifras,
    firebaseConfig: FIREBASE_CONFIG, getAuthIdToken,
    lista, todos, get, buscarPorNombre, upsert, borrar, enUso, fusionar,
    plataformas, cuentas, esBolsaExenta, w8benVigente, w8benEstado, importarPlataformas, migrarTextosAhorros,
    verAvanzado, setVerAvanzado, modulos, setModulos, MODULOS,
    impPerdidas: b => impLista('perdidas', b), upsertPerdida: (o, op) => impUpsert('perdidas', o, op),
    impEjercicios: b => impLista('ejercicios', b), upsertEjercicio: (o, op) => impUpsert('ejercicios', o, op),
    deudas, getDeuda, upsertDeuda, deudaAbierta, sentidoDe, interlocutorDe, miRol, setMiRol,
    bandeja, upsertBandeja, migrarNotifRaras, parseNotif, recibirEnBandeja, drenarIngesta,
    copiaSemanalAuto, copiasFullListar, lunesIso,
    NOTIF_APPS, notifCfg, notifAppCfg, setNotifCfg, setNotifApp, pintarAjustesNotif, notificarPropias, sincronizarNtfyTrasLectura, limpiarNotifLocal: () => limpiarNotifLocalSW(ntfySeqId(rolActual())), avisarPareja, probarNotif, probarNotifPareja, avisosPareja, marcarAvisoLeido, marcarAvisosModuloLeidos,
    registrarSW, pushConfig, setPushConfig, pushEstado, activarPushEsteDispositivo, desactivarPushEsteDispositivo, enviarWebPush, tieneWebPushPara,
    onCambio: f => oyentes.push(f),
    nube, entrar, salir, leerProd, fusionarRemoto, aplicarDesdeProd,
    estado: () => st,
    reemplazarTodo(nuevo) { st = Object.assign({ v: 1, items: {}, ajustes: {}, pend: {}, deudas: {}, bandeja: {}, notifComp: {}, avisos: {} }, nuevo, { pend: {} }); st.deudas ||= {}; st.imp ||= { perdidas: {}, ejercicios: {} }; st.bandeja ||= {}; st.notifComp ||= {}; st.avisos ||= {}; Object.keys(st.items).forEach(id => { st.pend[id] = 1; }); Object.keys(st.deudas).forEach(id => { st.pend['deu:' + id] = 1; });
      Object.keys(IMP_COL).forEach(col => Object.keys(st.imp[col] || {}).forEach(id => { st.pend[IMP_COL[col] + ':' + id] = 1; })); Object.keys(st.bandeja).forEach(id => { st.pend['bn:' + id] = 1; }); if (typeof st.ajustes.verAvanzado === 'boolean') st.pend._aj = 1; guardar(); programar(); emitir(); },
    subirYa: () => subir(),
    cola: { pedir: colaPedir, ejecutar: colaEjecutar, leer: colaLeer, limpiar: () => colaGuardar(null), activa: colaActiva, velo: colaVelo, detalle: colaDetalle },
    dlg, editarInterlocutor, matchcode, unificarSelect, unificarSelects, videoHtml, montarVideo, salirVideoFs, abrirEnModulo, embebido, esEmbebido
  };
  try { liberarEspacioLocal(false); } catch (e) {}
  try { migrarNotifRaras(); } catch (e) {}
  // [F9] Otra pestaña o un pop-up embebido (iframe) ha cambiado los datos comunes → releer
  window.addEventListener('storage', e => {
    if (e.key === KEY) { st = cargar(); emitir(); }
    if (e.key === PRIV_KEY) {
      aplicarClasePriv();
      try { window.dispatchEvent(new CustomEvent('va-priv-cambio', { detail: { oculto: cifrasOcultas() } })); } catch (err) {}
    }
  });
  // [K 22-12 / 23-12] Recuperación automática al volver cobertura + registro Service Worker (offline-first + Web Push)
  window.addEventListener('offline', () => { nube.error = ''; emitir(); });
  window.addEventListener('online', () => {
    nube.error = '';
    if (!M) arrancar();
    else if (nube.user) subir();
    emitir();
  });
  // [K 24-12, #85] Al entrar o volver a VidaAdulta en primer plano, limpia la barra externa del móvil al instante
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') limpiarNotifLocalSW(ntfySeqId(rolActual()));
    });
    if (document.visibilityState === 'visible') setTimeout(() => limpiarNotifLocalSW(ntfySeqId(rolActual())), 0);
  }
  setTimeout(registrarSW, 0);
  setTimeout(arrancar, 0);
})();
