// VidaAdulta · Común (F1 modelo v4 [K 08-12]): maestro COM_INTERLOCUTOR + COM_AJUSTES + cola de órdenes Test.
// Se carga en todas las apps ANTES de su script y DESPUÉS de sync.js (memoria, mezcla y motor de sincronización); nube Firestore opcional (mismo SDK y config que las apps).
//  - Interlocutor = BP tipo SAP: roles plataforma / acreedor / deudor. Privado por defecto (usuarios/{uid}/maestros/interlocutores);
//    compartido → compartidos/pareja/maestros/interlocutores (mismo id). Las dos personas de la app = fijas de sistema (no se guardan).
//  - COM_AJUSTES: módulos visibles (verAvanzado = «Mostrar Inversión y Deudas»), en usuarios/{uid}/meta/comun.
//  - Cola Test: Comunes pide una orden (copiar/demo/vaciar/restaurar) y cada app la ejecuta con su propia lógica al abrirse.
(function () {
  'use strict';
  const S = window.VASync;
  // Pantalla de la publicación anterior (el navegador la guarda 10 minutos) con este fichero nuevo: no se deja correr; se pide la de ahora y se recarga.
  if (!S) {
    let antes = 0; try { antes = Number(sessionStorage.getItem('va-recarga')) || 0; sessionStorage.setItem('va-recarga', String(Date.now())); } catch (e) { antes = Date.now(); }
    window.stop();   // lo que queda de esa pantalla no se ejecuta: ni pinta a medias ni guarda nada
    if (Date.now() - antes > 15000) fetch(location.href.split('#')[0], { cache: 'reload' }).catch(() => {}).then(() => location.reload());
    else document.documentElement.innerHTML = '<body style="font:18px/1.5 system-ui;padding:40px 24px;text-align:center">VidaAdulta se está actualizando.<br>Ciérrala y vuelve a abrirla en unos minutos.</body>';
    return;
  }
  const esTest = /VidaAdultaTest|AhorrosTest|InversionesTest/i.test(location.pathname);
  const P = esTest ? 'test-' : '';
  const KEY = P + 'va-comun-v1';
  const COLA_KEY = P + 'va-cola';
  // [K 31-12] Inicio por defecto y vuelta de segundo plano (común a todas las apps).
  // Único sitio donde vive la caducidad en segundo plano (1 hora).
  const CADUCIDAD_SEGUNDO_PLANO_MS = 60 * 60 * 1000;
  const BG_MIN_MUERTE_MS = 2000;
  const BG_KEY = P + 'va-segundo-plano';
  const enApp = () => /\/(Ahorros|Tareas|Inversiones|Deudas|Impuestos|Simulador|Recuerdos|Comunes)\//i.test(location.pathname);
  const hayEnlaceDirecto = () => !!(location.hash && location.hash.length > 1);
  const colaActivaRaw = () => {
    try { const q = JSON.parse(localStorage.getItem(COLA_KEY) || 'null'); return !!(q && Array.isArray(q.apps) && Date.now() - q.ts < 15 * 60e3); } catch (e) { return false; }
  };
  // [K 01-01] ¿La cerró el móvil estando fuera? Chrome en Android borra entonces sessionStorage pero conserva la dirección y history.state (la pestaña):
  // la app reaparecía en su pestaña de antes con los filtros perdidos. Ahora: antes de 1 h, Inicio de esa app; después, selección de app.
  const VIVA_KEY = P + 'va-viva';
  let bgPrevio = 0, arranqueLimpio = false;
  if (!document.documentElement.classList.contains('va-emb')) {
    try {
      const nav = performance.getEntriesByType('navigation')[0], seguia = !!sessionStorage.getItem(VIVA_KEY);
      bgPrevio = Number((seguia ? sessionStorage : localStorage).getItem(BG_KEY)) || 0;
      arranqueLimpio = seguia ? bgPrevio > 0 && Date.now() - bgPrevio >= BG_MIN_MUERTE_MS : !!history.state || !!(nav && nav.type !== 'navigate');
      sessionStorage.setItem(VIVA_KEY, '1');
      sessionStorage.removeItem(BG_KEY); localStorage.removeItem(BG_KEY);
    } catch (e) {}
    arranqueLimpio = arranqueLimpio && enApp() && !colaActivaRaw() && !hayEnlaceDirecto();
    if (arranqueLimpio && bgPrevio > 0 && Date.now() - bgPrevio >= CADUCIDAD_SEGUNDO_PLANO_MS) {
      window.stop();
      location.replace('../');
      return;
    }
  }
  // Pestaña en la que arranca una app: la de antes al recargar o al volver con atrás; Inicio si la había cerrado el móvil
  const pestInicial = () => arranqueLimpio ? '' : (history.state || {}).pest || '';
  const NOMBRE_KEY = P + 'va-mi-nombre';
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
  // ---------- [K 02-01] Las dos personas de la app ----------
  // compartidos/pareja/maestros/personas: { etiqueta: { n (1|2), uid, nombre, por } }. La etiqueta es la que llevan los datos (quién paga, para quién es un aviso…):
  // aquí no se escribe ninguna; sale de ese documento o, mientras falte, de los datos que ya hay. Una pareja nueva usa p1 y p2.
  // Quién es cada cuenta también está ahí (uid), y cómo se llama lo escribe ella en Perfil › Mis datos.
  const NUEVAS = ['p1', 'p2']; let memoPersonas = null;
  function personas() {
    if (memoPersonas) return memoPersonas;
    const p = st.personas || {}, l = Object.keys(p).filter(k => p[k] && !p[k].borrado).sort((a, b) => (p[a].n || 9) - (p[b].n || 9) || (a < b ? 1 : -1)), pon = x => { if (x && typeof x === 'string' && l.length < 2 && !l.includes(x)) l.push(x); };
    if (l.length < 2) {
      pon(st.rol); Object.keys(st.notifComp || {}).filter(k => k !== '_cfg').forEach(pon);
      Object.values(st.deudas || {}).forEach(d => Object.keys((d && d.sentidos) || {}).forEach(pon));
      ((leerLocal('va-ahorros-compartidos') || {}).list || []).forEach(g => ((g && g.partes) || []).forEach(x => pon(x.e)));
      Object.values(st.avisos || {}).forEach(a => { if (a) { pon(a.para); pon(a.de); } });
      NUEVAS.forEach(pon);
    }
    return (memoPersonas = l.slice(0, 2));
  }
  const esPersona = r => personas().includes(r);
  const otraPersona = r => personas()[r === personas()[0] ? 1 : 0];
  const uidDe = r => ((st.personas || {})[r] || {}).uid || '';
  // De quién es una cuenta. '' = aún no se sabe (dispositivo nuevo: saberRol lo mira en la nube).
  function rolDeCuenta(u) {
    if (!u || !u.uid) return '';
    const l = personas(), suyo = l.find(r => uidDe(r) === u.uid); if (suyo) return suyo;
    if (esPersona(st.rol) && !uidDe(st.rol) && (!st.uid || st.uid === u.uid)) return st.rol;
    return l.some(uidDe) ? l.find(r => !uidDe(r)) || l[1] : '';
  }
  const buscandoRol = {};
  async function saberRol(u) {
    if (!u || !u.uid) return '';
    let r = rolDeCuenta(u);
    if (!r && await cargarSdk()) r = await (buscandoRol[u.uid] ||= averiguarRol(u).finally(() => { delete buscandoRol[u.uid]; }));
    if (r) setMiRol(r); return r;
  }
  async function averiguarRol(u) {
    let n = null, hayDeAntes = false;
    try {
      let p, d, g = [];
      if (M.mock) { const x = await M.mock.leer(u.uid); p = x.personas; n = x.notifComp; d = x.deuComp; g = x.gastos || []; }
      else {
        const lee = async ref => { const x = await S.leerDoc(M.fs, ref); return x.existe ? (x.datos || {}).items : null; };
        p = await lee(docPersonas()); if (!p) { n = await lee(docNotifComp()); d = await lee(docDeuComp()); g = (await leerLista(M.fs.collection(db, COMP, 'pareja', 'gastos'))).docs.map(x => x.data()); }
      }
      hayDeAntes = g.some(x => ((x && x.partes) || []).some(y => !NUEVAS.includes(y.e))) || Object.keys(n || {}).some(k => k !== '_cfg' && !NUEVAS.includes(k)) || Object.values(d || {}).some(x => Object.keys((x && x.sentidos) || {}).some(k => !NUEVAS.includes(k)));
      if (p) st.personas = Object.assign({}, p, st.personas); if (n) st.notifComp = Object.assign({}, n, st.notifComp); guardar();
    } catch (e) { return ''; }
    // Con datos de antes y nadie apuntado no se adivina: lo arregla el primer dispositivo que ya sabía quién era
    return rolDeCuenta(u) || (!hayDeAntes && personas().every(x => NUEVAS.includes(x)) ? personas()[0] : '');
  }
  // Deja apuntado qué cuenta es la mía (y, si sale de los datos, la etiqueta del otro)
  function apuntarCuenta() {
    const r = rolConfirmado(), o = otraPersona(r), p = (st.personas ||= {}); if (!r || !nube.user || rolDeCuenta(nube.user) !== r) return;
    if (!p[o] && !NUEVAS.includes(o)) { p[o] = { n: (p[r] || {}).n === 2 ? 1 : 2, ts: 1 }; st.pend['per:' + o] = 1; }
    if (!uidDe(r)) { p[r] = Object.assign({}, p[r], { uid: nube.user.uid, n: (p[r] || {}).n || ((p[o] || {}).n === 1 ? 2 : 1), ts: Date.now() }); st.pend['per:' + r] = 1; }
    else if (!p[r].n) { p[r] = Object.assign({}, p[r], { n: (p[o] || {}).n === 1 ? 2 : 1, ts: Date.now() }); st.pend['per:' + r] = 1; }
    if (st.pend['per:' + r] || st.pend['per:' + o]) { guardar(); programar(); emitir(); }
  }
  const nombreGuardado = r => String((((st.personas || {})[r]) || {}).nombre || '').trim();
  const nombreDe = r => nombreGuardado(r) || 'Persona ' + (personas().indexOf(r) === 1 ? 2 : 1);
  const miNombre = () => nombreDe(rolActual()), nombreOtro = () => nombreDe(otraPersona(rolActual()));
  // El de tu pareja solo se puede poner mientras no lo haya escrito ella
  const puedoNombrar = r => esPersona(r) && (r === rolActual() || !nombreGuardado(r) || st.personas[r].por !== r);
  function setNombre(nombre, r = rolActual()) {
    const n = String(nombre || '').trim().replace(/\s+/g, ' ').slice(0, 24); if (!n || !puedoNombrar(r)) return false;
    if (n === nombreGuardado(r) && st.personas[r].por === rolActual()) return true;
    (st.personas ||= {})[r] = Object.assign({}, st.personas[r], { nombre: n, por: rolActual(), ts: Date.now() }); st.pend['per:' + r] = 1;
    guardar(); programar(); emitir(); return true;
  }
  async function pedirNombre(r = rolActual()) {
    const mio = r === rolActual(), n = await dlg({ titulo: mio ? '¿Cómo te llamas?' : '¿Cómo se llama tu pareja?', texto: mio ? 'Es el nombre que verá tu pareja en los avisos y en lo compartido.' : 'Cuando lo escriba en su móvil, valdrá el suyo.', campo: { valor: nombreGuardado(r), placeholder: 'Nombre' }, ok: 'Guardar' });
    return n ? setNombre(n, r) : false;
  }
  // Obligatorio: si falta el mío se pide al entrar en cualquier app, en cuanto la nube confirma que no está. Se propone el de la cuenta de Google.
  let nombrePedido = false;
  async function exigirNombre() {
    if (nombrePedido || M.mock || esEmbebido() || !rolConfirmado() || nombreGuardado(rolActual()) || document.querySelector('dialog[open]')) return;
    nombrePedido = true; let g = ''; try { g = localStorage.getItem(NOMBRE_KEY) || ''; } catch (e) {}
    const n = await dlg({ titulo: '¿Cómo te llamas?', texto: 'Es el nombre que verá tu pareja en los avisos y en lo compartido. Lo puedes cambiar en Perfil.', campo: { valor: g.trim().split(/\s+/)[0] || '', placeholder: 'Nombre' }, soloOk: true, ok: 'Guardar' });
    if (typeof n === 'string') setNombre(n);
  }
  const idDePersona = r => 'int-' + r, esIntPersona = id => personas().some(r => idDePersona(r) === id);
  const sistema = () => personas().map(r => ({ id: idDePersona(r), nombre: nombreDe(r), roles: ['acreedor', 'deudor'], compartido: true, sistema: true, ts: 1 }));

  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const nid = () => 'int-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function estilo(id, css) {
    if (document.getElementById(id)) return;
    const s = document.createElement('style'); s.id = id; s.textContent = css; document.head.appendChild(s);
  }
  // Marcas sueltas que nadie vuelve a guardar: con guardarSeguro, una que no cabe dejaría puesto el aviso de memoria llena.
  const apuntar = (clave, valor) => { try { localStorage.setItem(clave, valor); return true; } catch (e) { return false; } };
  const liberarEspacioLocal = aFondo => S.liberar(aFondo), guardarSeguro = (clave, valor) => S.guardarSeguro(clave, valor);
  // Memoria llena: se avisa una vez por sesión y se vuelve a avisar solo si se arregla y se llena otra vez.
  window.addEventListener('va-sync', e => {
    if (!e.detail || e.detail.tipo !== 'memoria') return;
    const k = P + 'va-aviso-memoria';
    try { if (!e.detail.lleno) { sessionStorage.removeItem(k); return; } if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1'); } catch (err) {}
    const avisa = () => dlg({ titulo: 'Este navegador se ha quedado sin sitio',
      texto: 'Lo último que has cambiado no se ha podido guardar en este dispositivo.\n\nCon conexión y tu cuenta abierta se sigue guardando en la nube. Sin conexión, no cierres la app: se perdería.', soloOk: true, ok: 'Entendido' });
    if (document.body) avisa(); else document.addEventListener('DOMContentLoaded', avisa);
  });
  function cargar() {
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 1) { s.items ||= {}; s.ajustes ||= {}; s.pend ||= {}; s.deudas ||= {}; s.imp ||= {}; s.imp.perdidas ||= {}; s.imp.ejercicios ||= {}; s.bandeja ||= {}; s.notifComp ||= {}; s.avisos ||= {}; return s; } } catch (e) {}
    return { v: 1, items: {}, ajustes: {}, pend: {}, deudas: {}, imp: { perdidas: {}, ejercicios: {}, rentas: {} }, bandeja: {}, notifComp: {}, avisos: {} };
  }
  let st = cargar();
  const guardar = () => { memoPersonas = null; return S.guardar(KEY, st); };
  // Datos de otra app en este navegador (null si no hay). Se recuerda lo leído: enUso los consulta una vez por interlocutor.
  const leidos = {};
  function leerLocal(clave) {
    let t = null; try { t = localStorage.getItem(P + clave); } catch (e) {}
    if (leidos[clave] && leidos[clave].t === t) return leidos[clave].v;
    let v = null; try { v = JSON.parse(t); } catch (e) {}
    leidos[clave] = { t, v: v && typeof v === 'object' ? v : null };
    return leidos[clave].v;
  }

  const oyentes = [];
  function emitir() { memoPersonas = null; oyentes.forEach(f => { try { f(); } catch (e) { console.warn('VAComun', e); } }); }

  // ---------- Interlocutores ----------
  function todos(incluirBorrados) {
    const out = sistema();
    Object.values(st.items).forEach(x => { if (x && x.id && (incluirBorrados || !x.borrado)) out.push(x); });
    return out;
  }
  function lista(rol) {
    return todos(false).filter(x => !rol || (x.roles || []).includes(rol))
      .sort((a, b) => (b.sistema ? 1 : 0) - (a.sistema ? 1 : 0) || String(a.nombre).localeCompare(String(b.nombre), 'es'));
  }
  // Un interlocutor fusionado lleva a aquel en el que se fusionó (y si ese también se fusionó, al último).
  function get(id) {
    const crudo = i => (esIntPersona(i) ? sistema().find(x => x.id === i) : st.items[i]) || null;
    let x = crudo(id); const vistos = new Set();
    while (x && x.borrado && x.fusionadoEn && !vistos.has(x.id)) { vistos.add(x.id); const y = crudo(x.fusionadoEn); if (!y) break; x = y; }
    return x;
  }
  const idFinal = id => { const x = get(id); return x ? x.id : id; };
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
    if (esIntPersona(o.id)) return get(o.id);
    const prev = o.id ? st.items[o.id] : null;
    const obj = limpiar(Object.assign({}, prev || {}, o, { id: o.id || nid(), ts: (opciones && opciones.conservarTs && o.ts) ? o.ts : Date.now() }));
    if (!obj.creadoPor && nube.user) obj.creadoPor = nube.user.email || nube.user.uid;
    st.items[obj.id] = obj; st.pend[obj.id] = 1;
    guardar(); programar(); emitir();
    if (obj.compartido && !obj.demo && !(opciones && opciones.silencioso)) {
      const quien = miNombre();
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
  // Dónde se usa (con lo que hay en ESTE navegador). Cuenta también lo apuntado a otro que se fusionó en él.
  function enUso(id) {
    const usos = [], o = get(id); if (!o) return usos;
    const nombres = [o.nombre].concat(o.alias || []).map(norm);
    const es = x => !!x && idFinal(x) === o.id;
    const usa = m => !!m && !m.borrado && (es(m.interlocutorId) || es(m.bolsaId) || es(m.bolsaDestinoId) || es(m.bolsaRecibeId) || es(m.plataformaId) || es(m.cuentaId) || (!!m.entidad && nombres.includes(norm(m.entidad))));
    const suma = (l, donde) => { const n = (Array.isArray(l) ? l : []).filter(usa).length; if (n) usos.push(`${n} en ${donde}`); };
    const inv = leerLocal('va-inv-v1') || {}, ah = leerLocal('va-ahorros-v1') || {}, comp = leerLocal('va-ahorros-compartidos') || {};
    suma([].concat(inv.ops || [], inv.caja || []), 'Inversiones');
    suma(ah.movs, 'Ahorros');
    suma(comp.list, 'gastos compartidos');
    suma(deudas(), 'Deudas');
    suma(bandeja(false), 'la Bandeja (por revisar)');
    return usos;
  }
  // Fusionar duplicados: el origen desaparece y su nombre queda como alias del destino (lo usará la migración de F2).
  function fusionar(origenId, destinoId) {
    const a = st.items[origenId], b = get(destinoId);
    if (!a || !b || a.id === b.id || b.sistema || b.borrado) return false;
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
      const revive = !!(forzar && l && l.borrado && !l.fusionadoEn && !c.borrado);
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
    const ah = leerLocal('va-ahorros-v1'), movs = ah && Array.isArray(ah.movs) ? ah.movs : [];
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
  // Privada: usuarios/{uid}/maestros/deudas · compartida (préstamo entre los dos): compartidos/pareja/maestros/deudas.
  // Compartida: sentidos = {persona: sentido}; cada uno ve el suyo y el interlocutor es el otro.
  const invSentido = x => x === 'debo' ? 'me_deben' : 'debo';
  const nidD = () => 'deu-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  function deudas(incluirBorradas) { return Object.values(st.deudas || {}).filter(d => d && d.id && (incluirBorradas || !d.borrado)); }
  function getDeuda(id) { return (st.deudas || {})[id] || null; }
  function miRol() { return st.rol || ''; }
  function setMiRol(r) { memoPersonas = null; if (esPersona(r) && st.rol !== r) { st.rol = r; guardar(); } }
  function sentidoDe(d) { if (!d) return ''; if (d.compartido && d.sentidos) return d.sentidos[miRol()] || d.sentido || 'debo'; return d.sentido || 'debo'; }
  function interlocutorDe(d) { if (!d) return null; if (d.compartido && !d.interlocutorId) return get(idDePersona(otraPersona(rolActual()))); return get(d.interlocutorId); }
  function upsertDeuda(o, opciones) {
    if (!o) return null;
    const prev = o.id ? st.deudas[o.id] : null;
    const d = Object.assign({}, prev || {}, o, { id: o.id || nidD(), ts: Date.now() });
    if (!d.borrado) delete d.borrado;
    d.sentido = d.sentido === 'me_deben' ? 'me_deben' : 'debo';
    // Préstamo entre los dos (sin interlocutorId): cada uno ve el sentido contrario. Deuda compartida con un tercero (hipoteca): mismo sentido para los dos.
    if (d.compartido && !d.sentidos) { const yo = rolActual(); d.sentidos = { [yo]: d.sentido, [otraPersona(yo)]: d.interlocutorId ? d.sentido : invSentido(d.sentido) }; }
    if (!d.estado) d.estado = 'abierta';
    if (!d.creadoPor && nube.user) d.creadoPor = nube.user.email || nube.user.uid;
    st.deudas[d.id] = d; st.pend['deu:' + d.id] = 1;
    guardar(); programar(); emitir();
    if (d.compartido && !d.demo && !(opciones && opciones.silencioso)) {
      const quien = miNombre();
      const acc = d.borrado ? 'ha eliminado' : prev ? 'ha editado' : 'ha añadido';
      const nomInt = (interlocutorDe(d) && interlocutorDe(d).nombre) || '';
      avisarPareja('deudas', 'Deuda compartida', `${quien} ${acc} deuda${nomInt ? ' (' + nomInt + ')' : ''}${d.nota ? ': ' + d.nota : ''}`);
    }
    return d;
  }
  // Cabecera abierta para ese interlocutor (o la pareja); si no hay, la crea mínima.
  const nombreDeuda = d => [d.nota, (o => o && !o.borrado ? o.nombre : '')(interlocutorDe(d))].filter(Boolean).join(' · ') || 'Deuda sin nombre';
  function deudaAbierta(interlocutorId, sentido, crear, compartido) {
    const esPareja = esIntPersona(interlocutorId);
    const ok = x => x.estado !== 'cerrada' && (!sentido || sentidoDe(x) === sentido) &&
      (esPareja ? (x.compartido && !x.interlocutorId) : (idFinal(x.interlocutorId) === idFinal(interlocutorId) && !!x.compartido === !!compartido));
    const d = deudas().find(ok);
    if (d || !crear) return d || null;
    return upsertDeuda(esPareja ? { compartido: true, sentido: sentido || 'debo' } : { interlocutorId, sentido: sentido || 'debo', compartido: !!compartido });
  }

  // ---------- [K 08-12, F5] Impuestos: IMP_PERDIDA (pendiente de compensar según la Renta) + IMP_EJERCICIO (lo declarado por año) ----------
  // Privado: usuarios/{uid}/imp/perdidas {items} · usuarios/{uid}/imp/ejercicios {items}. Sin fiscalidad: lo declarado es blanco.
  // IMP_RENTA (31-12): lo que se cobra por año y pagador. { anio, tipo:'nomina', nombre, bruto, exento, ss, retenido } · { …, tipo:'autonomo', ingresos, gastos, cuota, retenido, pagos }
  // ss null = la calcula Impuestos.
  // [K 01-01] 'rent-perfil' (Perfil › Mis datos): { lugares: { año: { comunidad, hijos } }, sueldos: { 'AAAA-MM': { empresa, fijo, variable, exento, pagas } } }, cada uno desde ese año o mes (0 = desde siempre).
  // comunidad e hijos sueltos = los últimos: los leen las versiones de antes, y valen mientras no haya lugares.
  // [K 01-01] 'rent-extra-AAAA' { anio, tipo:'extra', plan, deducciones, nota }: lo aportado al plan de pensiones y otras deducciones de ese año.
  // [K 01-01] bienes: casa, coche… { nombre, valor, parte: % mío, fecha de la valoración }. Privado; lo enseña el Patrimonio de Ahorros.
  // [K 01-01] escenarios: los supuestos del Simulador (las cifras reales se leen al abrirlo). Privado, salvo los que llevan compartido: compartidos/pareja/maestros/escenarios.
  // Ahí cada uno deja además su propia fila { id: '<escenario>-<rol>', tipo: 'aporta', escenarioId, rol, fecha, cifras } solo con las cifras suyas que ha marcado.
  const IMP_COL = { perdidas: 'perd', ejercicios: 'ejer', rentas: 'rent', bienes: 'bien', escenarios: 'esce' };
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

  const valorBien = x => Math.round((Number(x.valor) || 0) * (x.parte > 0 ? x.parte : 100)) / 100;
  const perfil = () => ((st.imp || {}).rentas || {})['rent-perfil'] || {};
  const porDesde = (m, clave) => Object.keys(m || {}).map(k => Object.assign({}, m[k], { desde: clave(k) })).sort((a, b) => (a.desde < b.desde ? -1 : 1));
  function impLugares() { const p = perfil(), l = porDesde(p.lugares, Number); return l.length || !p.comunidad ? l : [{ desde: 0, comunidad: p.comunidad, hijos: p.hijos || 0 }]; }
  const impSueldos = () => porDesde(perfil().sueldos, String);
  const impPerfil = anio => impLugares().filter(x => x.desde <= (Number(anio) || 9999)).pop() || {};
  // Cambia la línea que empezaba en «antes» (null = nueva) por o; sin o, la borra
  function cambiarPerfil(campo, lista, antes, o) {
    const l = lista.filter(x => x.desde !== antes && (!o || x.desde !== o.desde)).concat(o || []).sort((a, b) => (a.desde < b.desde ? -1 : 1)), u = l[l.length - 1] || {};
    const m = {}; l.forEach(x => { m[x.desde] = Object.assign({}, x); delete m[x.desde].desde; });
    return impUpsert('rentas', Object.assign({ id: 'rent-perfil', borrado: false, [campo]: m }, campo === 'lugares' ? { comunidad: u.comunidad || '', hijos: u.hijos || 0 } : {}));
  }
  const ponerLugar = (antes, o) => cambiarPerfil('lugares', impLugares(), antes, o), ponerSueldo = (antes, o) => cambiarPerfil('sueldos', impSueldos(), antes, o);

  // ---------- COM_AJUSTES ----------
  function verAvanzado() {
    if (typeof st.ajustes.verAvanzado === 'boolean') return st.ajustes.verAvanzado;
    const ah = leerLocal('va-ahorros-v1');
    return ah && typeof ah.verAvanzado === 'boolean' ? ah.verAvanzado : null;
  }
  // [K 08-12, F9; 13-12 Bolsas Q5; 24-12 Recuerdos] Un interruptor por módulo (solo ocultan menú y pantallas: las tablas existen siempre).
  // Por defecto Ahorros y Tareas; Bolsas y Recuerdos apagados por defecto: nadie ve cambios hasta activarlos.
  const MODULOS = ['ahorros', 'tareas', 'inversiones', 'deudas', 'impuestos', 'simulador', 'bolsas', 'recuerdos'];
  function modulos() {
    const av = verAvanzado() === true, m = st.ajustes.modulos;
    return Object.assign({ ahorros: true, tareas: true, inversiones: av, deudas: av, impuestos: av, simulador: false, bolsas: false, recuerdos: false }, m && typeof m === 'object' ? m : {});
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
  // ---------- Leer un número escrito a mano (la misma regla en todas las apps) ----------
  // Copia literal de Inversiones/engine.js, que también se usa fuera del navegador; sync_comunes.mjs comprueba que no se separen.
  // «1.500» tiene dos lecturas en cualquier campo: leerNumero la devuelve marcada para enseñarla antes de guardar.
  const RE_TRES_CIFRAS = /^-?[1-9]\d{0,2}[.,]\d{3}$/;
  const limpiarNum = v => String(v == null ? '' : v).replace(/[\s€$]/g, '').replace(/\u2212/g, '-').replace(/^\+/, '');

  // Separador decimal que se deduce del propio texto: ',' o '.', '' si no lleva separadores y '?' si hay dos lecturas («1.500», «1,500»)
  function separadorDecimal(s) {
    const puntos = s.split('.').length - 1, comas = s.split(',').length - 1;
    if (!puntos && !comas) return '';
    if (puntos && comas) return s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
    if (puntos + comas > 1) return puntos ? ',' : '.';
    if (RE_TRES_CIFRAS.test(s)) return '?';
    return puntos ? '.' : ',';
  }
  // null si está mal escrito: «12,5,0» o «1..5» no son números, aunque quitando separadores lo parezcan
  function aNumero(s, decimal) {
    const [entera, ...dec] = decimal ? s.split(decimal) : [s], grupos = entera.split(decimal === ',' ? '.' : ',');
    const miles = grupos.length === 1 || (/^-?\d{1,3}$/.test(grupos[0]) && grupos.slice(1).every(g => /^\d{3}$/.test(g)));
    if (!s || !miles || dec.length > 1 || /[.,]/.test(dec[0] || '')) return null;
    const n = Number(grupos.join('') + (dec.length ? '.' + dec[0] : ''));
    return Number.isFinite(n) ? n : null;
  }
  const sinMiles = n => String(n).replace('.', ',');

  // tipo: 'importe' (también precios) | 'cantidad' (también cambios). valor = 0 y valido = false si no es un número.
  function leerNumero(v, tipo) {
    const s = limpiarNum(v);
    let decimal = separadorDecimal(s), otra = null;
    if (decimal === '?') {
      if (s.includes(',')) decimal = ',';   // en pantalla la coma siempre es decimal
      else { decimal = tipo === 'cantidad' ? '.' : ','; otra = aNumero(s, decimal === '.' ? ',' : '.'); }
    }
    const n = aNumero(s, decimal), valor = n === null ? 0 : n;
    return { valor, valido: n !== null, ambiguo: otra !== null, otra,
      aviso: otra === null ? '' : `«${s}» se guarda como ${sinMiles(valor)}. Si es ${sinMiles(otra)}, escribe ${sinMiles(otra)}.` };
  }
  const num = v => leerNumero(v, 'importe').valor;
  // Lo que se dice debajo del campo mientras se escribe → { texto, mal }: mal = no se puede guardar así; con texto y sin mal = tiene dos lecturas
  function avisoNumero(v, tipo) {
    const t = String(v ?? '').trim(); if (!t) return { texto: '', mal: false };
    const n = leerNumero(t, tipo), oculto = cifrasOcultas();
    if (!n.valido) return { texto: oculto ? 'No es un número.' : `«${t}» no es un número.`, mal: true };
    if (n.valor < 0) return { texto: 'No puede ser negativo.', mal: true };
    return { texto: n.aviso && oculto ? 'Se puede leer de dos maneras: pon los decimales con coma y los miles sin punto.' : n.aviso, mal: false };
  }
  // Importe de una notificación: redondeado al céntimo, o null si no es un número
  function numNotif(t) { const r = leerNumero(t, 'importe'); return r.valido ? Math.round(r.valor * 100) / 100 : null; }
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
  // El id del apunte sale del de la fila. Así, si la marca «aceptada» se pierde (memoria llena) o se acepta en dos móviles, se reconoce que ya está hecho: ni vuelve a salir ni se duplica.
  const idApunte = x => (x.modulo === 'inversiones' ? 'op-' : '') + String(x.id).replace(/^bn-/, '').replace(/[^\w-]/g, '');
  // [K 01-01] Avisos de deudas. Cada uno se reconoce por la app, el concepto sin números y si el dinero entra o sale; con eso se propone la deuda a la que fue el último igual.
  const entraBandeja = x => (x.tipoOrig || x.tipo) === 'ingreso';
  const claveAviso = x => x.clave || [norm(x.app), norm(x.concepto).replace(/[\d.,/-]+/g, ' ').replace(/\s+/g, ' ').trim(), entraBandeja(x) ? 'entra' : 'sale'].join('|');
  function deudaHabitual(x) {   // { tipo, deudaId, otras } o null. Con un concepto que solo dice la app, el importe tiene que ser el mismo; si no, parecido (una cuota que se revisa)
    if (!x || x.modulo !== 'ahorros' || !(x.importe > 0) || x.pago === 'cobee') return null;
    const k = claveAviso(x), [app, con] = k.split('|'), margen = !con || con === app || con === 'notificacion' ? 1 : x.importe * 0.25;
    const y = Object.values(st.bandeja || {}).filter(y => y && y.id !== x.id && y.estado === 'aceptada' && !y.borrado && y.apuntado && y.apuntado.deudaId && claveAviso(y) === k && Math.abs(y.importe - x.importe) <= margen).sort((a, b) => b.ts - a.ts)[0];
    const d = y && st.deudas[y.apuntado.deudaId];
    return d && !d.borrado && d.estado !== 'cerrada' ? { tipo: y.tipo, deudaId: d.id, otras: y.apuntado.otras || {} } : null;
  }
  function conciliarBandeja() {
    const pend = bandeja(false); if (!pend.length) return;
    const ah = leerLocal('va-ahorros-v1') || {}, cp = leerLocal('va-ahorros-compartidos') || {}, inv = leerLocal('va-inv-v1') || {};
    const hechos = new Set([ah.movs, cp.list, inv.ops].flatMap(l => Array.isArray(l) ? l.map(m => m && m.id) : []).concat(Object.keys(ah.borr || {})));
    const suyos = pend.filter(x => hechos.has(idApunte(x))); if (!suyos.length) return;
    suyos.forEach(x => {
      st.bandeja[x.id] = Object.assign({}, x, { estado: 'aceptada', ts: Date.now(), apuntado: { modulo: x.modulo, [x.modulo === 'inversiones' ? 'opId' : 'movId']: idApunte(x) } });
      st.pend['bn:' + x.id] = 1;
    });
    guardar(); programar(); emitir();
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
  // «Traspaso propio» = el banco dice que te lo envía alguien que se llama como tú. Se compara con el nombre de tu cuenta de Google,
  // que solo se guarda en este dispositivo: sin tildes, en cualquier orden y aunque falte un apellido; nunca con una sola palabra en común.
  const APODOS = { quique: 'enrique', pepe: 'jose', paco: 'francisco', nacho: 'ignacio', lola: 'dolores' };
  const palabrasNombre = s => new Set(norm(s).split(' ').filter(x => x.length > 1 && !['de', 'del', 'la', 'las', 'los'].includes(x)).map(x => x.replace(/k(?=[ei])/g, 'qu')).map(x => APODOS[x] || x));
  function esMiNombre(otro) {
    let mio = ''; try { mio = localStorage.getItem(NOMBRE_KEY) || ''; } catch (e) {}
    const a = palabrasNombre(mio), b = palabrasNombre(otro), [corto, largo] = a.size <= b.size ? [a, b] : [b, a];
    return corto.size >= 2 && [...corto].every(x => largo.has(x));
  }
  // Primer importe del texto en esa divisa (el saldo que añade el banco no cuenta). En euros, como siempre; en las demás, también 1,234.56.
  const SIMBOLO = { EUR: '€', USD: '$', GBP: '£', CHF: 'CHF' };
  const RE_DIVISA = { EUR: '€|EUR\\b', USD: '\\$|USD\\b', GBP: '£|GBP\\b', CHF: 'CHF\\b' };
  const RE_SALDO = /saldo\s+(?:de|en|del\s+pocket)\s+(?:eur|usd|gbp|chf)\s*:?\s*[\d.,]+\s*(?:€|\$|£|(?:eur|usd|gbp|chf)\b)?/gi;
  function importeEn(texto, divisa) {
    const t = texto.replace(RE_SALDO, ' '), d = RE_DIVISA[divisa];
    const n = divisa === 'EUR' ? '\\d{1,3}(?:[.\\s]\\d{3})+(?:,\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?' : '\\d{1,3}(?:[.,\\s]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?';
    const m = t.match(new RegExp('([+\\-−]?)\\s*(' + n + ')\\s*(?:' + d + ')', 'i')) || t.match(new RegExp('(?:' + d + ')\\s*([+\\-−]?)\\s*(' + n + ')', 'i'));
    const v = m ? numNotif(divisa !== 'EUR' && /^\d{1,3}(,\d{3})+$/.test(m[2]) ? m[2].replace(/,/g, '') : m[2]) : null;
    return v > 0 ? { valor: v, mas: m[1] === '+' } : null;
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
    // 5) Revolut traspaso propio: «Has recibido 100 € | (tu nombre) te ha enviado dinero» → Traspaso hacia Revolut
    if (/revolut/i.test(app)) {
      const mRecTit = titulo.match(/has\s+recibido\s+(\d{1,3}(?:[.\s]\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*€/i);
      if (mRecTit && esMiNombre((texto.match(/^(.{2,80}?)\s+te\s+ha\s+enviado/i) || [])[1] || texto)) {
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
      // 6) Revolut pago normal: «Panadería Prueba | ❤️ Has gastado 5,00 € Saldo de EUR: 100,00 €» (comercio en título, importe en Has gastado)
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

    // Si el importe no viene en euros, no se propone ninguno: se marca para revisar y el original queda a la vista en el concepto.
    const enEur = importeEn(todo, 'EUR'), divisa = enEur ? 'EUR' : ['USD', 'GBP', 'CHF'].find(d => importeEn(todo, d)) || 'EUR';
    const imp = enEur || importeEn(todo, divisa), importe = enEur ? enEur.valor : null;
    const otra = imp && !enEur ? { divisa, importeDivisa: imp.valor, revisar: true } : null;
    const conDivisa = c => otra ? `${c} (${otra.importeDivisa.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${SIMBOLO[divisa]})` : c;
    const esDiv = /dividendo|dividend|staking|cup[oó]n|recompensa|reward/i.test(todo);
    const soloPlat = platId && !bolsaId;
    if (esDiv || soloPlat) {
      let retencion = 0;
      const mRet = todo.match(/retenci[oó]n[^0-9]{0,12}(\d+(?:[.,]\d{1,2})?)/i);
      if (mRet && !otra) retencion = numNotif(mRet[1]) || 0;
      const concepto = (titulo && !/€|\$|\d/.test(titulo)) ? titulo : (esDiv ? ('Dividendo ' + (app || '')).trim() : (app || 'Dividendo'));
      return { app, raw: todo, importe, modulo: 'inversiones', tipo: 'dividendo_staking', concepto: conDivisa(concepto), plataformaId: platId, retencion, fecha, regla: false, ...otra };
    }
    if (!imp) {
      const esSeg = /inicio de sesi[oó]n|iniciar sesi[oó]n|sign[\s-]?in|log[\s-]?in|c[oó]digo de verificaci[oó]n|pulsa y dinos si has sido t[uú]|pulsa para revisarlo|autorizar (el )?acceso|confirmar (el )?acceso|verificaci[oó]n en dos pasos/i.test(todo);
      return Object.assign({ app, raw: todo, importe: null, modulo: 'ahorros', tipo: 'gasto', concepto: app || 'Notificación', bolsaId, pago: '', fecha, regla: false }, esSeg ? { estado: 'descartada', motivo: 'seguridad' } : {});
    }
    const entra = /recibid|has recibido|te ha (enviado|pagado|devuelto)|te han|ingreso|abono|devoluci|reembols|n[oó]mina|cobro|received|refund/i.test(todo) || imp.mas;
    let concepto = '';
    const txtSinSaldo = texto.replace(/saldo\s+(?:de|en)\s+(?:eur|usd)\s*:?.*$/i, '').trim();
    const mEn = txtSinSaldo.match(/\b(?:en|a|de|at|to|from)\s+([^.,·|\n]{2,40}?)(?:\s+(?:con|por|el|desde)\b|[.,·|\n]|$)/i);
    if (mEn && !/^\d/.test(mEn[1])) concepto = mEn[1].trim();
    if (!concepto) concepto = titulo && !/€|\$|\d/.test(titulo) ? titulo : (app || 'Notificación');
    const pago = /cobee|pluxee/i.test(app + ' ' + todo) ? 'cobee' : '';
    const bCbGen = pago === 'cobee' ? ((cuentas().find(c => c.exentoIrpf || /cobee|pluxee/i.test(c.nombre)) || {}).id || '') : bolsaId;
    return { app, raw: todo, importe, modulo: 'ahorros', tipo: entra ? 'ingreso' : 'gasto', concepto: conDivisa(concepto), bolsaId: bCbGen, pago, fecha, regla: false, ...otra };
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
    // - Con saldo resultante en el texto (p. ej. Revolut "Saldo de EUR: 100,00 €"): mismo día + mismo app+raw = mismo pago seguro → colapsar.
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
    const hab = deudaHabitual(o);
    if (hab) return upsertBandeja(Object.assign({ estado: 'pendiente' }, o, { clave: claveAviso(o), tipoOrig: o.tipo, tipo: hab.tipo }, metaIng));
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
    const r = rol || rolActual();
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
    const r = rol || rolActual();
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
  const NTFY_APP_NOM = { tareas: 'Tareas', ahorros: 'Ahorros', inversiones: 'Inversiones', deudas: 'Deudas', impuestos: 'Impuestos', recuerdos: 'Recuerdos', comunes: 'Perfil' };
  const PUSH_APP_DIR = { tareas: 'Tareas/', ahorros: 'Ahorros/', inversiones: 'Inversiones/', deudas: 'Deudas/', impuestos: 'Impuestos/', recuerdos: 'Recuerdos/', comunes: 'Comunes/' };
  const VAPID_PUBLIC_KEY_DEF = 'BDoxDK9YYplyNhmNNTKGtFRcX9VH2d9sK0L_5HCEnfswLqmbVb7rWnqMD3JCSIEvJH7h6khSW_Lb3TpkCacngBE';
  const ntfySeqId = rol => (esTest ? 'test-' : '') + 'va-' + (rol || rolActual());

  // ---------- [K 22-12] Service Worker (offline-first + Web Push nativo) ----------
  let swRegProm = null;
  function swRoot() {
    return /\/(Ahorros|Tareas|Inversiones|Deudas|Impuestos|Simulador|Recuerdos|Comunes)\//i.test(location.pathname) ? '../' : './';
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
    if (!pcfg.workerUrl) return Promise.resolve({ ok: false, error: 'Falta la URL del Cloudflare Worker en Perfil › Ajustes › Notificaciones' });
    if (!subs.length) return Promise.resolve({ ok: false, error: 'Sin dispositivos activados para ' + nombreDe(rol) });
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
    if (!yo && nube.user) { yo = rolDeCuenta(nube.user); setMiRol(yo); }
    return yo || '';
  };
  const rolActual = () => rolConfirmado() || personas()[0];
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
    const otro = otraPersona(yo);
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
    const yo = rolActual(), otro = otraPersona(yo);
    const msg = nombreDe(yo) + ' ha enviado un aviso de prueba.';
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
  let M = null, auth = null, db = null, motores = {}, escuchas = [], drenandoIngesta = false;
  let alSaberSesion; const sesion = new Promise(k => { alSaberSesion = k; });   // se cumple cuando ya se sabe si hay cuenta (o que no hay nube)
  const hayMock = () => !!(window.VA_NUBE || window.VA_INV_NUBE || window.VA_TAR_NUBE);
  async function cargarSdk() {
    if (M) return true;
    if (window.VA_COMUN_NUBE) { M = { mock: window.VA_COMUN_NUBE }; return true; }
    if (hayMock()) { alSaberSesion(); return false; }
    try {
      const [a, au, fs] = await Promise.all(['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'].map(f => import(FB_SDK + f)));
      const app = a.getApps().length ? a.getApp() : a.initializeApp(FIREBASE_CONFIG);
      M = { au, fs }; auth = au.getAuth(app); db = fs.getFirestore(app);
      return true;
    } catch (e) { nube.estado = 'sin-nube'; alSaberSesion(); return false; }
  }
  const docPriv = uid => M.fs.doc(db, ROOT, uid, 'maestros', 'interlocutores');
  const docComp = () => M.fs.doc(db, COMP, 'pareja', 'maestros', 'interlocutores');
  const docAj = uid => M.fs.doc(db, ROOT, uid, 'meta', 'comun');
  const docDeuPriv = uid => M.fs.doc(db, ROOT, uid, 'maestros', 'deudas');
  const docDeuComp = () => M.fs.doc(db, COMP, 'pareja', 'maestros', 'deudas');
  const docImp = (uid, col) => M.fs.doc(db, ROOT, uid, 'imp', col);
  const docBandeja = uid => M.fs.doc(db, ROOT, uid, 'bandeja', 'items');
  const docPersonas = () => M.fs.doc(db, COMP, 'pareja', 'maestros', 'personas');
  const docNotifComp = () => M.fs.doc(db, COMP, 'pareja', 'maestros', 'notif');
  const docAvisosComp = () => M.fs.doc(db, COMP, 'pareja', 'maestros', 'avisos');
  const colIngesta = uid => M.fs.collection(db, ROOT, uid, 'ingesta');
  const colCopiasFull = uid => M.fs.collection(db, ROOT, uid, 'copias_full');
  // Sin red, una lista no da error: llega vacía o a medias de la caché. Eso no es «no hay nada»: es una lectura fallida.
  async function leerLista(ref) {
    const l = await M.fs.getDocs(ref);
    if (l.metadata && l.metadata.fromCache) throw Object.assign(new Error('La nube no responde'), { code: 'unavailable' });
    return l;
  }
  const COPIA_SEM_KEY = P + 'va-copia-sem';
  const MAX_COPIAS_AUTO = 3;
  function lunesIso(d) {
    const x = d ? new Date(d) : new Date();
    const day = (x.getDay() + 6) % 7;
    x.setDate(x.getDate() - day);
    const p = n => String(n).padStart(2, '0');
    return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`;
  }
  // Qué lleva una copia completa. De Recuerdos van los índices (tarjetas, fichas, favoritos), no los archivos.
  const MODS_COPIA = { ahorros: 'va-ahorros-v1', tareas: 'tareas-v1', inversiones: 'va-inv-v1', compartidos: 'va-ahorros-compartidos', recuerdos: 'va-recuerdos-v1' };
  // datosApp: { ahorros: {…} } si la app que la pide tiene en pantalla algo más reciente que lo guardado
  // Recuerdos guarda lo suyo en IndexedDB; en localStorage solo está en los dispositivos que no lo han abierto desde ese cambio.
  async function construirCopia(datosApp) {
    const modulos = {}, rec = await S.base.leer('recuerdos-local');
    if (rec) datosApp = Object.assign({ recuerdos: rec }, datosApp);
    Object.keys(MODS_COPIA).forEach(m => { const d = (datosApp && datosApp[m]) || leerLocal(MODS_COPIA[m]); if (d) modulos[m] = d; });
    if (modulos.recuerdos && Array.isArray(modulos.recuerdos.items)) {
      modulos.recuerdos = Object.assign({}, modulos.recuerdos, { items: modulos.recuerdos.items.map(x => (x && /^data:/.test(x.demoUrl || '') ? Object.assign({}, x, { demoUrl: undefined }) : x)) });
    }
    modulos.comun = Object.assign({}, st, { pend: {} });
    return { v: 1, tipo: 'vidaadulta-completa', entorno: esTest ? 'test' : 'prod', fecha: new Date().toISOString(), modulos };
  }
  function resumenCopia(mods) {
    const n = l => (Array.isArray(l) ? l : Object.values(l || {})).filter(x => x && !x.borrado && !x.eliminado).length, r = {};
    if (mods.ahorros) r.ahorros = n(mods.ahorros.movs);
    if (mods.tareas) r.tareas = n(mods.tareas.tareas);
    if (mods.inversiones) r.inversiones = n(mods.inversiones.ops);
    if (mods.compartidos) r.compartidos = n(mods.compartidos.list);
    if (mods.recuerdos) r.recuerdos = n(mods.recuerdos.items);
    if (mods.comun) r.comun = n(mods.comun.items);
    return r;
  }
  // Un documento de Firestore admite 1 MB. La copia de la semana (id AAAA-MM-DD) lleva las apps que quepan y es una copia válida por sí sola;
  // las que no caben van aparte, en trozos (~AAAA-MM-DD~app~sello~n), y `aparte` dice cuántos tiene cada una. El sello es distinto en cada
  // escritura: dos dispositivos haciendo la copia a la vez no se pisan los trozos, y la principal siempre apunta a los suyos.
  const MAX_DOC = 900000, MAX_TROZO = 450000;
  const idTrozo = (sem, m, sello, i) => `~${sem}~${m}~${sello}~${i}`;
  function partirCopia(sem, copia) {
    const caben = {}, aparte = {}, docs = [], sello = Date.now().toString(36) + Math.random().toString(36).slice(2, 5); let libre = MAX_DOC - 500;
    ['comun'].concat(Object.keys(MODS_COPIA)).filter(m => copia.modulos[m]).forEach(m => {
      const t = JSON.stringify(copia.modulos[m]), peso = new Blob([t]).size + m.length + 4;
      if (peso <= libre) { caben[m] = copia.modulos[m]; libre -= peso; return; }
      let i = 0, n = 0;
      while (i < t.length) {
        let fin = Math.min(t.length, i + MAX_TROZO); if (/[\ud800-\udbff]/.test(t[fin - 1]) && fin < t.length) fin--;   // no partir un emoji
        docs.push({ id: idTrozo(sem, m, sello, ++n), semana: sem, sello, ts: Date.now(), modulo: m, n, trozo: t.slice(i, fin) }); i = fin;
      }
      aparte[m] = n;
    });
    const doc = { semana: sem, fecha: copia.fecha, resumen: resumenCopia(copia.modulos), json: JSON.stringify(Object.assign({}, copia, { modulos: caben })) };
    if (docs.length) Object.assign(doc, { aparte, sello });
    return docs.concat(Object.assign({ id: sem }, doc));   // la principal, al final: si algo falla antes, no queda una copia a medias
  }
  // Une la copia principal con sus trozos; `faltan` = apps cuyos trozos ya no están.
  function juntarCopia(doc, docs) {
    const out = Object.assign({}, doc, { faltan: [] }); if (!doc.aparte) return out;
    const copia = JSON.parse(doc.json);
    Object.entries(doc.aparte).forEach(([m, n]) => {
      const tr = Array.from({ length: n }, (_, i) => (docs.find(d => d.id === idTrozo(doc.semana, m, doc.sello, i + 1)) || {}).trozo);
      if (tr.every(x => typeof x === 'string')) copia.modulos[m] = JSON.parse(tr.join('')); else out.faltan.push(m);
    });
    out.json = JSON.stringify(copia);
    return out;
  }
  const ultimoCambio = d => { let n = 0; for (const x of JSON.stringify(d).matchAll(/"(?:ts|actualizado)":(\d+)/g)) n = Math.max(n, Number(x[1])); return n; };
  const esPrincipal = d => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d.id);
  async function docsCopias(u) {
    if (M.mock) return M.mock.listarCopiasFull ? (await M.mock.listarCopiasFull(u)).map(d => Object.assign({ id: d.semana }, d)) : [];
    const out = []; (await leerLista(colCopiasFull(u))).forEach(d => out.push(Object.assign({}, d.data(), { id: d.id }))); return out;
  }
  const COPIA_FALLO_KEY = P + 'va-copia-fallo';
  const copiaFallo = () => { try { return JSON.parse(localStorage.getItem(COPIA_FALLO_KEY) || 'null'); } catch (e) { return null; } };
  // Si la copia automática lleva 3 días sin poder guardarse, se dice una vez por semana; mientras tanto se ve en Comunes › Copias.
  function apuntarFalloCopia(sem, e) {
    const f = copiaFallo() || { desde: Date.now() };
    f.motivo = /permission/i.test((e && (e.code || e.message)) || '') ? 'esta cuenta no tiene permiso en la nube' : 'la nube no ha respondido';
    if (Date.now() - f.desde > 3 * 864e5 && f.avisada !== sem) {
      f.avisada = sem;
      dlg({ titulo: 'La copia automática no se está guardando', texto: `Lleva sin guardarse desde el ${new Date(f.desde).toLocaleDateString('es-ES')} (${f.motivo}). Tus datos siguen aquí.\n\nPor si acaso, entra en Perfil › Ajustes y pulsa «Guardar copia».`, soloOk: true, ok: 'Entendido' });
    }
    apuntar(COPIA_FALLO_KEY, JSON.stringify(f)); emitir();
  }
  // [K 15-12] Copia automática unificada semanal en la nube (usuarios/{uid}/copias_full/AAAA-MM-DD), rotando a las 3 más recientes
  async function copiaSemanalAuto(forzar, semOverride) {
    const u = nube.user && nube.user.uid;
    if (!u || !M) return { ok: false, motivo: 'sin-nube' };
    if (!forzar && esEmbebido()) return { ok: true, omitida: true };   // la hace la app que está debajo
    const sem = semOverride || lunesIso();
    try { if (!forzar && localStorage.getItem(COPIA_SEM_KEY) === sem) return { ok: true, omitida: true, semana: sem }; } catch (e) {}
    if (navigator.onLine === false) return { ok: false, motivo: 'sin-red' };
    try {
      const hay = await docsCopias(u), copia = Object.assign(await construirCopia(), { auto: true }), previa = hay.find(d => d.id === sem);
      // Otro dispositivo ya la hizo esta semana: de cada app se queda la versión con el cambio más reciente (este puede llevar semanas sin abrirse, o no tenerla).
      if (previa) {
        let antes = {}; try { antes = JSON.parse(juntarCopia(previa, hay).json).modulos; } catch (e) {}
        Object.keys(antes).forEach(m => { if (!copia.modulos[m] || ultimoCambio(antes[m]) > ultimoCambio(copia.modulos[m])) copia.modulos[m] = antes[m]; });
      }
      const nuevos = partirCopia(sem, copia);
      for (const d of nuevos) {
        const { id, ...datos } = d;
        if (M.mock) { if (M.mock.guardarCopiaFull) await M.mock.guardarCopiaFull(u, id, datos); }
        else await M.fs.setDoc(M.fs.doc(db, ROOT, u, 'copias_full', id), datos);
      }
      const semanas = [...new Set(hay.filter(esPrincipal).map(d => d.id).concat(sem))].sort().reverse(), vivas = semanas.slice(0, MAX_COPIAS_AUTO);
      // Sobran las semanas que ya no caben y los trozos que esta copia sustituye. Los que no son de nadie pueden ser de otro dispositivo que está escribiendo ahora: solo si llevan más de un día.
      const sobran = hay.filter(d => {
        if (esPrincipal(d)) return !vivas.includes(d.id);
        const suya = hay.find(x => x.id === d.semana && x.sello === d.sello);
        return suya ? d.semana === sem || !vivas.includes(d.semana) : Date.now() - (Number(d.ts) || 0) > 864e5;
      });
      for (const d of sobran) {
        if (M.mock) { if (M.mock.borrarCopiaFull) await M.mock.borrarCopiaFull(u, d.id); }
        else await M.fs.deleteDoc(M.fs.doc(db, ROOT, u, 'copias_full', d.id));
      }
      if (!semOverride) apuntar(COPIA_SEM_KEY, sem);
      if (copiaFallo()) { localStorage.removeItem(COPIA_FALLO_KEY); emitir(); }
      return { ok: true, semana: sem, total: vivas.length, borradas: semanas.length - vivas.length };
    } catch (e) {
      if (navigator.onLine !== false) { console.warn('Copia semanal', e); apuntarFalloCopia(sem, e); }
      return { ok: false, motivo: String(e && e.message || e) };
    }
  }
  // Copias de la nube, la más reciente primero, ya con sus trozos dentro. Lanza si la nube no responde: no es lo mismo que no tener copias.
  async function copiasFullListar() {
    const u = nube.user && nube.user.uid;
    if (!u || !M) return [];
    const docs = await docsCopias(u);
    return docs.filter(esPrincipal).sort((a, b) => b.id.localeCompare(a.id)).map(d => juntarCopia(d, docs));
  }
  // Gastos compartidos de una copia: vuelven los que ya no están en la nube; los que están no se tocan. Devuelve cuántos vuelven; lanza si la nube no responde.
  async function restaurarCompartidos(d) {
    const l = ((d && d.list) || []).filter(g => g && g.id); if (!l.length) return 0;
    if (!nube.user || !M || !M.fs) throw new Error('sin-cuenta');
    const col = M.fs.collection(db, COMP, 'pareja', 'gastos'), hay = new Set(); (await leerLista(col)).forEach(x => hay.add(x.id));
    // Las reglas solo dejan crear a nombre propio: con el de la pareja se rechazaría la tanda entera
    const faltan = l.filter(g => !hay.has(g.id)).map(({ modPor, ...g }) => Object.assign(g, { creadoPor: nube.user.email || nube.user.uid }));
    for (const trozo of trozos(faltan, 400)) { const b = M.fs.writeBatch(db); trozo.forEach(g => b.set(M.fs.doc(db, COMP, 'pareja', 'gastos', g.id), g)); await b.commit(); }
    return faltan.length;
  }
  // ---------- Ahorros en solo lectura, para las apps que lo consultan (Deudas, Impuestos, Inversiones) ----------
  // hayAhorros(): ¿hay copia de Ahorros en este navegador? leerAhorros() → { origen, movs, compartidos }; leerInversiones() → { origen, ops, activos, cuentas, config }; origen: 'local' (este navegador) ·
  // 'nube' (no la hay aquí: se lee de la nube sin guardar nada) · 'sin-cuenta' · 'error' (la nube no responde: no enseñar 0,00 €).
  const hayAhorros = () => Array.isArray((leerLocal('va-ahorros-v1') || {}).movs);
  // Lo de otra app leído de la nube, una vez por cuenta que entra. `vacio` es lo que se devuelve si no se ha podido leer.
  let deLaNube = {};
  async function leerDeLaNube(metodo, vacio, pedir) {
    await sesion;
    const u = nube.user && nube.user.uid; if (!u || !M) return Object.assign({ origen: navigator.onLine === false || (!M && !hayMock()) ? 'error' : 'sin-cuenta' }, vacio);
    const leido = deLaNube; leido[metodo] ||= M.mock ? (async () => (M.mock[metodo] ? M.mock[metodo](u) : vacio))() : pedir(u);
    try { return Object.assign({ origen: 'nube' }, await leido[metodo]); }
    catch (e) { delete leido[metodo]; return Object.assign({ origen: 'error' }, vacio); }
  }
  async function leerAhorros() {
    if (hayAhorros()) return { origen: 'local', movs: leerLocal('va-ahorros-v1').movs, compartidos: (leerLocal('va-ahorros-compartidos') || {}).list || [] };
    return leerDeLaNube('leerAhorros', { movs: [], compartidos: [] }, async u => {
      const [mv, co] = await Promise.all([leerLista(M.fs.collection(db, ROOT, u, 'movs')), leerLista(M.fs.collection(db, COMP, 'pareja', 'gastos'))]);
      const movs = [], compartidos = []; mv.forEach(d => movs.push(...Object.values(d.data().m || {}))); co.forEach(d => compartidos.push(d.data()));
      return { movs: movs.filter(m => m && !m.borrado), compartidos };
    });
  }
  async function leerInversiones() {
    const l = leerLocal('va-inv-v1');
    if (l && Array.isArray(l.ops)) return { origen: 'local', ops: l.ops, activos: l.activos || [], cuentas: l.cuentas || [], config: l.config || {} };
    return leerDeLaNube('leerInversiones', { ops: [], activos: [], cuentas: [], config: {} }, async u => {
      const meta = id => S.leerDoc(M.fs, M.fs.doc(db, ROOT, u, 'inv_meta', id));
      const [cf, ma, op] = await Promise.all([meta('config'), meta('maestros'), leerLista(M.fs.collection(db, ROOT, u, 'inv_ops'))]);
      const m = ma.datos || {}, ops = [], vivos = l => (l || []).filter(x => x && !x.borrado); op.forEach(d => ops.push(...Object.values(d.data().items || {})));
      return { ops: vivos(ops), activos: vivos(m.activos), cuentas: vivos(m.cuentas), config: cf.datos || {} };
    });
  }
  // [K 15-12] Drenado silencioso de notificaciones recibidas en segundo plano (MacroDroid HTTP POST → usuarios/{uid}/ingesta)
  // Solo corre si el módulo Bolsas está activo (si no: 0 lecturas). Borra de ingesta SOLO tras subir a bandeja/items.
  async function drenarIngesta(uid) {
    const u = uid || (nube.user && nube.user.uid);
    if (!u || !M || drenandoIngesta || !modulos().bolsas) return 0;
    drenandoIngesta = true;
    try {
      let docs = [];
      if (M.mock) {
        docs = M.mock.leerIngesta ? (await M.mock.leerIngesta(u)) || [] : [];
      } else if (M.fs && M.fs.getDocs) {
        const snap = await leerLista(colIngesta(u));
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
      const falloSubida = bnPendKeys.some(k => !!st.pend[k]);
      if (ids.length && !falloSubida) {
        if (M.mock) {
          if (M.mock.borrarIngesta) await M.mock.borrarIngesta(u, ids);
        } else if (M.fs && M.fs.writeBatch) {
          for (const trozo of trozos(ids, 400)) {   // Firestore no admite más de 500 por lote
            const b = M.fs.writeBatch(db);
            trozo.forEach(id => b.delete(M.fs.doc(db, ROOT, u, 'ingesta', id)));
            await b.commit();
          }
        }
      }
      return ids.length;
    } catch (e) { return 0; }
    finally { drenandoIngesta = false; }
  }
  // ---------- Sincronización: un motor de VASync por tabla (si una falla, las demás siguen) ----------
  // pref = marca en st.pend (qué falta por subir) · priv / comp = documentos · mock / mockPon = lo que se lee y con qué se escribe en el simulacro de las pruebas
  // purga = qué se limpia pasados DIAS_PURGA días. De la bandeja no se limpia lo descartado que propuso la app (dividendos y staking): volvería a proponerlo.
  const trozos = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));
  const conBorrado = x => Object.assign({ borrado: false }, x);
  const sinBorrado = x => { if (x.borrado !== false) return x; const { borrado, ...r } = x; return r; };   // la nube guarda borrado:false; aquí es no tenerlo
  const tablaImp = (col, pref) => ({ pref, leer: () => ((st.imp ||= {})[col] ||= {}), poner: m => { st.imp[col] = m; }, priv: uid => docImp(uid, col), mock: r => (r.imp || {})[col], mockPon: (uid, x) => M.mock.escribirImp && M.mock.escribirImp(uid, col, conBorrado(x)) });
  const TABLAS = {
    interlocutores: { pref: '', leer: () => st.items, poner: m => { st.items = m; }, priv: docPriv, comp: docComp, mock: r => Object.assign({}, r.priv, r.comp), mockPon: (uid, x) => M.mock.escribir(uid, conBorrado(x)) },
    deudas: { pref: 'deu:', leer: () => (st.deudas ||= {}), poner: m => { st.deudas = m; }, priv: docDeuPriv, comp: docDeuComp, mock: r => Object.assign({}, r.deuPriv, r.deuComp), mockPon: (uid, x) => M.mock.escribirDeuda && M.mock.escribirDeuda(uid, conBorrado(x)) },
    perdidas: tablaImp('perdidas', 'perd:'),
    ejercicios: tablaImp('ejercicios', 'ejer:'),
    rentas: tablaImp('rentas', 'rent:'),
    bienes: tablaImp('bienes', 'bien:'),
    escenarios: Object.assign(tablaImp('escenarios', 'esce:'), { comp: () => M.fs.doc(db, COMP, 'pareja', 'maestros', 'escenarios') }),
    bandeja: { pref: 'bn:', purga: x => x.borrado || (x.estado === 'aceptada' && !(x.apuntado && x.apuntado.deudaId && Date.now() - x.ts < 400 * 864e5)) || (x.estado === 'descartada' && !x.origen), leer: () => (st.bandeja ||= {}), poner: m => { st.bandeja = m; setTimeout(conciliarBandeja, 0); }, priv: docBandeja, mock: r => r.bandeja, mockPon: (uid, x) => M.mock.escribirBandeja && M.mock.escribirBandeja(uid, conBorrado(x)) },
    avisos: { pref: 'av:', purga: x => x.borrado || x.leido, leer: () => (st.avisos ||= {}), poner: ponerAvisos, comp: docAvisosComp, mock: r => r.avisos, mockPon: (uid, x) => M.mock.escribirAviso && M.mock.escribirAviso(conBorrado(x)) },
    notif: { pref: 'ntf:', porClave: true, leer: () => (st.notifComp ||= {}), poner: m => { st.notifComp = m; }, comp: docNotifComp, mock: r => r.notifComp, mockPon: (uid, x, id) => M.mock.escribirNotif && M.mock.escribirNotif(id, x) },
    personas: { pref: 'per:', porClave: true, leer: () => (st.personas ||= {}), poner: m => { st.personas = m; }, comp: docPersonas, mock: r => r.personas, mockPon: (uid, x, id) => M.mock.escribirPersona && M.mock.escribirPersona(id, x) },
    // Un solo registro que ocupa el documento entero (meta/comun)
    ajustes: { pref: '_aj', entero: true, leer: () => (typeof st.ajustes.verAvanzado === 'boolean' ? { _aj: st.ajustes } : {}), poner: m => { st.ajustes = m._aj || {}; }, priv: docAj, mock: r => (r.aj && typeof r.aj.verAvanzado === 'boolean' ? { _aj: r.aj } : {}), mockPon: (uid, x) => M.mock.escribirAj(uid, x) }
  };
  const tablaDe = k => (k === '_aj' ? 'ajustes' : Object.keys(TABLAS).find(t => t !== 'interlocutores' && t !== 'ajustes' && k.startsWith(TABLAS[t].pref)) || 'interlocutores');
  const sinPermiso = e => /permission/i.test((e && (e.code || e.message)) || '');
  // Los pagos de deudas aceptados se guardan 400: con ellos se reconoce el cargo del mes o del año siguiente
  const DIAS_PURGA = 60;   // la detección de avisos repetidos de la bandeja solo compara con el mismo día

  function registros(t, datos) {
    if (TABLAS[t].entero) return datos && typeof datos.verAvanzado === 'boolean' ? { _aj: datos } : {};
    const out = {};
    Object.entries((datos && datos.items) || {}).forEach(([k, x]) => {
      if (TABLAS[t].porClave) { if (x && typeof x === 'object') out[k] = x; }
      else if (x && x.id) out[x.id] = sinBorrado(x);
    });
    return out;
  }
  // Si algo está en lo privado y en lo compartido (lo dejó así una versión anterior), vale lo más reciente.
  const unir = (a, b) => { const out = Object.assign({}, a); Object.keys(b).forEach(id => { if (!out[id] || (Number(b[id].ts) || 0) >= (Number(out[id].ts) || 0)) out[id] = b[id]; }); return out; };
  let leyendoMock = null;
  function crearMotor(t, uid) {
    const T = TABLAS[t], tsLocal = k => Number((T.leer()[k.slice(T.entero ? 0 : T.pref.length)] || {}).ts) || 0; let fuera = {}, purgar = [], subiendo = {}, enNube = {}, enComp = null;   // fuera: lo que se queda aquí sin subir · subiendo: marcas que cubre este ciclo · enNube / enComp: lo recién leído (todo / lo compartido)
    const refs = () => ({ priv: T.priv && T.priv(uid), comp: T.comp && T.comp() });
    async function leerNube() {
      if (M.mock) {
        leyendoMock ||= Promise.resolve(M.mock.leer(uid)).finally(() => { leyendoMock = null; });
        const d = T.mock(await leyendoMock), r = registros(t, T.entero ? d._aj : { items: d }); olvidarPurgado(r, Object.keys(r).length > 0); return { [t]: r };
      }
      const { priv, comp } = refs(), p = priv && await S.leerDoc(M.fs, priv); let c = null;
      if (comp) {
        try { c = await S.leerDoc(M.fs, comp); nube.compartidoOk = true; }
        catch (e) { if (!sinPermiso(e)) throw e; nube.compartidoOk = false; if (!priv) throw e; }   // reglas sin publicar: lo privado sigue y lo compartido se queda pendiente
      }
      const deComp = registros(t, c && c.datos), r = unir(registros(t, p && p.datos), deComp); enComp = c && c.existe ? deComp : null;
      olvidarPurgado(r, !!((p && p.existe) || (c && c.existe)));
      return { [t]: r };
    }
    // Lo que ya estuvo en la nube (sin marca de pendiente) y no está, lo ha limpiado otro dispositivo: no se vuelve a subir.
    function olvidarPurgado(remoto, existe) {
      enNube = remoto; if (!T.purga || !existe) return;
      const l = T.leer(), sobran = Object.keys(l).filter(id => !remoto[id] && !st.pend[T.pref + id]);
      if (sobran.length) { sobran.forEach(id => { delete l[id]; }); guardar(); emitir(); }
    }
    return S.motor({
      nombre: 'comun-' + t, uid, marcas: true, leerNube,
      leerLocal() {
        const l = T.leer(), out = {}, limite = Date.now() - DIAS_PURGA * 864e5; fuera = {}; purgar = []; subiendo = {};
        // Una vez al día; solo si está viejo y resuelto tanto aquí como en la nube
        const caduco = (id, x) => !x || (T.purga(x) && (Number(x.ts) || 0) < limite && !st.pend[T.pref + id]);
        if (T.purga && (st.purga || {})[t] !== hoyIso() && (!M.mock || M.mock.quitarRegistros)) purgar = Object.keys(Object.assign({}, enNube, l)).filter(id => caduco(id, l[id]) && caduco(id, enNube[id]));
        const fueraYa = new Set(purgar);
        Object.keys(l).forEach(id => {
          const x = l[id]; if (!x || fueraYa.has(id)) return;
          // Compartido que no se puede subir, o que el otro ha dejado de compartir: aquí se conserva, pero no se vuelve a compartir solo.
          if (x.compartido && T.priv && (nube.compartidoOk === false || (enComp && !enComp[id] && !st.pend[T.pref + id]))) fuera[id] = x;
          else out[id] = T.porClave || T.entero ? x : sinBorrado(x);
        });
        Object.keys(st.pend).filter(k => tablaDe(k) === t && !fuera[k.slice(T.pref.length)]).forEach(k => { subiendo[k] = tsLocal(k); });
        return { [t]: out };
      },
      borrados: () => ({ [t]: purgar }),
      olvidarBorrados(h) { const l = T.leer(); (h[t] || []).forEach(id => { if (!st.pend[T.pref + id]) delete l[id]; }); (st.purga ||= {})[t] = hoyIso(); guardar(); emitir(); },
      aplicar(f) { T.poner(Object.assign({}, fuera, f[t])); Object.keys(subiendo).forEach(k => { subiendo[k] = tsLocal(k); }); const bien = guardar(); emitir(); return bien; },
      async escribir(cambios, leido) {
        const { subir: sube, borrar: quita } = cambios[t];
        if (M.mock) { for (const id of Object.keys(sube)) await T.mockPon(uid, sube[id], id); if (quita.length) await M.mock.quitarRegistros(t, quita); return; }
        const { priv, comp } = refs(), conComp = comp && nube.compartidoOk !== false;
        if (T.entero) { await S.actualizarDoc(M.fs, db, priv, d => S.aplicarCambios(registros(t, d), cambios[t], leido[t])._aj); return; }
        // Transacción: se relee justo antes de escribir y, si alguien ha tocado lo mismo, se mezcla.
        for (const ids of trozos(Object.keys(sube).concat(quita), 400)) await M.fs.runTransaction(db, async tx => {
          const dp = priv && await tx.get(priv), dc = conComp && await tx.get(comp);
          const enP = registros(t, dp && dp.data()), enC = registros(t, dc && dc.data()), frescos = unir(enP, enC);
          const parte = { subir: {}, borrar: ids.filter(id => !sube[id]) }; ids.forEach(id => { if (sube[id]) parte.subir[id] = sube[id]; });
          const final = S.aplicarCambios(frescos, parte, leido[t]), aP = {}, aC = {}, quitaP = [], quitaC = [];
          ids.forEach(id => {
            const x = final[id], alComp = x && comp && (!priv || x.compartido);
            if (x) (alComp ? aC : aP)[id] = T.porClave ? x : conBorrado(x);
            if (enP[id] && (!x || alComp)) quitaP.push(id);
            if (enC[id] && (!x || !alComp)) quitaC.push(id);
          });
          if (priv) { S.ponerRegistros(M.fs, tx, priv, 'items', aP); S.quitarRegistros(M.fs, tx, priv, 'items', quitaP); }
          if (conComp) { S.ponerRegistros(M.fs, tx, comp, 'items', aC); S.quitarRegistros(M.fs, tx, comp, 'items', quitaC); }
        });
      },
      alEstado(fase, e) {
        const antes = nube.error + nube.compartidoOk; let hecho = false;
        fallos[t] = fase === 'error' ? e : null;
        if (fase === 'ok') {
          Object.keys(subiendo).filter(k => st.pend[k] && tsLocal(k) === subiendo[k]).forEach(k => { delete st.pend[k]; hecho = true; }); if (hecho) guardar();
          if (t === 'personas') { apuntarCuenta(); setTimeout(exigirNombre, 800); }
          if (avisosVistos && nube.estado !== 'ok') { nube.estado = 'ok'; hecho = true; }
        }
        const f = Object.values(fallos).filter(x => x && !(sinPermiso(x) && nube.compartidoOk === false));
        nube.error = !f.length || navigator.onLine === false ? '' : f.some(sinPermiso) ? 'Sin permiso en la nube para el maestro común.' : f.some(x => x.code === 'memoria-llena') ? 'No queda sitio en este navegador.' : 'Sin conexión con la nube; se reintentará.';
        if (hecho || antes !== nube.error + nube.compartidoOk) emitir();
      }
    });
  }
  let fallos = {}, avisosVistos = false;   // avisosVistos: en la primera lectura de la sesión no salta el mensaje flotante de cada aviso
  function ponerAvisos(m) {
    const antes = st.avisos, yo = rolActual(), apps = notifCfg(yo).apps; st.avisos = m;
    if (!avisosVistos) return;
    Object.values(m).filter(x => !antes[x.id] && x.para === yo && x.de !== yo && !x.leido && !x.borrado && (x.prueba || (apps[String(x.modulo || 'ahorros').toLowerCase()] || {}).compartidas))
      .forEach(av => setTimeout(() => window.dispatchEvent(new CustomEvent('va-aviso-pareja', { detail: av })), 0));
  }
  // Lo que trae una copia (o producción): vuelve lo que falta o está borrado y no se toca lo que aquí es más reciente.
  function fusionarRemoto(r) {
    let cambio = false;
    const mezcla = (t, items) => Object.values(items || {}).forEach(x => {
      if (!x || !x.id) return;
      const m = TABLAS[t].leer(), l = m[x.id], revive = r.revivir && l && l.borrado && !l.fusionadoEn && !x.borrado;
      if (l && !revive && (Number(x.ts) || 0) <= (Number(l.ts) || 0)) return;
      m[x.id] = revive ? Object.assign({}, x, { ts: Math.max(Date.now(), (Number(l.ts) || 0) + 1) }) : x;
      st.pend[TABLAS[t].pref + x.id] = 1; cambio = true;
    });
    mezcla('interlocutores', r.priv); mezcla('interlocutores', r.comp); mezcla('deudas', r.deuPriv); mezcla('deudas', r.deuComp);
    mezcla('perdidas', (r.imp || {}).perdidas); mezcla('ejercicios', (r.imp || {}).ejercicios); mezcla('rentas', (r.imp || {}).rentas); mezcla('bienes', (r.imp || {}).bienes); mezcla('escenarios', (r.imp || {}).escenarios);
    if (r.aj && typeof r.aj.verAvanzado === 'boolean' && (Number(r.aj.ts) || 0) > (Number(st.ajustes.ts) || 0)) {
      st.ajustes = Object.assign({ verAvanzado: r.aj.verAvanzado, ts: r.aj.ts }, r.aj.modulos && typeof r.aj.modulos === 'object' ? { modulos: r.aj.modulos } : {}); st.pend._aj = 1; cambio = true;
    }
    if (cambio) { guardar(); programar(); emitir(); }
  }
  // [K 02-01] Recuperar copia: lo de Perfil que no pasa por fusionarRemoto. Criterio: todo lo que se guarda en la copia tiene que poder volver.
  // Siempre: avisos de la campana y mensajes que ya no están. Con ajustes: qué apps se ven, los nombres y qué avisos llegan, como estaban en la copia.
  // Nunca cambia de quién es cada cuenta si ya está apuntado, ni los dispositivos que hoy reciben avisos.
  function reponerComun(c, ajustes) {
    if (!c || typeof c !== 'object') return;
    const ts = Date.now(), uid = (nube.user || {}).uid || '', mia = !uid || !c.uid || c.uid === uid;
    // Cuenta empezada de cero (se perdió todo): vuelve a tener la etiqueta que llevan los datos de la copia, si con la nueva aún no hay nada
    const cp = Object.assign({}, c.personas), vieja = Object.keys(cp).find(r => cp[r] && cp[r].uid && cp[r].uid === uid) || (mia && uid && c.rol) || '', hoy = rolConfirmado();
    if (vieja && hoy && vieja !== hoy && NUEVAS.includes(hoy) && !NUEVAS.includes(vieja) && !deudas(true).some(d => NUEVAS.some(k => k in (d.sentidos || {}))) && !((leerLocal('va-ahorros-compartidos') || {}).list || []).some(g => ((g && g.partes) || []).some(x => NUEVAS.includes(x.e)))) {
      const yo = (st.personas || {})[hoy] || {}; st.personas ||= {};
      Object.keys(st.personas).concat(hoy).forEach(k => { if (NUEVAS.includes(k)) { st.personas[k] = Object.assign({}, st.personas[k], { borrado: true, uid: '', ts }); st.pend['per:' + k] = 1; } });
      Object.keys(cp).concat(vieja).forEach(k => { st.personas[k] = Object.assign({}, cp[k], k === vieja ? { uid, n: (cp[k] || {}).n || 1, nombre: yo.nombre || (cp[k] || {}).nombre || '', por: k } : {}, { ts }); st.pend['per:' + k] = 1; });
      st.rol = vieja; memoPersonas = null;
      if (st.notifComp && st.notifComp[hoy] && !st.notifComp[vieja]) { st.notifComp[vieja] = Object.assign({}, st.notifComp[hoy], { ts }); st.pend['ntf:' + vieja] = 1; }
    }
    // Lo que falta de la campana solo vuelve si no lo quitó la limpieza (DIAS_PURGA): si no, volvería a salir pendiente lo que ya se resolvió
    const falta = (t, l) => Object.values(l || {}).forEach(x => {
      const T = TABLAS[t]; if (!x || !x.id || x.borrado || T.leer()[x.id]) return;
      if ((Number(x.ts) || 0) < ts - DIAS_PURGA * 864e5 && !(x.estado === 'descartada' && x.origen)) return;
      T.leer()[x.id] = x; st.pend[T.pref + x.id] = 1;
    });
    if (mia) falta('bandeja', c.bandeja); falta('avisos', c.avisos);
    const nf = c.notifComp || {};
    st.notifComp ||= {};
    if (nf._cfg && nf._cfg.workerUrl && !pushConfig().workerUrl) { st.notifComp._cfg = Object.assign({}, nf._cfg, { ts }); st.pend['ntf:_cfg'] = 1; }
    Object.keys(nf).forEach(r => { if (r !== '_cfg' && esPersona(r) && !st.notifComp[r] && nf[r]) { st.notifComp[r] = Object.assign({}, nf[r], { ts }); st.pend['ntf:' + r] = 1; } });
    Object.keys(cp).forEach(r => {   // un nombre que falta vuelve siempre; cambiar el que hay, solo con ajustes
      const n = String((cp[r] || {}).nombre || '').trim().slice(0, 24); if (!n || !esPersona(r) || n === nombreGuardado(r) || (nombreGuardado(r) && !(ajustes && mia && puedoNombrar(r)))) return;
      st.personas[r] = Object.assign({}, st.personas[r], { nombre: n, por: (cp[r] || {}).por || rolActual(), ts }); st.pend['per:' + r] = 1;
    });
    if (ajustes && mia) {
      const { ts: nada, ...a } = c.ajustes || {};
      if (typeof a.verAvanzado === 'boolean' && !S.igual(a, (({ ts: t, ...b }) => b)(st.ajustes))) { st.ajustes = Object.assign({}, a, { ts }); st.pend._aj = 1; }
      const yo = rolConfirmado(), suyo = yo && nf[yo], ahora = yo && notifCfg(yo);
      if (suyo && !S.igual(normAppsNotif(suyo), ahora.apps)) setNotifCfg({ apps: normAppsNotif(suyo), canal: ahora.canal || suyo.canal || '' }, yo);
    }
    guardar(); programar(); emitir(); try { conciliarBandeja(); } catch (e) {}
  }
  const pendientes = () => [...new Set(Object.keys(st.pend).map(tablaDe))].map(t => motores[t]).filter(Boolean);
  const subir = () => Promise.all(pendientes().map(m => m.ya()));
  function programar() { pendientes().forEach(m => m.marcar()); }
  async function arrancar() {
    if (!(await cargarSdk())) return;
    const alEntrar = async u => {
      escuchas.forEach(f => { try { f(); } catch (e) {} }); escuchas = [];
      Object.values(motores).forEach(m => m.parar()); motores = {}; fallos = {}; avisosVistos = false; deLaNube = {};
      nube.user = u ? { uid: u.uid, email: u.email || '' } : null; nube.error = '';
      if (!u) { nube.estado = 'sin-cuenta'; alSaberSesion(); emitir(); return; }
      await saberRol(u);
      if (st.uid && st.uid !== u.uid && Object.keys(st.items).length) { nube.estado = 'otra-cuenta'; nube.error = 'Este navegador tiene interlocutores de otra cuenta: no se sincronizan.'; nube.user = null; alSaberSesion(); emitir(); return; }
      st.uid = u.uid; guardar();
      if (u.displayName) apuntar(NOMBRE_KEY, u.displayName);
      alSaberSesion();
      Object.keys(TABLAS).forEach(t => { motores[t] = crearMotor(t, u.uid); });
      const mios = motores; await Promise.all(Object.values(mios).map(m => m.ya()));
      if (motores !== mios) return;   // mientras tanto se ha cerrado la sesión o entrado otra cuenta
      avisosVistos = true;
      if (mios.interlocutores.fase() === 'ok' && mios.ajustes.fase() === 'ok') nube.estado = 'ok';
      emitir();
      await drenarIngesta(u.uid);
      setTimeout(() => { copiaSemanalAuto(false); }, 3500);
      if (M.mock || !M.fs.onSnapshot || motores !== mios) return;
      // En directo: canales y avisos de la pareja (si la nube trae algo que aquí no está, se pone al día esa tabla) y notificaciones del móvil
      const escucha = (t, ref) => M.fs.onSnapshot(ref, snap => {
        const l = TABLAS[t].leer(), r = registros(t, snap.exists() ? snap.data() : null);
        if (Object.keys(r).some(id => !l[id] || (Number(r[id].ts) || 0) > (Number(l[id].ts) || 0))) mios[t].ya();
      }, () => {});
      escuchas.push(escucha('notif', docNotifComp()), escucha('avisos', docAvisosComp()));
      if (/\/Simulador\//i.test(location.pathname)) escuchas.push(escucha('escenarios', TABLAS.escenarios.comp()));
      if (modulos().bolsas) escuchas.push(M.fs.onSnapshot(colIngesta(u.uid), snap => { if (!snap.empty) drenarIngesta(u.uid); }, () => {}));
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
    try { const s = await fs.getDoc(fs.doc(db, 'compartidos', 'pareja', 'maestros', 'escenarios')); Object.assign(imp.escenarios ||= {}, s.exists() ? s.data().items || {} : {}); } catch (e) {}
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
    espejoMap(st.imp.rentas ||= {}, (p.imp && p.imp.rentas) || {}, 'rent:');
    espejoMap(st.imp.bienes ||= {}, (p.imp && p.imp.bienes) || {}, 'bien:');
    espejoMap(st.imp.escenarios ||= {}, (p.imp && p.imp.escenarios) || {}, 'esce:');
    let aj = false;
    if (p.aj && typeof p.aj === 'object') {
      st.ajustes = Object.assign({}, p.aj, { ts: Math.max(now, (Number(st.ajustes && st.ajustes.ts) || 0) + 1) });
      st.pend._aj = 1; aj = true;
    }
    guardar(); programar(); emitir();
    return { ints, deus, perds, ejers, aj };
  }

  // ---------- Cola de órdenes (Comunes → Ahorros → Tareas → Inversiones → Recuerdos → Comunes) ----------
  // Fuera de Test solo existe «restaurar»: vaciar, demo y copiar se rechazan al pedirlas y también al leer la cola, la haya escrito quien la haya escrito.
  const APPS = ['Ahorros', 'Tareas', 'Inversiones', 'Recuerdos'];
  const colaPermite = cmd => esTest || cmd === 'restaurar';
  function colaLeer() { try { const q = JSON.parse(localStorage.getItem(COLA_KEY) || 'null'); return q && colaPermite(q.cmd) && Array.isArray(q.apps) && Date.now() - q.ts < 15 * 60e3 ? q : null; } catch (e) { return null; } }
  function colaGuardar(q) {
    if (q) { const t = JSON.stringify(q); return apuntar(COLA_KEY, t) || (liberarEspacioLocal(true), apuntar(COLA_KEY, t)); }
    try { localStorage.removeItem(COLA_KEY); } catch (e) {} S.base.borrar('cola-datos');
  }
  // Con datos (una copia entera no cabe en localStorage: va a IndexedDB) devuelve una promesa: false si no se han podido dejar listos. Solo pasa por las apps que traen datos.
  function colaPedir(cmd, datos, resComunes, mal) {
    if (!colaPermite(cmd)) return false;
    const apps = datos === undefined ? APPS : APPS.filter(a => datos[a.toLowerCase()]);
    const ir = () => { if (!colaGuardar({ cmd, i: 0, apps, ts: Date.now(), res: {}, resComunes, mal })) return false; location.href = '../' + (apps[0] || 'Comunes') + '/'; return true; };
    return datos === undefined ? ir() : S.base.guardar('cola-datos', datos).then(bien => bien && ir());
  }
  // La llama cada app cuando ya sabe si hay cuenta y ha sincronizado. handlers = {copiar, demo, vaciar, restaurar} → async, devuelven texto; si no han podido, que lancen un error.
  async function colaEjecutar(app, handlers) {
    const q = colaLeer(); if (!q || q.apps[q.i] !== app || q.enCurso === app) return false;
    q.enCurso = app; colaGuardar(q);
    let res, mal = false;
    try {
      const h = handlers && handlers[q.cmd];
      res = h ? (await h(await S.base.leer('cola-datos'))) || 'hecho' : 'no aplica';
      mal = q.cmd === 'restaurar' && /^no aplica/.test(res);
    } catch (e) { res = 'error: ' + (e && e.message || e); mal = true; }
    colaSeguir(app, res, mal);
    return true;
  }
  // mal: la app no ha hecho el encargo (al final, Comunes lo dice)
  function colaSeguir(app, res, mal) {
    const q2 = colaLeer(); if (!q2 || q2.apps[q2.i] !== app) return;   // ya se había dado por perdida
    q2.res = Object.assign({}, q2.res, { [app]: res }); if (mal) q2.mal = (q2.mal || []).concat(app); q2.i++; delete q2.enCurso; delete q2.detalle; colaGuardar(q2);
    const sig = q2.i < q2.apps.length ? q2.apps[q2.i] : 'Comunes';
    setTimeout(() => { location.href = '../' + sig + '/'; }, 300);
  }
  function colaDetalle(txt) {
    const q = colaLeer(); if (!q) return;
    q.detalle = String(txt || '');
    colaGuardar(q);
    const el = document.getElementById('vaColaDet');
    if (el) el.textContent = q.detalle;
  }
  const colaActiva = app => { const q = colaLeer(); return !!(q && q.apps[q.i] === app); };

  // ---------- Pop-ups propios: siempre <dialog> (se ve también encima de otro <dialog>) y registrados en ui.js, que pone la ✕ y los cierra con ✕, tocar fuera, Esc y atrás ----------
  // Lo escrito en un formulario, para saber si se cierra sin guardar
  const huella = el => JSON.stringify([...el.querySelectorAll('input,select')].map(i => i.type === 'checkbox' ? i.checked : i.value));
  const descartar = () => VAUI.confirmar({ titulo: 'Hay cambios sin guardar', ok: 'Descartar', cancelar: 'Seguir', peligro: true });
  function quitar(d) { if (d.open) d.close(); d.remove(); }
  // Ir a otra app desde un pop-up. Dentro de un marco (abrirEnModulo) quien cambia de pantalla es la app de debajo.
  function irA(url) { if (esEmbebido()) parent.postMessage({ va: 'ir-modulo', url }, location.origin); else VAUI.ir(url); }

  // dlg({titulo, texto, campo:{valor, placeholder}, select, check, caracs, botones, ok, cancelar, peligro, soloOk})
  //   → Promise: texto (con campo), objeto (con select, check o caracs), id del botón (con botones), true, o null si se cierra sin aceptar
  function dlg(o) {
    o = o || {};
    return new Promise(res => {
      estilo('vaDlgSt', `#vaDlg input:not([type=checkbox]),#vaDlg select{width:100%;box-sizing:border-box;margin-top:10px;padding:11px 12px;border:1px solid var(--va-borde-campo);border-radius:var(--va-radio-s);font-size:15px;background:var(--va-tarjeta);color:var(--va-texto)}
#vaDlg .slbl{display:block;font-size:12.5px;color:var(--va-suave);margin-top:10px;margin-bottom:-6px}
#vaDlg .cbox{margin-top:12px}#vaDlg .cchips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
#vaDlg .cchip{display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:99px;background:var(--va-marca-tenue);color:var(--va-marca);font-size:13px;font-weight:600}
#vaDlg .cchip.her{background:var(--va-gris-tenue);color:var(--va-suave);font-weight:500}
#vaDlg .cchip button{border:0;padding:0 2px;background:none;color:inherit;font-size:13px;line-height:1;cursor:pointer}
#vaDlg .crow{display:flex;gap:6px;margin-top:8px}#vaDlg .crow input{margin-top:0;flex:1;padding:9px 10px;font-size:14px}#vaDlg .crow button{flex:none}`);
      const d = document.createElement('dialog'); d.id = 'vaDlg'; d.className = 'va-dialogo';
      const hasCaracs = !!(o.caracs && typeof o.caracs === 'object');
      const hasBtns = Array.isArray(o.botones) && o.botones.length > 0;
      const boton = (clase, texto, extra) => `<button type="button" class="${esc(clase)} va-btn${/\bred\b/.test(clase) ? ' peligro' : /\bsi\b/.test(clase) ? '' : ' sec'}"${extra || ''}>${esc(texto)}</button>`;
      const btnsHtml = hasBtns
        ? o.botones.map(b => boton(b.clase || 'no', b.texto || '', ` data-btn-id="${esc(b.id)}"`)).join('')
        : (o.soloOk ? '' : boton('no', o.cancelar || 'Cancelar')) + boton('si' + (o.peligro ? ' red' : ''), o.ok || 'Aceptar');
      d.innerHTML = `${o.titulo ? `<div class="va-tit">${esc(o.titulo)}</div>` : ''}${o.texto ? `<div class="va-txt">${esc(o.texto)}</div>` : ''}
        ${o.campo ? `<input type="text" value="${esc(o.campo.valor || '')}" placeholder="${esc(o.campo.placeholder || '')}">` : ''}
        ${o.select ? `${o.select.label ? `<label class="slbl">${esc(o.select.label)}</label>` : ''}<select data-sel>${(o.select.opciones || []).map(op => `<option value="${esc(op.value)}"${op.value === o.select.valor ? ' selected' : ''}>${esc(op.label)}</option>`).join('')}</select>` : ''}
        ${o.check ? `<label style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:14px;cursor:pointer"><input type="checkbox" data-chk style="width:18px;height:18px;margin:0"${o.check.valor ? ' checked' : ''}>${esc(o.check.texto || '')}</label>` : ''}
        ${hasCaracs ? `<div class="cbox"><label class="slbl" style="margin-top:0;margin-bottom:0">${esc(o.caracs.label || 'Características opcionales')}</label><div class="cchips" data-carac-chips></div><div class="crow"><input type="text" data-carac-inp placeholder="${esc(o.caracs.placeholder || 'Ej. Ubicación…')}" autocomplete="off"><button type="button" class="va-btn sec" data-carac-add title="Añadir característica">+</button></div></div>` : ''}
        <div class="va-pie">${btnsHtml}</div>`;
      document.body.appendChild(d);
      unificarSelects(d);
      const inp = d.querySelector('input[type=text]:not(.va-mc-sel-inp):not([data-carac-inp])');
      const fin = v => { quitar(d); res(v); };
      const chk = d.querySelector('[data-chk]');
      const sel = d.querySelector('[data-sel]');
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
        const chipsBox = d.querySelector('[data-carac-chips]');
        const cInp = d.querySelector('[data-carac-inp]');
        const renderChips = () => {
          chipsBox.innerHTML =
            cHer.map(x => `<span class="cchip her" title="Heredada de la lista">${esc(x)}</span>`).join('') +
            cList.map((x, i) => `<span class="cchip">${esc(x)}<button type="button" data-carac-del="${i}" aria-label="Quitar ${esc(x)}">✕</button></span>`).join('');
          chipsBox.querySelectorAll('[data-carac-del]').forEach(b => b.onclick = () => { cList.splice(Number(b.dataset.caracDel), 1); renderChips(); });
        };
        const commitCarac = () => { if (!cInp.value.trim()) return; addCarac(cInp.value); cInp.value = ''; renderChips(); cInp.focus(); };
        d.querySelector('[data-carac-add]').onclick = commitCarac;
        cInp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); commitCarac(); } });
        renderChips();
      }
      const ok = () => {
        if (hasCaracs) { const cInp = d.querySelector('[data-carac-inp]'); if (cInp && cInp.value.trim()) addCarac(cInp.value); }
        if (inp) {
          const v = inp.value.trim(); if (!v) { inp.focus(); return; }
          if (chk || sel || hasCaracs) fin(Object.assign({ texto: v }, chk ? { check: chk.checked } : {}, sel ? { select: sel.value } : {}, hasCaracs ? { caracs: cList.slice() } : {}));
          else fin(v);
        } else if (chk || sel || hasCaracs) {
          fin(Object.assign({}, chk ? { check: chk.checked } : {}, sel ? { select: sel.value } : {}, hasCaracs ? { caracs: cList.slice() } : {}));
        } else fin(true);
      };
      // Intro acepta, salvo sobre un botón: ahí hace lo que diga el botón (con «Cancelar» enfocado, cancelar)
      d.addEventListener('keydown', e => {
        if (e.key !== 'Enter' || hasBtns || e.target.closest('button,[data-carac-inp]')) return;
        e.preventDefault(); ok();
      });
      const si = d.querySelector('.si'), no = d.querySelector('.no');
      if (hasBtns) d.querySelectorAll('[data-btn-id]').forEach(b => b.onclick = () => fin(b.dataset.btnId));
      else { si.onclick = ok; if (no) no.onclick = () => fin(null); }
      const lleva = () => huella(d) + cList.join(), antes = lleva();
      VAUI.popup(d, { cerrar: async () => { if (lleva() === antes || await descartar()) fin(o.soloOk ? true : null); } });
      // Con algo que borrar o varios botones, Intro no debe caer sobre el que borra
      (inp || ((o.peligro || hasBtns) && d.querySelector('.va-pie button:not(.red)')) || si || d.querySelector('[data-btn-id]')).autofocus = true;
      d.showModal();
    });
  }

  // ---------- Editor ÚNICO de interlocutor (regla global 4 [K 08-12]): lo usan Comunes, Inversiones (plataformas) y quien cree uno ----------
  // editarInterlocutor(x | null, {roles:['plataforma'], nombre}) → Promise<id | null>. Cambiar aquí = cambia en todas las apps.
  function editarInterlocutor(x, o) {
    o = o || {};
    return new Promise(res => {
      if (x && x.sistema) { dlg({ texto: `${x.nombre} es una de las dos personas de la app: su nombre se cambia en Perfil › Mis datos.`, soloOk: true, ok: 'Vale' }).then(() => res(null)); return; }
      estilo('vaIntSt', `#vaInt{inset:auto 0 0;margin:0 auto;border:0}#vaInt::backdrop{background:var(--va-velo)}
#vaInt label.f{display:block;font-size:.8rem;color:var(--va-suave);margin:10px 0 4px}
#vaInt input[type=text],#vaInt input[type=date],#vaInt select{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid var(--va-borde-campo);border-radius:var(--va-radio-s);font-size:15px;background:var(--va-tarjeta);color:var(--va-texto)}
#vaInt input[type=date]{padding:8px 10px;font-size:14px}
#vaInt .chk{display:flex;align-items:center;gap:10px;font-weight:600;cursor:pointer;margin:0}#vaInt .chk input{width:20px;height:20px;accent-color:var(--va-marca)}
#vaInt .roles{display:flex;gap:14px;flex-wrap:wrap}#vaInt .sm{font-size:.8rem;color:var(--va-suave);margin-top:8px}
#vaInt .w8{margin-top:10px;padding:10px;border:1px solid var(--va-borde);border-radius:var(--va-radio-s);background:var(--va-fondo)}
#vaInt .va-btn{display:block;width:100%;margin-top:12px;padding:12px}#vaInt [data-del]{background:var(--va-mal-fondo);color:var(--va-mal)}#vaInt [hidden]{display:none!important}`);
      const rolesIni = x ? (x.roles || []) : (o.roles || []);
      const uso = x ? enUso(x.id) : [];
      const enComunes = /\/Comunes\//i.test(location.pathname);
      const navBtns = [];
      if (x && !x.sistema) {
        if (!enComunes) navBtns.push({ lbl: '👤 Ver en Perfil', url: '../Comunes/#int=' + encodeURIComponent(x.id) });
        else {
          if ((x.roles || []).includes('plataforma')) navBtns.push({ lbl: '📈 Ver en Inversiones', url: '../Inversiones/#tab=operaciones&cuenta=' + encodeURIComponent(x.id) });
          if (deudas().some(d => d.interlocutorId === x.id)) navBtns.push({ lbl: '🤝 Ver en Deudas', url: '../Deudas/#int=' + encodeURIComponent(x.id) });
        }
      }
      const d = document.createElement('dialog'); d.id = 'vaInt'; d.className = 'va-hoja';
      d.innerHTML = `<div class="va-cab"><span>${esc(x ? x.nombre : 'Nuevo interlocutor')}</span><button type="button" class="va-x" aria-label="Cerrar">✕</button></div>
        <label class="f">Nombre</label><input type="text" data-k="nombre" maxlength="80" autocomplete="off" value="${esc(x ? x.nombre : (o.nombre || ''))}">
        <label class="f">Roles</label><div class="roles">${['plataforma', 'acreedor', 'deudor', 'cuenta'].map(r => `<label class="chk"><input type="checkbox" data-rol="${r}"${rolesIni.includes(r) ? ' checked' : ''}>${{ plataforma: 'Plataforma', acreedor: 'Acreedor', deudor: 'Deudor', cuenta: 'Bolsa / Cuenta' }[r]}</label>`).join('')}</div>
        <div data-plat><label class="f">Fiscalidad</label><select data-k="fisc"><option value="blanco">Blanco</option><option value="negro">Negro</option></select>
          <label class="f">Divisa</label><select data-k="div"><option>EUR</option><option>USD</option><option>GBP</option><option>CHF</option></select>
          <div class="w8">
            <label class="chk"><input type="checkbox" data-k="w8Activo"${(x && x.w8ben && x.w8ben.activo) ? ' checked' : ''}>W-8BEN activo (retención EE. UU. 15 % en vez de 30 %)</label>
            <div data-w8-dates style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px"${(x && x.w8ben && x.w8ben.activo) ? '' : ' hidden'}>
              <div><label class="f" style="margin-top:0">Fecha de alta</label><input type="date" data-k="w8Desde" value="${esc((x && x.w8ben && x.w8ben.desde) || '')}"></div>
              <div><label class="f" style="margin-top:0">Caducidad</label><input type="date" data-k="w8Hasta" value="${esc((x && x.w8ben && x.w8ben.hasta) || '')}"></div>
            </div>
            <div class="sm" style="margin-top:6px">El W-8BEN se presenta por bróker y caduca el 31 de diciembre del 3.er año tras la firma.</div>
          </div></div>
        <div data-cta style="margin-top:10px"><label class="chk"><input type="checkbox" data-k="exentoIrpf"${(x ? x.exentoIrpf : o.exentoIrpf) ? ' checked' : ''}>Exento de IRPF (p. ej. Cobee · nómina en especie, sin saldo líquido en Patrimonio)</label></div>
        <label class="chk" style="margin-top:12px"><input type="checkbox" data-k="comp"${(x ? x.compartido : o.compartido) ? ' checked' : ''}>Compartido (lo ve también tu pareja)</label>
        <div class="sm">${uso.length ? 'En uso en este navegador: ' + esc(uso.join(' · ')) + ' (no se puede borrar).' : ''}</div>
        ${x ? `<label class="f">Fusionar con (este desaparece y su nombre queda como alias de aquel; para juntar duplicados)</label><select data-k="fus"><option value="">— no fusionar —</option>${lista().filter(y => y.id !== x.id && !y.sistema).map(y => `<option value="${esc(y.id)}">${esc(y.nombre)}</option>`).join('')}</select>` : ''}
        <button type="button" class="va-btn" data-ok>${o.volver ? 'Guardar y volver' : 'Guardar'}</button>${navBtns.map((nb, i) => `<button type="button" class="va-btn sec" data-nav="${i}">${esc(nb.lbl)}</button>`).join('')}${x && !uso.length ? '<button type="button" class="va-btn" data-del>Borrar</button>' : ''}`;
      document.body.appendChild(d);
      const q = s => d.querySelector(s);
      q('[data-k="fisc"]').value = (x && x.fiscalidad) || 'blanco'; q('[data-k="div"]').value = (x && x.divisa) || 'EUR';
      unificarSelects(d);
      const platVis = () => {
        q('[data-plat]').hidden = !q('[data-rol="plataforma"]').checked;
        if (q('[data-cta]')) q('[data-cta]').hidden = !q('[data-rol="cuenta"]').checked;
      };
      d.querySelectorAll('[data-rol]').forEach(c => { c.onchange = platVis; }); platVis();
      const w8Chk = q('[data-k="w8Activo"]'), w8Dates = q('[data-w8-dates]'), w8Desde = q('[data-k="w8Desde"]'), w8Hasta = q('[data-k="w8Hasta"]');
      if (w8Chk && w8Dates) w8Chk.onchange = () => { w8Dates.hidden = !w8Chk.checked; };
      if (w8Desde && w8Hasta) w8Desde.onchange = () => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(w8Desde.value) && !w8Hasta.value) {
          w8Hasta.value = (Number(w8Desde.value.slice(0, 4)) + 3) + '-12-31';
        }
      };
      const fin = v => { quitar(d); res(v); };
      const antes = huella(d), sinPerder = async () => huella(d) === antes || await descartar();
      VAUI.popup(d, { cerrar: async () => { if (await sinPerder()) fin(null); } });
      d.querySelectorAll('[data-nav]').forEach(b => { b.onclick = async () => { if (await sinPerder()) { quitar(d); irA(navBtns[+b.dataset.nav].url); } }; });
      q('[data-ok]').onclick = () => {
        const nombre = q('[data-k="nombre"]').value.trim(); if (!nombre) { q('[data-k="nombre"]').focus(); return; }
        const roles = [...d.querySelectorAll('[data-rol]:checked')].map(c => c.dataset.rol);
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
      q('[data-k="nombre"]').autofocus = true;
      d.showModal();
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
    estilo('vaMcSt', `.va-mc-inp{padding-right:26px!important;text-overflow:ellipsis;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%2356657b' d='M2.2 4.1 6 7.9l3.8-3.8.9.9L6 9.7 1.3 5z'/%3E%3C/svg%3E")!important;background-repeat:no-repeat!important;background-position:right 8px center!important;background-size:11px 11px!important}
.va-mc-inp:disabled{opacity:.65;cursor:default}
.va-mc{position:fixed;z-index:var(--va-capa-pop);background:var(--va-tarjeta);border:1px solid var(--va-borde-campo);border-radius:12px;box-shadow:var(--va-sombra-alta);max-height:240px;overflow-y:auto;font-family:var(--va-letra)}
.va-mc[hidden]{display:none}
.va-mc button{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;text-align:left;border:0;background:transparent;padding:10px 12px;font-size:14.5px;color:var(--va-texto);cursor:pointer;border-bottom:1px solid var(--va-gris-tenue)}
.va-mc button:last-child{border-bottom:0}
.va-mc button:hover,.va-mc button:active{background:var(--va-gris-tenue)}
.va-mc button.on{background:var(--va-marca-tenue);color:var(--va-marca);font-weight:700}
.va-mc button.va-mc-ind{padding-left:24px;font-size:13.5px}
.va-mc button .va-mc-sub{font-size:11.5px;color:var(--va-suave);font-weight:500;flex:none}
.va-mc button.va-mc-new{color:var(--va-marca);font-weight:700;background:var(--va-fondo);justify-content:flex-start}
.va-mc button.va-mc-new:hover{background:var(--va-marca-tenue)}`);
    const host = inp.closest('dialog') || document.body;
    if (inp.id) { const old = document.querySelector('.va-mc[data-mc-for="' + inp.id + '"]'); if (old) old.remove(); }
    const box = document.createElement('div');
    box.className = 'va-mc'; box.hidden = true;
    if (inp.id) box.dataset.mcFor = inp.id;
    host.appendChild(box);
    VAUI.popup(box, { x: false, fuera: false, foco: false });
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
  // abrirEnModulo('Ahorros', 'editar=<id>', alCerrar). La app destino llama a embebido('#suHoja', error, datos) y avisa al cerrarla; datos() = lo que devuelve, p. ej. { id }.
  function abrirEnModulo(app, hash, alCerrar) {
    const fr = document.createElement('iframe');
    fr.src = '../' + app + '/#' + hash; fr.title = 'Editar';
    fr.setAttribute('allowtransparency', 'true');
    fr.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:var(--va-capa-pop);background:transparent;color-scheme:normal';
    const fin = ev => {
      if (!fr.isConnected) { window.removeEventListener('message', fin); return; }   // cerrado con atrás antes de que terminara de cargar
      if (ev.source !== fr.contentWindow || !ev.data) return;
      const url = ev.data.va === 'ir-ahorros' ? '../Ahorros/#fecha=' + encodeURIComponent(ev.data.fecha || '') + (ev.data.id ? '&mov=' + encodeURIComponent(ev.data.id) : '')
        : ev.data.va === 'ir-modulo' ? ev.data.url : '';
      if (!url && ev.data.va !== 'edit-cerrado') return;
      window.removeEventListener('message', fin);
      if (url) { fr.remove(); VAUI.ir(url); return; }
      fr.style.visibility = 'hidden'; fr.style.pointerEvents = 'none';
      if (ev.data.id) { st = cargar(); emitir(); }   // lo recién creado en el marco, sin esperar al evento «storage»
      try { if (alCerrar) alCerrar(ev.data); } catch (e) {}
      setTimeout(() => { fr.remove(); try { if (alCerrar) alCerrar({ tarde: true }); } catch (e) {} }, 6000);   // deja unos segundos para subir a la nube
    };
    window.addEventListener('message', fin);
    document.body.appendChild(fr);
    VAUI.popup(fr, { x: false, fuera: false, foco: false });
    return fr;
  }
  const esEmbebido = () => document.documentElement.classList.contains('va-emb');
  function embebido(sel, error, datos) {
    if (!esEmbebido()) return false;
    const avisa = extra => { try { parent.postMessage(Object.assign({ va: 'edit-cerrado' }, extra || {}), location.origin); } catch (e) {} };
    if (error) { avisa({ error }); return true; }
    const el = document.querySelector(sel); if (!el) { avisa({ error: 'sin-hoja' }); return true; }
    new MutationObserver(() => { if (el.hidden) avisa(datos && datos()); }).observe(el, { attributes: true, attributeFilter: ['hidden'] });
    return true;
  }

  // ---------- [K 02-01] Pestañas y calendarios, iguales en todas las apps ----------
  // Botones nav [data-tab] y bloques [data-page]; la primera es Inicio. Atrás: desde otra pestaña vuelve a Inicio y desde Inicio sale. Una sola entrada de historial ({ pest }), debajo de las de los pop-ups (ui.js).
  function pestanas(alCambiar) {
    const bots = [...document.querySelectorAll('nav.tabs [data-tab]')], ini = bots[0].dataset.tab;
    let act = ini, esperando = false;   // esperando: hay un viaje del historial a medias o la entrada de un pop-up por retirar
    function cuadrar() {
      const h = history.state || {}, p = act === ini ? '' : act;
      if (esEmbebido() || esperando || (h.pest || '') === p) return;
      if (h.vaui) esperando = true;
      else if (!p) { esperando = true; history.back(); }
      else history[h.pest ? 'replaceState' : 'pushState'](Object.assign({}, h, { pest: p }), '');
    }
    function ir(t) {
      act = bots.some(b => b.dataset.tab === t) ? t : ini;
      document.querySelectorAll('[data-page]').forEach(p => { p.hidden = p.dataset.page !== act; });
      bots.forEach(b => { const si = b.dataset.tab === act; b.classList.toggle('on', si); if (si) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
      cuadrar(); if (alCambiar) alCambiar(act); window.scrollTo(0, 0);
    }
    bots.forEach(b => { b.onclick = () => ir(b.dataset.tab); });
    window.addEventListener('popstate', e => {
      const h = e.state || {}; if (h.vaui) return;
      if (esperando) { esperando = false; cuadrar(); return; }
      if ((h.pest || ini) !== act) ir(h.pest || ini);
    });
    return { ir, actual: () => act, arrancar: () => ir(esEmbebido() ? ini : pestInicial() || ini) };
  }
  const MES_LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const calEstilo = () => estilo('va-cal-css', `.va-calnav{display:flex;align-items:center;gap:8px;margin-bottom:10px}.va-calnav b{flex:1;text-align:center;color:var(--va-marca)}.va-calnav button{border:0;background:var(--va-gris-tenue);color:var(--va-marca);border-radius:10px;width:40px;height:36px;font-size:1.1rem;cursor:pointer}.va-calnav button:disabled{opacity:.35}
.va-cal{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;text-align:center}.va-cal.ano{grid-template-columns:repeat(4,1fr);gap:6px}.va-cal i{font-style:normal;font-size:.7rem;color:var(--va-suave)}
.va-cal button{border:1.5px solid transparent;background:none;color:var(--va-texto);font:inherit;font-size:.85rem;border-radius:10px;min-height:40px;padding:2px;cursor:pointer}.va-cal.ano button{background:var(--va-gris-tenue);min-height:44px}
.va-cal .mal{background:var(--va-mal-fondo)!important;color:var(--va-mal);font-weight:700}.va-cal .bien{background:var(--va-bien-fondo)!important;color:var(--va-bien);font-weight:700}.va-cal .info{background:var(--va-info-fondo)!important;color:var(--va-info);font-weight:700}.va-cal .aviso{background:var(--va-aviso-fondo)!important;color:var(--va-aviso);font-weight:700}
.va-cal .prev{border:1.5px dashed currentColor}.va-cal .hoy{text-decoration:underline;font-weight:800}.va-cal .sel{outline:2.5px solid var(--va-marca);outline-offset:1px}`);
  const calCabeza = (txt, ant, sig) => `<div class="va-calnav"><button type="button" data-paso="-1" aria-label="Anterior"${ant ? '' : ' disabled'}>‹</button><b aria-live="polite">${txt}</b><button type="button" data-paso="1" aria-label="Siguiente"${sig ? '' : ' disabled'}>›</button></div>`;
  // Un mes: o = { mes: 'AAAA-MM', dias: { 'AAAA-MM-DD': 'mal|bien|info|aviso [prev]' }, sel, min, max ('AAAA-MM'), alMes(mes), alDia(fecha) }. prev = previsto, aún no ha pasado
  function calMes(el, o) {
    calEstilo();
    const [y, m] = o.mes.split('-').map(Number), n = new Date(y, m, 0).getDate(), hueco = (new Date(y, m - 1, 1).getDay() + 6) % 7, hoy = new Date().toLocaleDateString('sv');
    const otro = k => { const d = new Date(y, m - 1 + k, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
    el.innerHTML = calCabeza(MES_LARGO[m - 1] + ' ' + y, !o.min || otro(-1) >= o.min, !o.max || otro(1) <= o.max) + '<div class="va-cal">' + 'LMXJVSD'.split('').map(x => `<i aria-hidden="true">${x}</i>`).join('') + '<i></i>'.repeat(hueco)
      + Array.from({ length: n }, (_, i) => { const f = o.mes + '-' + String(i + 1).padStart(2, '0'), k = (o.dias || {})[f] || ''; return `<button type="button" data-dia="${f}" class="${k}${f === hoy ? ' hoy' : ''}${f === o.sel ? ' sel' : ''}" aria-pressed="${f === o.sel}" aria-label="${i + 1} de ${MES_LARGO[m - 1]}${k ? ', con apuntes' : ''}">${i + 1}</button>`; }).join('') + '</div>';
    el.querySelectorAll('[data-paso]').forEach(b => { b.onclick = () => o.alMes(otro(Number(b.dataset.paso))); });
    el.querySelectorAll('[data-dia]').forEach(b => { b.onclick = () => o.alDia(b.dataset.dia === o.sel ? '' : b.dataset.dia); });
  }
  // Un año: o = { anio, meses: { 1…12: clase }, sel (1…12), min, max (años), alAno(anio), alMes(n) }
  function calAno(el, o) {
    calEstilo();
    const d = new Date(), esMes = n => o.anio === d.getFullYear() && n === d.getMonth() + 1;
    el.innerHTML = calCabeza(o.anio, !o.min || o.anio > o.min, !o.max || o.anio < o.max) + '<div class="va-cal ano">' + MES_LARGO.map((t, i) => `<button type="button" data-mes="${i + 1}" class="${(o.meses || {})[i + 1] || ''}${esMes(i + 1) ? ' hoy' : ''}${o.sel === i + 1 ? ' sel' : ''}" aria-pressed="${o.sel === i + 1}" aria-label="${t}${(o.meses || {})[i + 1] ? ', con apuntes' : ''}">${t[0].toUpperCase() + t.slice(1, 3)}</button>`).join('') + '</div>';
    el.querySelectorAll('[data-paso]').forEach(b => { b.onclick = () => o.alAno(o.anio + Number(b.dataset.paso)); });
    el.querySelectorAll('[data-mes]').forEach(b => { b.onclick = () => o.alMes(Number(b.dataset.mes) === o.sel ? 0 : Number(b.dataset.mes)); });
  }

  // ---------- Reproductor de vídeo unificado VidaAdulta [K 29-12] ----------
  // Todos los <video> de cualquier app pasan por aquí: sin menú 3 puntitos ni fullscreen nativo de Chrome (sin cartel kiuks.github.io),
  // ocultando el icono [ ] gris nativo, permitiendo Cast/TV (sin noremoteplayback) y con ⛶ + doble clic.
  // En vídeos de Inicio (fullscreen:true), entra en Fullscreen API real (oculta barra navegación Android) y auto-oculta ⤡ tras 2,5 s.
  function asegurarEstiloVideo() {
    estilo('vaVidCss', 'video[controlsList*="nofullscreen"]::-webkit-media-controls-fullscreen-button{display:none!important}'
      + '.hv-exit-fs{transition:opacity .35s ease}'
      + '.hv-fs-idle .hv-exit-fs{opacity:0!important;pointer-events:none!important}');
  }
  function videoHtml(opts) {
    asegurarEstiloVideo();
    opts = opts || {};
    const attrs = [
      opts.id ? `id="${esc(opts.id)}"` : '',
      opts.cls ? `class="${esc(opts.cls)}"` : '',
      opts.controls === false ? '' : 'controls',
      'controlsList="nodownload noplaybackrate nofullscreen"',
      'disablePictureInPicture',
      'playsinline',
      opts.autoplay ? 'autoplay' : '',
      opts.muted ? 'muted' : '',
      opts.loop ? 'loop' : '',
      opts.preload ? `preload="${esc(opts.preload)}"` : '',
      opts.poster ? `poster="${esc(opts.poster)}"` : '',
      opts.src ? `src="${esc(opts.src)}"` : ''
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
      VAUI.popup(container, { clase: fsCls, x: false, fuera: false, foco: false, cerrar: () => salirVideoFs(container, fsCls) });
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
        v.style.cssText = 'position:fixed;inset:0;z-index:1300;background:var(--va-fondo);display:flex;align-items:center;justify-content:center;font-family:var(--va-letra);color:var(--va-texto)';
        document.body.appendChild(v);
      }
      const pasos = ['Comunes'].concat(q2.apps), hecho = k => k === 'Comunes' ? true : q2.apps.indexOf(k) < q2.i;
      const pct = Math.round(100 * (q2.i + 1) / (q2.apps.length + 1));
      v.innerHTML = `<div style="width:100%;max-width:360px;padding:20px;text-align:center">
        <div style="font-weight:800;font-size:17px;color:var(--va-marca)">${COLA_NOM[q2.cmd] || q2.cmd}</div>
        <div style="font-size:13px;color:var(--va-suave);margin:4px 0 8px">Trabajando… no cierres la app</div>
        <div id="vaColaDet" style="font-size:12px;color:var(--va-marca);font-weight:600;min-height:16px;margin-bottom:8px">${q2.detalle || ''}</div>
        <div style="height:8px;background:var(--va-borde);border-radius:6px;overflow:hidden"><div style="height:100%;width:${pct}%;background:var(--va-marca);transition:width .4s"></div></div>
        <div style="text-align:left;margin-top:14px;font-size:14px;line-height:1.9">${pasos.map(k => `<div>${hecho(k) ? '✔' : (k === q2.apps[q2.i] ? '⏳' : '·')} ${k === 'Comunes' ? 'Perfil' : k}</div>`).join('')}</div></div>`;
    };
    // Nunca se queda colgada: si la app no empieza en 40 s, o lleva 2 min sin dar noticias, se apunta y se sigue con la siguiente.
    // Si se ha cerrado a medias y se vuelve por otra pantalla, se retoma donde iba.
    const app = q.apps[q.i], aqui = new RegExp('/' + app + '(/|$)').test(location.pathname); let desde = Date.now(), visto = '';
    const vigila = () => {
      const q2 = colaLeer(); if (!q2 || q2.apps[q2.i] !== app) return;
      const v = (q2.enCurso || '') + (q2.detalle || ''); if (v !== visto) { visto = v; desde = Date.now(); }
      if (!aqui) { if (!esEmbebido()) location.href = swRoot() + app + '/'; return; }
      if (Date.now() - desde > (q2.enCurso === app ? 120000 : 40000)) colaSeguir(app, q2.enCurso === app ? 'no ha terminado a tiempo' : 'no ha respondido: aquí no se ha hecho nada', true);
    };
    const go = () => { pintar(); setInterval(() => { pintar(); vigila(); }, 700); };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
  }
  colaVelo();

  // ---------- Deudas: lo que queda por pagar o cobrar (lo usan Deudas y el Patrimonio de Ahorros) ----------
  // Meses entre dos fechas. Un pago unos días antes o después cuenta como el mes entero, que es como lo cobra el banco.
  function mesesEntre(a, b) {
    const [ya, ma, da] = String(a).split('-').map(Number), [yb, mb, db] = String(b).split('-').map(Number);
    const n = (yb - ya) * 12 + mb - ma + (Math.min(db, 30) - Math.min(da, 30)) / 30, e = Math.round(n);
    return Math.max(0, Math.abs(n - e) <= 0.2 ? e : n) || 0;
  }
  // [K 31-12] Con interés anual, cada pago se reparte solo: intereses = lo que ha generado lo pendiente desde el pago anterior (interés / 12 al mes);
  // el resto baja la deuda. Es una propuesta: lo corregido a mano manda y vive en la ficha, d.intereses = { idMovimiento: € de los dos }.
  function repartirPagos(d, ms, capital) {
    const r2 = n => Math.round(n * 100) / 100, tasa = Math.max(0, Number(d.interes) || 0) / 1200, manuales = d.intereses || {}, out = {};
    let antes = '', generado = 0;
    ms.slice().sort((a, b) => a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.tipo === 'deuda' ? 0 : 1) - (b.tipo === 'deuda' ? 0 : 1)).forEach(m => {
      const importe = Number(m.importe) || 0;
      generado += capital * tasa * (antes ? mesesEntre(antes, m.fecha) : 1);   // sin fecha del préstamo, el primer pago lleva un mes
      antes = m.fecha;
      if (m.tipo === 'deuda') { capital += importe; return; }
      // Lo que pasa de saldar la deuda también es interés (al liquidarla antes de que venza el mes)
      const propuesto = r2(Math.min(importe, tasa && capital > 0 ? Math.max(generado, importe - capital) : generado)), manual = typeof manuales[m.id] === 'number';
      const interes = manual ? r2(Math.min(importe, manuales[m.id] * (m.total > 0 ? importe / m.total : 1))) : propuesto;
      const sobra = capital > 0 ? r2(Math.max(0, importe - capital - (manual ? interes : generado))) : 0;   // lo que pasa de todo lo que se debía ese día, intereses incluidos
      generado = manual ? 0 : Math.max(0, generado - interes);
      capital = Math.max(0, capital - (importe - interes));
      out[m.id] = { interes, capital: r2(importe - interes), propuesto, manual, sobra };
    });
    return out;
  }
  // La cabecera guarda el importe inicial de los dos. En una deuda compartida con un tercero, aquí todo es mi parte: la que dicen
  // sus movimientos o, si no hay, la mitad. Un préstamo entre nosotros (sin interlocutor) es entero de cada uno.
  // lista: [{ deudaId, tipo: 'deuda' | 'amortizacion', fecha, importe: mi parte, total: lo de los dos (solo en los compartidos) }]
  function saldoDeuda(d, lista) {   // devuelve además pagos: { idMovimiento: { interes, capital, propuesto, manual } }, en mi parte
    const r2 = n => Math.round((Number(n) || 0) * 100) / 100, suma = (l, k) => l.reduce((t, m) => t + (Number(m[k]) || 0), 0);
    const ms = lista.filter(m => m.deudaId === d.id), de = t => ms.filter(m => m.tipo === t), prestado = de('deuda'), pagos = de('amortizacion');
    const reparto = [prestado, pagos].map(l => l.filter(m => m.total > 0)).find(l => l.length);
    const parte = !d.compartido || !d.interlocutorId ? 1 : reparto ? suma(reparto, 'importe') / suma(reparto, 'total') : 0.5;
    const prin = r2(d.principal * parte), dado = r2(suma(prestado, 'importe'));
    // Sin ningún movimiento de préstamo, se debe el importe inicial; con ellos, lo que suman (el inicial puede ser de antes de usar la app),
    // salvo que al apuntar el primero se dijera que se suma al inicial ('suma') o que es parte de él ('parte')
    const debia = !prestado.length ? prin : d.conInicial === 'suma' ? r2(prin + dado) : d.conInicial === 'parte' ? Math.max(prin, dado) : dado;
    const rep = repartirPagos(d, ms, r2(debia - dado));
    const pagado = r2(Object.values(rep).reduce((t, x) => t + x.capital, 0));   // lo que baja la deuda: los intereses no
    const inicial = Math.max(prin, debia);
    const pendiente = d.estado === 'cerrada' && !prestado.length ? 0 : Math.max(0, r2(debia - pagado));
    return { parte, inicial, debia, pendiente, pagos: rep, intereses: r2(Object.values(rep).reduce((t, x) => t + x.interes, 0)), deMas: debia > 0 ? Math.max(0, r2(pagado - debia)) : 0,
      pct: !(inicial > 0) ? null : pendiente > 0 ? Math.min(99, Math.round((inicial - pendiente) / inicial * 100)) : 100, movs: ms.sort((a, b) => (a.fecha < b.fecha ? 1 : -1)) };
  }

  // [K 01-01] Un pago repartido entre varias deudas es un solo movimiento: deudaId = la principal y, en cada una de las otras, d.reparto = { idMovimiento: € de los dos } (null = quitada).
  // La principal se queda con el resto. Aquí se convierte en un pago por deuda; deUno = el pago entero.
  function porDeuda(lista) {
    const r2 = n => Math.round(n * 100) / 100, conReparto = deudas().filter(d => d.reparto);
    return !conReparto.length ? lista : lista.flatMap(m => {
      const otras = m && m.tipo === 'amortizacion' ? conReparto.filter(d => d.id !== m.deudaId && d.reparto[m.id] > 0) : [];
      if (!otras.length) return [m];
      const total = m.total > 0 ? m.total : m.importe; let queda = total, mio = m.importe;
      const pago = (id, n, x) => Object.assign({}, m, { deudaId: id, importe: x, deUno: m.importe }, m.total > 0 ? { total: n } : {});
      const sale = otras.map(d => { const n = Math.min(queda, d.reparto[m.id]), x = r2(m.importe * n / total); queda = r2(queda - n); mio = r2(mio - x); return pago(d.id, n, x); });
      return [pago(m.deudaId, queda, mio), ...sale].filter(x => x.importe > 0 || x.total > 0);
    });
  }
  // Lo que va a cada una de las otras deudas, en € de los dos: { deudaId: € }. Las que ya no están se quitan con null, para que también se quite en la nube
  function ponerReparto(movId, otras) {
    deudas(true).forEach(d => { const n = (otras || {})[d.id] > 0 ? otras[d.id] : null, antes = (d.reparto || {})[movId] || null; if (n !== antes) upsertDeuda(Object.assign({}, d, { reparto: Object.assign({}, d.reparto, { [movId]: n }) }), { silencioso: true }); });
  }
  const repartoDe = movId => Object.fromEntries(deudas().filter(d => d.reparto && d.reparto[movId] > 0).map(d => [d.id, d.reparto[movId]]));
  // Cuánto pasa de lo que se debe un pago sin guardar (pago = { deudaId, fecha, importe, total?, interes? en € de los dos }); 0 si no se sabe cuánto se debía
  function pagaDeMas(d, lista, pago) {
    const s = saldoDeuda(d, lista), de = x => Object.values(x.pagos).reduce((t, p) => t + p.sobra, 0), id = '~nuevo', con = typeof pago.interes === 'number' ? Object.assign({}, d, { intereses: Object.assign({}, d.intereses, { [id]: pago.interes }) }) : d;
    if (!(s.debia > 0)) return 0;
    const x = saldoDeuda(con, lista.concat({ id, deudaId: d.id, tipo: 'amortizacion', fecha: pago.fecha, importe: pago.importe, total: pago.total }));
    const n = Math.round(Math.max(0, s.pendiente > 0 ? de(x) - de(s) : pago.importe) * 100) / 100;
    return n < (d.interes > 0 ? 1 : 0.005) ? 0 : n;   // con intereses, el último recibo puede bailar unos céntimos
  }

  // ---------- Cuotas: la de un préstamo, qué toca ahora y el cuadro mes a mes. Los meses van como año * 12 + mes (0-11). ----------
  function cuotaFrancesa(prin, interesAnual, plazoMeses) {
    const P0 = Math.max(0, Number(prin) || 0), n = Math.max(0, parseInt(plazoMeses, 10) || 0), r = Math.max(0, Number(interesAnual) || 0) / 1200, r2 = x => Math.round(x * 100) / 100;
    if (!(P0 > 0) || !(n > 0)) return null;
    const cuota = r > 0 ? (P0 * r) / (1 - Math.pow(1 + r, -n)) : P0 / n;
    return { cuota: r2(cuota), total: r2(cuota * n), intereses: r2(cuota * n - P0) };
  }
  // s = saldoDeuda(d, …), en mi parte. La cuota es la escrita en la ficha (d.cuota, de los dos); si no, la del préstamo; si no, lo mismo que los dos últimos pagos si fueron iguales. null = no se sabe
  function planDeuda(d, s) {
    if (!s || d.estado === 'cerrada' || !(s.pendiente > 0)) return null;
    const pagos = s.movs.filter(m => m.tipo === 'amortizacion'), cf = d.cuota > 0 ? { cuota: Math.round(d.cuota * s.parte * 100) / 100 } : cuotaFrancesa(s.inicial, d.interes, d.plazoMeses);
    const cuota = cf ? cf.cuota : pagos.length > 1 && pagos[0].importe === pagos[1].importe ? pagos[0].importe : 0;
    if (!(cuota > 0)) return null;
    const hoy = new Date(), ult = (s.movs[0] || {}).fecha || '', k = s.pendiente, r = Math.max(0, Number(d.interes) || 0) / 1200;
    let mes = hoy.getFullYear() * 12 + hoy.getMonth();
    if (ult) mes = Math.max(mes, Number(ult.slice(0, 4)) * 12 + Number(ult.slice(5, 7)));   // si este mes ya se ha movido, el siguiente
    const c = cuadroPagos({ capital: k, interes: d.interes, cuota, mes });
    return { cuota, pago: Math.round(Math.min(cuota, k * (1 + r)) * 100) / 100, mes, fin: c ? c.filas[c.filas.length - 1].mes : null };
  }
  // [K 01-01] Mes a mes hasta saldarla: { filas: [{ mes, cuota, interes, capital, queda }], intereses }. null = con esa cuota no se acaba nunca
  function cuadroPagos(o) {
    const r2 = n => Math.round(n * 100) / 100, r = Math.max(0, Number(o.interes) || 0) / 1200, filas = [];
    let k = r2(o.capital), intereses = 0;
    if (!(k > 0) || !(o.cuota > 0)) return null;
    while (k > 0) {
      const interes = r2(k * r), todo = r2(k + interes);
      if (filas.length >= 1200 || (interes >= o.cuota && todo > o.cuota)) return null;
      const cuota = todo - o.cuota <= o.cuota * 0.02 ? todo : o.cuota;   // los céntimos de redondear la cuota se van con el último pago
      k = r2(todo - cuota); intereses = r2(intereses + interes);
      filas.push({ mes: o.mes + filas.length, cuota, interes, capital: r2(cuota - interes), queda: k });
    }
    return { filas, intereses };
  }
  // Pagar algo más ahora. modo: 'plazo' = misma cuota y acaba antes · 'cuota' = mismos meses y baja la cuota. { cuota, cuadro, ahorro (intereses), meses (menos) } o null
  function pagoExtra(o, extra, modo) {
    const antes = cuadroPagos(o), capital = Math.round((o.capital - extra) * 100) / 100; if (!antes || !(extra > 0) || capital < 0) return null;
    if (!capital) return { cuota: 0, cuadro: { filas: [], intereses: 0 }, ahorro: antes.intereses, meses: antes.filas.length };
    const cuota = modo === 'cuota' ? cuotaFrancesa(capital, o.interes, antes.filas.length).cuota : o.cuota, cuadro = cuadroPagos(Object.assign({}, o, { capital, cuota }));
    return cuadro && { cuota, cuadro, ahorro: Math.max(0, Math.round((antes.intereses - cuadro.intereses) * 100) / 100), meses: antes.filas.length - cuadro.filas.length };
  }
  // [K 01-01] Aviso de las deudas sin recibo del banco (día puesto en su ficha; apagado si no lo tiene): sale en la campana desde ese día y se va al apuntar el pago
  function avisosDeuda() {
    const l = modulos().deudas ? deudas().filter(d => d.avisoDia > 0 && d.estado !== 'cerrada') : []; if (!l.length) return [];
    const ah = leerLocal('va-ahorros-v1'), cp = leerLocal('va-ahorros-compartidos'), yo = miRol(), dia = f => f.toLocaleDateString('sv'), hoy = new Date();
    if (!ah || !Array.isArray(ah.movs)) return [];   // sin los movimientos aquí no se sabe si está pagado
    const mia = g => Number(((g.partes || []).find(p => String(p.e).toLowerCase() === yo) || {}).n) || 0;
    const ms = porDeuda(ah.movs.filter(m => m && !m.borrado && m.deudaId).concat(((cp && cp.list) || []).filter(g => g && !g.borrado && g.deudaId).map(g => Object.assign({}, g, { total: Number(g.importe) || 0, importe: mia(g) }))));
    const el = (d, atras) => { const y = hoy.getFullYear(), m = hoy.getMonth() - atras; return new Date(y, m, Math.min(d.avisoDia, new Date(y, m + 1, 0).getDate())); };
    return l.map(d => {
      const f = el(d, dia(el(d, 0)) > dia(hoy) ? 1 : 0), fecha = dia(f), desde = dia(new Date(f.getFullYear(), f.getMonth(), f.getDate() - 10)), s = saldoDeuda(d, ms), p = planDeuda(d, s);
      if (fecha < (d.avisoDesde || '') || (s.debia > 0 && !s.pendiente) || s.movs.some(m => m.tipo === 'amortizacion' && m.fecha >= desde)) return null;   // pagado hasta 10 días antes también vale
      return { deudaId: d.id, fecha, importe: p ? p.pago : 0, total: p && s.parte > 0 ? Math.round(p.pago / s.parte * 100) / 100 : 0, cobro: sentidoDe(d) === 'me_deben' };
    }).filter(Boolean);
  }

  // Intereses que se proponen para un pago aún sin guardar, en € de los dos (pago = { fecha, importe })
  function interesPropuesto(d, lista, pago) {
    const parte = saldoDeuda(d, lista).parte, id = '~nuevo';
    const x = saldoDeuda(d, lista.concat({ id, deudaId: d.id, tipo: 'amortizacion', fecha: pago.fecha, importe: pago.importe * parte, total: pago.importe })).pagos[id];
    return Math.round(x.propuesto / parte * 100) / 100;
  }
  // Corrección a mano de los intereses de un pago, en € de los dos; null = volver a la propuesta (se guarda el null: así también se quita en la nube)
  const ponerInteres = (d, movId, eur) => upsertDeuda(Object.assign({}, getDeuda(d.id) || d, { intereses: Object.assign({}, (getDeuda(d.id) || d).intereses, { [movId]: eur }) }), { silencioso: true });

  // ---------- [K 31-12] Formulario a medio rellenar, ir a Inicio y vuelta de segundo plano ----------
  const SEL_EDITABLE = 'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=hidden]):not([type=password]):not([type=search]):not([readonly]):not([disabled]), textarea:not([readonly]):not([disabled])';
  const esVisible = el => !!(el && el.isConnected && el.getClientRects().length > 0 && !el.closest('[hidden]'));
  const tocados = new Set();
  const baseVal = new WeakMap();

  if (typeof document !== 'undefined') {
    document.addEventListener('focusin', e => {
      const el = e.target;
      if (el instanceof Element && el.matches(SEL_EDITABLE) && !tocados.has(el)) baseVal.set(el, el.value);
    }, true);
    document.addEventListener('input', e => {
      const el = e.target;
      if (!(el instanceof Element) || !el.matches(SEL_EDITABLE)) return;
      if (!baseVal.has(el)) baseVal.set(el, el.defaultValue || '');
      if (el.value.trim() === '' || el.value === baseVal.get(el)) tocados.delete(el);
      else tocados.add(el);
    }, true);
    document.addEventListener('submit', e => {
      if (!(e.target instanceof Element)) return;
      e.target.querySelectorAll(SEL_EDITABLE).forEach(el => { tocados.delete(el); baseVal.delete(el); });
    }, true);
  }

  function hayFormularioEnCurso() {
    const abiertos = (window.VAUI && typeof window.VAUI.abiertos === 'function') ? window.VAUI.abiertos() : [];
    for (const el of abiertos) {
      if (!el || !el.isConnected) continue;
      if (el.tagName === 'IFRAME') return true;
      if (el.id === 'vaMenu') continue;
      const campos = [...el.querySelectorAll(SEL_EDITABLE)].filter(esVisible);
      if (el.id === 'vaBandeja') {
        if (campos.some(c => tocados.has(c) && c.value.trim() !== '')) return true;
        continue;
      }
      if (campos.length > 0) return true;
      if ([...el.querySelectorAll('input[type=file]')].some(f => f.files && f.files.length > 0)) return true;
    }
    for (const el of [...tocados]) {
      if (!el.isConnected) { tocados.delete(el); continue; }
      const base = baseVal.has(el) ? baseVal.get(el) : (el.defaultValue || '');
      if (el.value.trim() === '' || el.value === base) { tocados.delete(el); continue; }
      if (esVisible(el)) return true;
    }
    return false;
  }

  function irInicio() {
    const btn = document.querySelector('nav button[data-tab], nav button[data-p]');
    if (btn && !btn.classList.contains('on')) btn.click();
    else window.scrollTo(0, 0);
  }

  let ocultoDesde = 0;
  let navegandoInterno = false;
  let tNavegaReset = 0;
  let tCaducado = 0;
  let avisoEnCursoHasta = 0;

  // Desde cuándo está fuera (0 = ya no). También en localStorage: es lo único que queda si Android cierra la app
  function marcarFuera(ts) {
    try { [sessionStorage, localStorage].forEach(a => ts ? a.setItem(BG_KEY, String(ts)) : a.removeItem(BG_KEY)); } catch (e) {}
  }

  function marcarSalidaInterna() {
    navegandoInterno = true;
    clearTimeout(tCaducado); tCaducado = 0;
    marcarFuera(0);
    clearTimeout(tNavegaReset);
    tNavegaReset = setTimeout(() => { navegandoInterno = false; }, 3000);
  }

  function alOcultarPagina() {
    if (navegandoInterno || esEmbebido()) return;
    ocultoDesde = Date.now();
    marcarFuera(ocultoDesde);
  }

  function alVolverDeSegundoPlano() {
    if (esEmbebido()) return;
    limpiarNotifLocalSW(ntfySeqId(rolActual()));
    let desde = ocultoDesde;
    if (!desde) {
      try { desde = Number(sessionStorage.getItem(BG_KEY)) || 0; } catch (e) {}
    }
    ocultoDesde = 0;
    marcarFuera(0);
    if (!desde) return;
    const ms = Math.max(0, Date.now() - desde);
    const caducado = ms >= CADUCIDAD_SEGUNDO_PLANO_MS;
    try { window.dispatchEvent(new CustomEvent('va-volver-segundo-plano', { detail: { ms, caducado } })); } catch (e) {}
    if (!caducado || !enApp() || colaLeer() || hayEnlaceDirecto() || Date.now() < avisoEnCursoHasta) return;
    clearTimeout(tCaducado);
    // Margen breve (150 ms) por si la vuelta procede de pulsar un aviso push (sw.js envía VA_NOTIF_NAV o cambia el #hash)
    tCaducado = setTimeout(() => {
      tCaducado = 0;
      if (document.visibilityState !== 'visible') return;
      if (!enApp() || esEmbebido() || colaLeer() || hayEnlaceDirecto() || Date.now() < avisoEnCursoHasta) return;
      if (hayFormularioEnCurso()) return;
      marcarSalidaInterna();
      location.replace(swRoot());
    }, 150);
  }

  window.VAComun = {
    esTest, P, ROLES, norm, rolDeCuenta, saberRol, leerNumero, num, avisoNumero, liberarEspacioLocal, guardarSeguro,
    CADUCIDAD_SEGUNDO_PLANO_MS, hayFormularioEnCurso, irInicio, pestInicial,
    cifrasOcultas, setCifrasOcultas, toggleCifrasOcultas, maskTextoCifras,
    firebaseConfig: FIREBASE_CONFIG, getAuthIdToken,
    lista, todos, get, idFinal, buscarPorNombre, upsert, borrar, enUso, fusionar, hayAhorros, leerAhorros, leerInversiones,
    plataformas, cuentas, esBolsaExenta, w8benVigente, w8benEstado, importarPlataformas, migrarTextosAhorros,
    verAvanzado, setVerAvanzado, modulos, setModulos, MODULOS,
    impPerdidas: b => impLista('perdidas', b), upsertPerdida: (o, op) => impUpsert('perdidas', o, op),
    impEjercicios: b => impLista('ejercicios', b), upsertEjercicio: (o, op) => impUpsert('ejercicios', o, op),
    impRentas: b => impLista('rentas', b).filter(x => x.id !== 'rent-perfil' && x.tipo !== 'extra'), upsertRenta: (o, op) => impUpsert('rentas', o, op),
    impPerfil, impLugares, impSueldos, ponerLugar, ponerSueldo,
    bienes: () => impLista('bienes').sort((a, b) => valorBien(b) - valorBien(a)), upsertBien: o => impUpsert('bienes', o), valorBien,
    aportes: id => impLista('escenarios').filter(x => x.tipo === 'aporta' && x.escenarioId === id),
    escenarios: () => impLista('escenarios').filter(x => x.tipo !== 'aporta').sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es')), upsertEscenario: o => impUpsert('escenarios', o),
    impExtras: () => impLista('rentas').filter(x => x.tipo === 'extra'), impExtra: y => impLista('rentas').find(x => x.id === 'rent-extra-' + y) || {},
    ponerExtra: (y, o) => impUpsert('rentas', Object.assign({ borrado: false }, o, { id: 'rent-extra-' + y, tipo: 'extra', anio: Number(y) })),
    deudas, getDeuda, nombreDeuda, cuotaFrancesa, planDeuda, cuadroPagos, pagoExtra, avisosDeuda, upsertDeuda, saldoDeuda, interesPropuesto, ponerInteres, porDeuda, ponerReparto, repartoDe, pagaDeMas, deudaAbierta, sentidoDe, interlocutorDe, miRol, setMiRol, personas, rolActual, otraPersona, nombreDe, miNombre, nombreOtro, nombreGuardado, puedoNombrar, setNombre, pedirNombre, idDePersona, esIntPersona,
    bandeja, upsertBandeja, entraBandeja, claveAviso, deudaHabitual, idApunte, conciliarBandeja, migrarNotifRaras, parseNotif, recibirEnBandeja, drenarIngesta,
    copiaSemanalAuto, copiasFullListar, copiaFallo, construirCopia, restaurarCompartidos, lunesIso,
    NOTIF_APPS, notifCfg, notifAppCfg, setNotifCfg, setNotifApp, notificarPropias, sincronizarNtfyTrasLectura, limpiarNotifLocal: () => limpiarNotifLocalSW(ntfySeqId(rolActual())), avisarPareja, probarNotif, probarNotifPareja, avisosPareja, marcarAvisoLeido, marcarAvisosModuloLeidos,
    registrarSW, pushConfig, setPushConfig, pushEstado, activarPushEsteDispositivo, desactivarPushEsteDispositivo, enviarWebPush, tieneWebPushPara,
    onCambio: f => oyentes.push(f),
    nube, entrar, salir, leerProd, fusionarRemoto, reponerComun, aplicarDesdeProd,
    estado: () => st,
    reemplazarTodo(nuevo) { st = Object.assign({ v: 1, items: {}, ajustes: {}, pend: {}, deudas: {}, bandeja: {}, notifComp: {}, avisos: {} }, nuevo, { pend: {} }); st.deudas ||= {}; st.imp ||= { perdidas: {}, ejercicios: {} }; st.bandeja ||= {}; st.notifComp ||= {}; st.avisos ||= {}; Object.keys(st.items).forEach(id => { st.pend[id] = 1; }); Object.keys(st.deudas).forEach(id => { st.pend['deu:' + id] = 1; });
      Object.keys(IMP_COL).forEach(col => Object.keys(st.imp[col] || {}).forEach(id => { st.pend[IMP_COL[col] + ':' + id] = 1; })); Object.keys(st.bandeja).forEach(id => { st.pend['bn:' + id] = 1; }); if (typeof st.ajustes.verAvanzado === 'boolean') st.pend._aj = 1; guardar(); programar(); emitir(); },
    subirYa: () => subir(),
    cola: { pedir: colaPedir, ejecutar: colaEjecutar, leer: colaLeer, limpiar: () => colaGuardar(null), activa: colaActiva, velo: colaVelo, detalle: colaDetalle },
    dlg, editarInterlocutor, matchcode, unificarSelect, unificarSelects, videoHtml, montarVideo, salirVideoFs, abrirEnModulo, embebido, esEmbebido, pestanas, calMes, calAno
  };
  try { liberarEspacioLocal(false); } catch (e) {}
  try { migrarNotifRaras(); } catch (e) {}
  try { conciliarBandeja(); } catch (e) {}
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
    if (!M) arrancar();   // con la nube ya cargada, cada motor se pone al día solo
    emitir();
  });
  // [K 24-12, #85; K 31-12] Al entrar o volver a VidaAdulta: limpia barra externa, gestiona segundo plano y caducidad (1 h)
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    window.addEventListener('beforeunload', marcarSalidaInterna);
    window.addEventListener('pagehide', e => { if (!e || !e.persisted) marcarSalidaInterna(); });
    window.addEventListener('pageshow', e => {
      clearTimeout(tNavegaReset); navegandoInterno = false;
      if (e && e.persisted && document.visibilityState === 'visible') alVolverDeSegundoPlano();
    });
    window.addEventListener('hashchange', () => {
      if (hayEnlaceDirecto()) {
        avisoEnCursoHasta = Date.now() + 5000;
        clearTimeout(tCaducado); tCaducado = 0;
      }
    });
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', e => {
        const msg = e && e.data;
        if (msg && msg.type === 'VA_NOTIF_NAV') {
          avisoEnCursoHasta = Date.now() + 5000;
          clearTimeout(tCaducado); tCaducado = 0;
          marcarFuera(0);
        }
      });
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') alOcultarPagina();
      else if (document.visibilityState === 'visible') alVolverDeSegundoPlano();
    });
    if (document.visibilityState === 'visible') setTimeout(() => limpiarNotifLocalSW(ntfySeqId(rolActual())), 0);
  }
  setTimeout(registrarSW, 0);
  setTimeout(arrancar, 0);
})();
