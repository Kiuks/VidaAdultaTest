// Menú común de VidaAdulta: cualquier botón con data-apps abre esta hoja para saltar entre módulos.
// Visibilidad de Inversiones [K 08-12]: manda SOLO el interruptor "Mostrar Inversión y Deudas" (verAvanzado), que desde F1 vive en Comunes (COM_AJUSTES).
// Antes también se mostraba si había operaciones cargadas → con el histórico importado el interruptor no hacía nada.
// Único caso sin interruptor: navegador donde Ahorros nunca se ha abierto (no hay ajustes) → se muestra si hay datos de Inversiones.
(function () {
  const esTest = /VidaAdultaTest|AhorrosTest|InversionesTest/i.test(location.pathname);
  const P = esTest ? 'test-' : '';
  const actual = (location.pathname.match(/\/(Ahorros|Tareas|Inversiones|Deudas|Impuestos|Comunes)\//i) || [])[1] || '';

  function verInv() {
    if (/^Inversiones$/i.test(actual)) return true;
    try { if (window.VAComun && window.VAComun.modulos) return !!window.VAComun.modulos().inversiones; } catch (e) {}
    // [K 08-12, F1] Manda COM_AJUSTES (página Comunes); si aún no existe, el interruptor antiguo de Ahorros.
    try { const v = window.VAComun && window.VAComun.verAvanzado(); if (typeof v === 'boolean') return v; } catch (e) {}
    try {
      const ah = JSON.parse(localStorage.getItem(P + 'va-ahorros-v1') || 'null');
      if (ah && typeof ah === 'object') return ah.verAvanzado === true;
      const inv = JSON.parse(localStorage.getItem(P + 'va-inv-v1') || 'null');
      if (inv) {
        const hasOps = Array.isArray(inv.ops) && inv.ops.some(x => x && !x.borrado);
        const hasCaja = Array.isArray(inv.caja) && inv.caja.some(x => x && !x.borrado);
        if (hasOps || hasCaja) return true;
      }
    } catch (e) {}
    return false;
  }

  window.vaVerInversiones = verInv;

  function construirLista() {
    // [K 08-12, F9] Manda el interruptor de cada módulo (Comunes › Módulos visibles); la pantalla en la que estás siempre sale.
    let mv = null; try { mv = window.VAComun && window.VAComun.modulos ? window.VAComun.modulos() : null; } catch (e) {}
    if (mv) {
      const TODOS = [['Ahorros', '💰', 'ahorros'], ['Tareas', '☑️', 'tareas'], ['Inversiones', '📈', 'inversiones'], ['Deudas', '🤝', 'deudas'], ['Impuestos', '🧾', 'impuestos']];
      const out = TODOS.filter(([r, , k]) => mv[k] || r.toLowerCase() === actual.toLowerCase()).map(([r, i]) => ({ nombre: r, icono: i, ruta: r }));
      out.push({ nombre: 'Comunes', icono: '⚙️', ruta: 'Comunes' });
      return out;
    }
    const mods = [
      { nombre: 'Ahorros', icono: '💰', ruta: 'Ahorros' },
      { nombre: 'Tareas', icono: '☑️', ruta: 'Tareas' }
    ];
    if (verInv()) mods.push({ nombre: 'Inversiones', icono: '📈', ruta: 'Inversiones' });
    // [K 08-12, F4] Deudas: solo si hay alguna DEU_DEUDA (también la compartida con la pareja → a Inés le aparece)
    try { if (/^Deudas$/i.test(actual) || (window.VAComun && window.VAComun.deudas().length)) mods.push({ nombre: 'Deudas', icono: '🤝', ruta: 'Deudas' }); } catch (e) {}
    // [K 08-12, F5] Impuestos: con «Mostrar Inversión y Deudas» o si ya hay datos de Impuestos
    try { if (/^Impuestos$/i.test(actual) || verInv() || (window.VAComun && (window.VAComun.impPerdidas().length || window.VAComun.impEjercicios().length))) mods.push({ nombre: 'Impuestos', icono: '🧾', ruta: 'Impuestos' }); } catch (e) {}
    mods.push({ nombre: 'Comunes', icono: '⚙️', ruta: 'Comunes' });
    return mods;
  }

  const st = document.createElement('style');
  st.textContent = `#vaMenu{position:fixed;inset:0;background:#0006;display:none;align-items:flex-end;justify-content:center;z-index:1000}
#vaMenu.on{display:flex}
#vaMenu .hoja{background:#fff;width:100%;max-width:560px;border-radius:18px 18px 0 0;padding:14px 14px calc(20px + env(safe-area-inset-bottom));font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
#vaMenu .cab{display:flex;align-items:center;margin-bottom:12px;color:#0c3a6d;font-weight:700;font-size:17px}
#vaMenu .cab span{flex:1}
#vaMenu .cab button{border:0;background:#eef2f7;border-radius:50%;width:34px;height:34px;font-size:16px;color:#0c3a6d}
#vaMenu .rej{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
#vaMenu a{display:flex;flex-direction:column;align-items:center;gap:6px;padding:16px 6px;border-radius:14px;background:#f3f6fa;color:#0c3a6d;text-decoration:none;font-size:15px}
#vaMenu a b{font-size:30px;font-weight:normal}
#vaMenu a.on{outline:2px solid #174d8a;background:#e6effa}`;
  document.head.appendChild(st);

  const m = document.createElement('div');
  m.id = 'vaMenu';
  function pintarMenu() {
    const mods = construirLista();
    m.innerHTML = `<div class="hoja"><div class="cab"><span>${esTest ? 'VidaAdulta TEST' : 'VidaAdulta'}</span><button type="button" aria-label="Cerrar">✕</button></div><div class="rej">${
      mods.map(x => `<a href="../${x.ruta}/"${x.ruta.toLowerCase() === actual.toLowerCase() ? ' class="on"' : ''}><b>${x.icono}</b>${x.nombre}</a>`).join('')}</div></div>`;
  }
  pintarMenu();
  const montar = () => document.body.appendChild(m);
  if (document.body) montar(); else document.addEventListener('DOMContentLoaded', montar);
  const cerrar = () => m.classList.remove('on');
  m.addEventListener('click', e => { if (e.target === m || e.target.closest('.cab button')) cerrar(); });
  m.addEventListener('click', e => { const a = e.target.closest('a'); if (a && a.classList.contains('on')) { e.preventDefault(); cerrar(); } });
  // Re-evalúa al abrir Apps (así desmarcar verAvanzado en Ahorros oculta Inversiones al instante sin F5)
  document.addEventListener('click', e => { if (e.target.closest('[data-apps]')) { pintarMenu(); m.classList.add('on'); } });
})();
