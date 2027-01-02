// Copia de seguridad unificada de VidaAdulta (todas las apps en un solo JSON). El contenido lo prepara comun.js (VAComun.construirCopia), igual que en la copia semanal.
// Retrocompatible con copias de una sola app y con las completas anteriores (sin gastos compartidos ni Recuerdos).
(function () {
  'use strict';
  const esTest = /VidaAdultaTest|AhorrosTest|InversionesTest/i.test(location.pathname);
  const todayIso = () => {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };

  function resumenMod(mod, data) {
    if (!data) return 'sin datos locales';
    if (mod === 'ahorros') {
      const n = Array.isArray(data.movs) ? data.movs.length : 0;
      return n === 1 ? '1 movimiento' : `${n} movimientos`;
    }
    const vivos = l => Object.values(l || {}).filter(x => x && !x.borrado && !x.eliminado).length;
    if (mod === 'tareas') return `${vivos(data.listas)} listas · ${vivos(data.tareas)} tareas`;
    if (mod === 'inversiones') return `${vivos(data.ops)} ops · ${vivos(data.caja)} caja`;
    if (mod === 'compartidos') return `${vivos(data.list)} gastos`;
    if (mod === 'recuerdos') return `${vivos(data.hitos)} tarjetas · ${vivos(data.items)} fotos y vídeos (sin los archivos)`;
    if (mod === 'comun') {
      const it = Object.values(data.items || {}).filter(x => x && !x.borrado);
      const pl = it.filter(x => (x.roles || []).includes('plataforma')).length;
      const de = Object.values(data.deudas || {}).filter(x => x && !x.borrado).length;
      return `${it.length} interlocutores (${pl} plataformas) · ${de} deudas`;
    }
    return 'disponible';
  }

  function descargarJson(obj, filename) {
    const blob = new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    try { document.body.appendChild(a); a.click(); a.remove(); } catch (e) {}
  }

  // Promesa: Recuerdos se lee de IndexedDB
  function buildUnifiedPayload(overrideMod, overrideData) {
    return window.VAComun.construirCopia(overrideMod && overrideData ? { [overrideMod]: overrideData } : null);
  }

  // Estilos del diálogo unificado
  const st = document.createElement('style');
  st.textContent = `#vaBkBg:not(.on){display:none}
#vaBkBg .desc{font-size:13px;color:var(--va-suave);line-height:1.4;margin-bottom:10px}
#vaBkBg .modrow{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;background:var(--va-fondo);border-radius:var(--va-radio-s);margin-bottom:6px;font-size:14px}
#vaBkBg .modrow label{display:flex;align-items:center;gap:8px;margin:0;color:var(--va-texto);font-weight:600;cursor:pointer}
#vaBkBg .modrow input{width:18px;height:18px;accent-color:var(--va-marca);margin:0;flex:none}
#vaBkBg .modrow small{color:var(--va-suave);font-size:12px;text-align:right}
#vaBkBg .acts{display:flex;flex-direction:column;gap:8px;margin-top:12px}`;
  document.head.appendChild(st);

  const bg = document.createElement('div');
  bg.id = 'vaBkBg'; bg.className = 'va-pop';
  bg.innerHTML = '<div class="va-hoja" role="dialog"></div>';
  const montar = () => { document.body.appendChild(bg); window.VAUI.popup(bg, { clase: 'on' }); };
  if (document.body) montar(); else document.addEventListener('DOMContentLoaded', montar);
  const cerrar = () => bg.classList.remove('on');

  const NOMBRES = { comun: '👤 Perfil (tus datos, interlocutores, deudas, impuestos)', ahorros: '💰 Ahorros', compartidos: '👥 Gastos compartidos', tareas: '☑️ Tareas', inversiones: '📈 Inversiones', recuerdos: '📷 Recuerdos' };
  const EXPLICA = 'Vuelve lo que trae la copia y ahora falta. Lo que hayas apuntado después no se borra.';

  function openExportDialog({ moduloActual, datosActuales, onSingleExport, onDone }) {
    const copia = buildUnifiedPayload(moduloActual, datosActuales);
    const h = bg.querySelector('.va-hoja');
    h.innerHTML = `<div class="va-cab"><span>Guardar copia de seguridad</span><button type="button" class="va-x" id="vaBkX" aria-label="Cerrar">✕</button></div>
      <div class="desc">Puedes guardar una copia única de toda VidaAdulta (maestros comunes y todas las apps) o solo de ${NOMBRES[moduloActual] || moduloActual}.</div>
      <div data-mods></div>
      <div class="acts">
        <button type="button" class="va-btn" id="vaBkAll">Guardar copia completa de VidaAdulta</button>
        <button type="button" class="va-btn sec" id="vaBkOne">Guardar solo ${NOMBRES[moduloActual] || moduloActual}</button>
      </div>`;
    const mods = h.querySelector('[data-mods]');
    copia.then(c => { mods.innerHTML = Object.keys(NOMBRES).map(m => `<div class="modrow"><span><b>${NOMBRES[m]}</b></span><small>${resumenMod(m, c.modulos[m])}</small></div>`).join(''); });
    h.querySelector('#vaBkAll').onclick = async () => {
      descargarJson(await copia, (esTest ? 'vidaadulta-test' : 'vidaadulta') + '-copia-' + todayIso() + '.json');
      cerrar();
      if (onDone) onDone('Copia completa de VidaAdulta descargada');
    };
    h.querySelector('#vaBkOne').onclick = () => {
      cerrar();
      if (onSingleExport) onSingleExport();
    };
    bg.classList.add('on');
  }

  function isUnifiedBackup(obj) {
    return !!(obj && obj.tipo === 'vidaadulta-completa' && obj.modulos && typeof obj.modulos === 'object');
  }

  // Devuelve a su sitio los módulos de una copia: lo común y los gastos compartidos, aquí; la app abierta, con su propia función;
  // las demás, cada una con la suya (la cola pasa por ellas). Nunca se escribe encima de los datos de otra app: borraría lo posterior a la copia.
  // ajustes: también los ajustes de cada app como estaban en la copia [K 02-01: todas las tablas vuelven]; sin ellos, solo lo apuntado.
  async function restaurar(modulos, { moduloActual, onApplyCurrent, ajustes = true } = {}) {
    const C = window.VAComun, res = [], mal = [], resto = {}, c = modulos.comun;
    if (c) {
      C.fusionarRemoto({ priv: c.items || null, comp: null, aj: c.ajustes || null, deuPriv: c.deudas || null, imp: c.imp || null, revivir: true });
      C.reponerComun(c, ajustes);
      res.push('maestros comunes, deudas e impuestos al día' + (ajustes ? ', con sus ajustes' : ''));
    }
    if (modulos.compartidos) {
      try { const n = await C.restaurarCompartidos(modulos.compartidos); res.push(n ? (n === 1 ? 'vuelve 1 gasto compartido' : `vuelven ${n} gastos compartidos`) : 'no faltaba ningún gasto compartido'); }
      catch (e) { res.push('gastos compartidos sin recuperar (hace falta conexión y tu cuenta)'); mal.push('Gastos compartidos'); }
    }
    Object.keys(modulos).forEach(m => {
      if (m === 'comun' || m === 'compartidos' || !modulos[m]) return;
      if (m === moduloActual && onApplyCurrent) onApplyCurrent(modulos[m], ajustes); else resto[m] = m === 'ahorros' && ajustes ? Object.assign({}, modulos[m], { conAjustes: true }) : modulos[m];
    });
    const quedan = Object.keys(resto);
    if (quedan.length && !(await C.cola.pedir('restaurar', resto, res.join('; '), mal))) mal.push(...quedan.map(m => NOMBRES[m] || m));
    else if (quedan.length) return mal;   // la cola ya está en marcha y al final lo cuenta todo Perfil
    if (mal.length) await C.dlg({ titulo: 'No se ha podido recuperar todo', texto: `Sin recuperar: ${mal.join(', ')}. Comprueba que hay conexión y sitio en este dispositivo y repítelo: no se duplica nada.`, soloOk: true, ok: 'Entendido' });
    return mal;
  }

  function openRestoreUnifiedDialog(obj, { moduloActual, onApplyCurrent, onDone, ajustes = true }) {
    const mods = Object.keys(NOMBRES).filter(m => obj.modulos[m]), c = obj.modulos.comun || {}, hayAj = !!(obj.modulos.ahorros || c.ajustes || c.personas || c.notifComp);
    const h = bg.querySelector('.va-hoja');
    h.innerHTML = `<div class="va-cab"><span>Recuperar copia completa</span><button type="button" class="va-x" id="vaBkX" aria-label="Cerrar">✕</button></div>
      <div class="desc">Copia de VidaAdulta (${obj.entorno === 'test' ? 'Test' : 'Producción'}, ${obj.fecha ? new Date(obj.fecha).toLocaleString('es-ES') : ''}). ${EXPLICA} Elige qué quieres que vuelva:</div>
      ${mods.map(m => `<div class="modrow"><label><input type="checkbox" data-rmod="${m}" checked> ${NOMBRES[m]}</label><small>${resumenMod(m, obj.modulos[m])}</small></div>`).join('')}
      ${hayAj ? `<div class="modrow"><label><input type="checkbox" id="vaBkAj"${ajustes ? ' checked' : ''}> ⚙️ También los ajustes</label><small>Presupuestos, saldos iniciales, nombres y avisos, como estaban ese día</small></div>` : ''}
      <div class="acts">
        <button type="button" class="va-btn" id="vaBkRest">Restaurar</button>
      </div>`;
    h.querySelector('#vaBkRest').onclick = async () => {
      const sel = {}; h.querySelectorAll('[data-rmod]:checked').forEach(i => { sel[i.dataset.rmod] = obj.modulos[i.dataset.rmod]; });
      if (!Object.keys(sel).length) return;
      const aj = h.querySelector('#vaBkAj'); cerrar();
      if (!(await restaurar(sel, { moduloActual, onApplyCurrent, ajustes: !aj || aj.checked })).length && onDone) onDone(`Copia restaurada (${Object.keys(sel).map(m => m[0].toUpperCase() + m.slice(1)).join(', ')})`);
    };
    bg.classList.add('on');
  }

  window.VABackup = {
    buildUnifiedPayload,
    isUnifiedBackup,
    restaurar,
    EXPLICA,
    openExportDialog,
    openRestoreUnifiedDialog
  };
})();
