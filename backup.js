// Copia de seguridad unificada de VidaAdulta (Ahorros + Tareas + Inversiones en un solo JSON)
// Mismo patrón modular que menu.js: sin dependencias externas, 100% retrocompatible con copias de una sola app.
(function () {
  'use strict';
  const esTest = /VidaAdultaTest|AhorrosTest|InversionesTest/i.test(location.pathname);
  const P = esTest ? 'test-' : '';
  const KEYS = {
    ahorros: P + 'va-ahorros-v1',
    tareas: P + 'tareas-v1',
    inversiones: P + 'va-inv-v1',
    comun: P + 'va-comun-v1'
  };

  const todayIso = () => {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };

  function leerMod(mod) {
    try {
      const raw = JSON.parse(localStorage.getItem(KEYS[mod]) || 'null');
      return raw && typeof raw === 'object' ? raw : null;
    } catch (e) { return null; }
  }

  function resumenMod(mod, data) {
    if (!data) return 'sin datos locales';
    if (mod === 'ahorros') {
      const n = Array.isArray(data.movs) ? data.movs.length : 0;
      return n === 1 ? '1 movimiento' : `${n} movimientos`;
    }
    if (mod === 'tareas') {
      const t = Array.isArray(data.tareas) ? data.tareas.filter(x => x && !x.eliminado).length : 0;
      const l = Array.isArray(data.listas) ? data.listas.filter(x => x && !x.eliminado).length : 0;
      return `${l} listas · ${t} tareas`;
    }
    if (mod === 'inversiones') {
      const o = Array.isArray(data.ops) ? data.ops.filter(x => x && !x.borrado).length : 0;
      const c = Array.isArray(data.caja) ? data.caja.filter(x => x && !x.borrado).length : 0;
      return `${o} ops · ${c} caja`;
    }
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

  function buildUnifiedPayload(overrideMod, overrideData) {
    const ahorros = overrideMod === 'ahorros' && overrideData ? overrideData : leerMod('ahorros');
    const tareas = overrideMod === 'tareas' && overrideData ? overrideData : leerMod('tareas');
    const inversiones = overrideMod === 'inversiones' && overrideData ? overrideData : leerMod('inversiones');
    // [K 08-12] Toda copia completa lleva los maestros comunes (interlocutores/plataformas, deudas, impuestos, ajustes)
    let comun = null;
    try { comun = window.VAComun && window.VAComun.estado ? window.VAComun.estado() : leerMod('comun'); } catch (e) { comun = leerMod('comun'); }
    return {
      v: 1,
      tipo: 'vidaadulta-completa',
      entorno: esTest ? 'test' : 'prod',
      fecha: new Date().toISOString(),
      modulos: {
        ...(ahorros ? { ahorros } : {}),
        ...(tareas ? { tareas } : {}),
        ...(inversiones ? { inversiones } : {}),
        ...(comun ? { comun } : {})
      }
    };
  }

  // Estilos del diálogo unificado
  const st = document.createElement('style');
  st.textContent = `#vaBkBg{position:fixed;inset:0;background:rgba(12,24,42,.52);z-index:1100;display:none;align-items:flex-end;justify-content:center}
#vaBkBg.on{display:flex}
#vaBkBg .hoja{background:#fff;width:100%;max-width:560px;border-radius:18px 18px 0 0;padding:16px 16px calc(22px + env(safe-area-inset-bottom));font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#172233}
#vaBkBg .cab{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;color:#0c3a6d;font-weight:700;font-size:16px}
#vaBkBg .cab button{border:0;background:#eef2f7;border-radius:50%;width:32px;height:32px;font-size:15px;color:#0c3a6d;cursor:pointer}
#vaBkBg .desc{font-size:13px;color:#68778d;line-height:1.4;margin-bottom:10px}
#vaBkBg .modrow{display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:#f3f6fa;border-radius:10px;margin-bottom:6px;font-size:14px}
#vaBkBg .modrow label{display:flex;align-items:center;gap:8px;margin:0;color:#172233;font-weight:600;cursor:pointer}
#vaBkBg .modrow input{width:18px;height:18px;accent-color:#0c3a6d;margin:0}
#vaBkBg .modrow small{color:#68778d;font-size:12px}
#vaBkBg .acts{display:flex;flex-direction:column;gap:8px;margin-top:12px}
#vaBkBg .b{width:100%;border:0;border-radius:11px;padding:12px;font-size:14px;font-weight:700;cursor:pointer}
#vaBkBg .b.pri{background:#0c3a6d;color:#fff}
#vaBkBg .b.sec{background:#eef2f7;color:#0c3a6d}`;
  document.head.appendChild(st);

  const bg = document.createElement('div');
  bg.id = 'vaBkBg';
  bg.innerHTML = '<div class="hoja"></div>';
  const montar = () => document.body.appendChild(bg);
  if (document.body) montar(); else document.addEventListener('DOMContentLoaded', montar);
  const cerrar = () => bg.classList.remove('on');
  bg.addEventListener('click', e => { if (e.target === bg) cerrar(); });

  const NOMBRES = { ahorros: '💰 Ahorros', tareas: '☑️ Tareas', inversiones: '📈 Inversiones', comun: '🧩 Comunes (maestros, deudas, impuestos)' };

  function openExportDialog({ moduloActual, datosActuales, onSingleExport, onDone }) {
    const payload = buildUnifiedPayload(moduloActual, datosActuales);
    const mods = ['comun', 'ahorros', 'tareas', 'inversiones'];
    const rowsHtml = mods.map(m => {
      const d = payload.modulos[m];
      return `<div class="modrow"><span><b>${NOMBRES[m]}</b></span><small>${resumenMod(m, d)}</small></div>`;
    }).join('');
    const h = bg.querySelector('.hoja');
    h.innerHTML = `<div class="cab"><span>Guardar copia de seguridad</span><button type="button" id="vaBkX">✕</button></div>
      <div class="desc">Puedes guardar una copia única de toda VidaAdulta (maestros comunes y todas las apps) o solo de ${NOMBRES[moduloActual] || moduloActual}.</div>
      ${rowsHtml}
      <div class="acts">
        <button type="button" class="b pri" id="vaBkAll">Guardar copia completa de VidaAdulta</button>
        <button type="button" class="b sec" id="vaBkOne">Guardar solo ${NOMBRES[moduloActual] || moduloActual}</button>
      </div>`;
    h.querySelector('#vaBkX').onclick = cerrar;
    h.querySelector('#vaBkAll').onclick = () => {
      descargarJson(payload, (esTest ? 'vidaadulta-test' : 'vidaadulta') + '-copia-' + todayIso() + '.json');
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

  function openRestoreUnifiedDialog(obj, { moduloActual, onApplyCurrent, onDone }) {
    const mods = ['comun', 'ahorros', 'tareas', 'inversiones'].filter(m => obj.modulos[m]);
    const h = bg.querySelector('.hoja');
    h.innerHTML = `<div class="cab"><span>Recuperar copia completa</span><button type="button" id="vaBkX">✕</button></div>
      <div class="desc">Copia de VidaAdulta (${obj.entorno === 'test' ? 'Test' : 'Producción'}, ${obj.fecha ? new Date(obj.fecha).toLocaleString('es-ES') : ''}). Elige qué apps restaurar:</div>
      ${mods.map(m => `<div class="modrow"><label><input type="checkbox" data-rmod="${m}" checked> ${NOMBRES[m]}</label><small>${resumenMod(m, obj.modulos[m])}</small></div>`).join('')}
      <div class="acts">
        <button type="button" class="b pri" id="vaBkRest">Restaurar seleccionadas</button>
      </div>`;
    h.querySelector('#vaBkX').onclick = cerrar;
    h.querySelector('#vaBkRest').onclick = () => {
      const sel = Array.from(h.querySelectorAll('[data-rmod]:checked')).map(i => i.dataset.rmod);
      if (!sel.length) return;
      // Comunes primero (las apps usan sus plataformas e interlocutores); se fusiona, no se pisa
      if (sel.includes('comun') && window.VAComun && obj.modulos.comun.items) {
        const c = obj.modulos.comun;
        window.VAComun.fusionarRemoto({ priv: c.items, comp: null, aj: c.ajustes || null, deuPriv: c.deudas || null, imp: c.imp || null, revivir: true });
      }
      sel.filter(m => m !== 'comun').forEach(m => {
        if (m === moduloActual && onApplyCurrent) {
          onApplyCurrent(obj.modulos[m]);
        } else {
          try { localStorage.setItem(KEYS[m], JSON.stringify(obj.modulos[m])); } catch (e) {}
        }
      });
      cerrar();
      if (onDone) onDone(`Copia restaurada (${sel.map(m => m[0].toUpperCase() + m.slice(1)).join(', ')})`);
    };
    bg.classList.add('on');
  }

  window.VABackup = {
    KEYS,
    buildUnifiedPayload,
    isUnifiedBackup,
    openExportDialog,
    openRestoreUnifiedDialog
  };
})();
