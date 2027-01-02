// Menú común de VidaAdulta: cualquier botón con data-apps abre esta hoja para saltar entre módulos.
// Visibilidad de Inversiones [K 08-12]: manda SOLO el interruptor "Mostrar Inversión y Deudas" (verAvanzado), que desde F1 vive en Perfil (carpeta Comunes, COM_AJUSTES).
// Antes también se mostraba si había operaciones cargadas → con el histórico importado el interruptor no hacía nada.
// Único caso sin interruptor: navegador donde Ahorros nunca se ha abierto (no hay ajustes) → se muestra si hay datos de Inversiones.
(function () {
  const esTest = /VidaAdultaTest|AhorrosTest|InversionesTest/i.test(location.pathname);
  const P = esTest ? 'test-' : '';
  const actual = (location.pathname.match(/\/(Ahorros|Tareas|Inversiones|Deudas|Impuestos|Simulador|Recuerdos|Comunes)\//i) || [])[1] || '';
  const actualKey = actual.toLowerCase();
  const APP_DINERO = ['ahorros', 'inversiones', 'deudas', 'impuestos', 'simulador', 'comunes'];   // comunes = Perfil: enseña el sueldo
  const esPrivM = () => !!(window.VAComun && window.VAComun.cifrasOcultas && window.VAComun.cifrasOcultas());
  const maskTxtM = s => (window.VAComun && window.VAComun.maskTextoCifras) ? window.VAComun.maskTextoCifras(s) : String(s || '');
  const APP_META = {
    ahorros: { nombre: 'Ahorros', icono: '💰', ruta: 'Ahorros' },
    inversiones: { nombre: 'Inversiones', icono: '📈', ruta: 'Inversiones' },
    tareas: { nombre: 'Tareas', icono: '☑️', ruta: 'Tareas' },
    deudas: { nombre: 'Deudas', icono: '🤝', ruta: 'Deudas' },
    impuestos: { nombre: 'Impuestos', icono: '🧾', ruta: 'Impuestos' },
    simulador: { nombre: 'Simulador', icono: '🔮', ruta: 'Simulador' },
    recuerdos: { nombre: 'Recuerdos', icono: '📸', ruta: 'Recuerdos' },
    comunes: { nombre: 'Perfil', icono: '👤', ruta: 'Comunes' }
  };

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
    // [K 08-12, F9] Manda el interruptor de cada módulo (Perfil › Ajustes › Módulos visibles); la pantalla en la que estás siempre sale.
    let mv = null; try { mv = window.VAComun && window.VAComun.modulos ? window.VAComun.modulos() : null; } catch (e) {}
    if (mv) {
      const TODOS = [['Ahorros', '💰', 'ahorros'], ['Tareas', '☑️', 'tareas'], ['Inversiones', '📈', 'inversiones'], ['Deudas', '🤝', 'deudas'], ['Impuestos', '🧾', 'impuestos'], ['Simulador', '🔮', 'simulador'], ['Recuerdos', '📸', 'recuerdos']];
      const out = TODOS.filter(([r, , k]) => mv[k] || r.toLowerCase() === actual.toLowerCase()).map(([r, i]) => ({ nombre: r, icono: i, ruta: r }));
      out.push({ nombre: 'Perfil', icono: '👤', ruta: 'Comunes' });
      return out;
    }
    const mods = [
      { nombre: 'Ahorros', icono: '💰', ruta: 'Ahorros' },
      { nombre: 'Tareas', icono: '☑️', ruta: 'Tareas' }
    ];
    if (verInv()) mods.push({ nombre: 'Inversiones', icono: '📈', ruta: 'Inversiones' });
    // [K 08-12, F4] Deudas: solo si hay alguna DEU_DEUDA (también la compartida con la pareja → le aparece a los dos)
    try { if (/^Deudas$/i.test(actual) || (window.VAComun && window.VAComun.deudas().length)) mods.push({ nombre: 'Deudas', icono: '🤝', ruta: 'Deudas' }); } catch (e) {}
    // [K 08-12, F5] Impuestos: con «Mostrar Inversión y Deudas» o si ya hay datos de Impuestos
    try { if (/^Impuestos$/i.test(actual) || verInv() || (window.VAComun && (window.VAComun.impPerdidas().length || window.VAComun.impEjercicios().length))) mods.push({ nombre: 'Impuestos', icono: '🧾', ruta: 'Impuestos' }); } catch (e) {}
    if (/^Recuerdos$/i.test(actual)) mods.push({ nombre: 'Recuerdos', icono: '📸', ruta: 'Recuerdos' });
    mods.push({ nombre: 'Perfil', icono: '👤', ruta: 'Comunes' });
    return mods;
  }

  const st = document.createElement('style');
  st.textContent = `#vaMenu:not(.on),#vaBandeja:not(.on){display:none}
#vaMenu .rej{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
#vaMenu a{display:flex;flex-direction:column;align-items:center;gap:6px;padding:16px 6px;border-radius:14px;background:var(--va-fondo);color:var(--va-marca);text-decoration:none;font-size:15px}
#vaMenu a b{font-size:30px;font-weight:normal}
#vaMenu a.on{outline:2px solid var(--va-marca2);background:var(--va-marca-tenue)}
#vaTopBars{position:sticky;top:0;left:0;right:0;z-index:30;flex:none;width:100%}
#vaTopBars #testbar{display:block;width:100%;background:#ffcf4a!important;color:#3a2a00!important;text-align:center;font:700 12px/1.3 system-ui,-apple-system,Segoe UI,Roboto,sans-serif!important;padding:5px 8px!important;border-bottom:1px solid #e6b835}
#vaTopBars #testbar[hidden]{display:none!important}
#vaOffBanner{background:var(--va-aviso-fondo);color:var(--va-aviso);border-bottom:1px solid var(--va-borde);padding:7px 12px;font:600 13px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;text-align:center}
#vaOffBanner[hidden]{display:none!important}
#vaNegBanner{background:var(--va-mal-fondo);color:var(--va-mal);border-bottom:1px solid var(--va-borde);padding:7px 12px;font:600 13px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;display:flex;flex-wrap:wrap;align-items:center;gap:6px}
#vaNegBanner[hidden]{display:none}
#vaNegBanner a,.bn-neg a{display:inline;width:auto;margin:0;padding:0;background:none;box-shadow:none;border-radius:0;font:inherit;color:var(--va-mal);text-decoration:underline;cursor:pointer;white-space:nowrap}
nav.tabs{position:fixed!important;left:0;right:0;bottom:0;z-index:25!important}
[data-va-bell-slot]{display:inline-flex;align-items:center;gap:6px;flex:none;align-self:flex-start}
.htop:has(.animal:not([hidden])) [data-va-bell-slot]{flex-direction:column}
[data-va-priv]{position:relative;display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:10px;border:1px solid rgba(255,255,255,.32);background:rgba(255,255,255,.16);color:#fff;font-size:18px;line-height:1;padding:0;cursor:pointer;flex:none;align-self:flex-start;transition:background .18s,border-color .18s,color .18s,box-shadow .18s}
[data-va-priv].on{background:#fff;border-color:#fff;color:var(--va-marca);box-shadow:0 0 0 2px rgba(255,255,255,.35),0 2px 8px rgba(0,0,0,.22)}
[data-va-priv]:active{filter:brightness(1.08)}
[data-va-priv][hidden]{display:none!important}
#vaMenu .va-priv-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:12px;padding-top:10px;border-top:1px solid var(--va-gris-tenue)}
#vaMenu .va-priv-lbl{font-size:12.5px;color:var(--va-texto);font-weight:600}
#vaMenu .va-temas{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
#vaMenu .va-temas button{border:1px solid var(--va-borde-campo);background:var(--va-fondo);color:var(--va-marca);border-radius:99px;padding:8px 12px;font-size:13px;font-weight:600;cursor:pointer}
#vaMenu .va-temas button.on{border-color:var(--va-marca);background:var(--va-marca);color:#fff}
#vaMenu .va-priv-tog{border:1px solid var(--va-borde-campo);background:var(--va-fondo);color:var(--va-marca);border-radius:10px;padding:7px 11px;font-size:13px;font-weight:700;cursor:pointer}
#vaMenu .va-priv-tog.on{border-color:var(--va-marca);background:var(--va-marca);color:#fff}
html.va-priv [data-va-priv-inp]{-webkit-text-security:disc!important;text-security:disc!important}
@supports not (-webkit-text-security:disc){html.va-priv [data-va-priv-inp]{filter:blur(5px)!important}}
[data-va-bell]{position:relative;display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:10px;border:1px solid rgba(255,255,255,.32);background:rgba(255,255,255,.16);color:#fff;font-size:18px;line-height:1;padding:0;cursor:pointer;flex:none;align-self:flex-start;transition:background .18s,border-color .18s,box-shadow .18s}
[data-va-bell].has-pend{background:#f59e0b;border-color:#fde68a;box-shadow:0 0 0 2px rgba(245,158,11,.38),0 2px 8px rgba(0,0,0,.22)}
[data-va-bell]:active{filter:brightness(1.08)}
[data-va-bell][hidden]{display:none!important}
[data-va-bell] .va-bdg{position:absolute;top:-5px;right:-5px;background:var(--va-mal);color:#fff;font:700 10px/16px system-ui,sans-serif;min-width:16px;height:16px;border-radius:99px;padding:0 4px;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,.25);font-style:normal}
#vaBandeja .bn-neg{background:var(--va-mal-fondo);color:var(--va-mal);border-radius:10px;padding:8px 10px;font-size:13px;margin-bottom:10px;display:flex;flex-wrap:wrap;gap:6px}
#vaBandeja .bn-neg a{color:var(--va-mal);font-weight:700}
#vaBandeja .bn-it{border:1px solid var(--va-borde);border-radius:12px;padding:10px;margin-bottom:8px;background:var(--va-fondo)}
#vaBandeja .bn-top{display:flex;align-items:center;gap:8px;margin-bottom:6px}
#vaBandeja .bn-top input[type=checkbox]{width:18px;height:18px;accent-color:var(--va-marca);flex:none;margin:0}
#vaBandeja .bn-tag{font-size:11px;font-weight:700;border-radius:6px;padding:2px 6px;background:var(--va-gris-tenue);color:var(--va-marca)}
#vaBandeja .bn-tag.warn{background:var(--va-aviso-fondo);color:var(--va-aviso)}
#vaBandeja .bn-tag.tr{background:var(--va-bien-fondo);color:var(--va-bien)}
#vaBandeja .bn-del{margin-left:auto;border:0;background:none;color:var(--va-suave);font-size:15px;cursor:pointer;padding:2px 6px}
#vaBandeja .bn-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
#vaBandeja input[type=text],#vaBandeja input[type=date],#vaBandeja select{width:100%;box-sizing:border-box;padding:7px 9px;border:1px solid var(--va-borde-campo);border-radius:8px;font-size:13.5px;background:var(--va-tarjeta);color:var(--va-texto)}
#vaBandeja .bn-det{margin-top:6px;border-top:1px dashed var(--va-borde);padding-top:5px}
#vaBandeja .bn-det>summary{cursor:pointer;font-size:12px;font-weight:600;color:var(--va-marca);list-style:none;display:flex;align-items:center;gap:5px;user-select:none}
#vaBandeja .bn-det>summary::-webkit-details-marker{display:none}
#vaBandeja .bn-det>summary::before{content:'▸';font-size:11px;display:inline-block;transition:transform .15s}
#vaBandeja .bn-det[open]>summary::before{transform:rotate(90deg)}
#vaBandeja .bn-det-body{margin-top:6px;display:flex;flex-direction:column;gap:6px}
#vaBandeja .bn-lbl{display:block;font-size:11px;color:var(--va-suave);margin-bottom:2px}
#vaBandeja .num-aviso{font-size:12px;color:var(--va-aviso);margin-top:5px}#vaBandeja .num-aviso.mal{color:var(--va-mal);font-weight:600}#vaBandeja .num-aviso[hidden]{display:none}
#vaBandeja .bn-raw{font-size:11.5px;color:var(--va-suave);margin-top:5px;word-break:break-word}
#vaBandeja .bn-cb{display:inline-flex;align-items:center;gap:6px;margin-top:6px;font-size:12.5px;font-weight:600;color:var(--va-marca);cursor:pointer}
#vaBandeja .bn-cb input{width:16px;height:16px;accent-color:var(--va-marca);margin:0}
#vaBandeja .bn-act{width:100%;border:0;border-radius:11px;padding:12px;font-size:14.5px;font-weight:700;background:var(--va-marca);color:#fff;cursor:pointer;margin-top:8px}
#vaBandeja .bn-act:disabled{opacity:.45;cursor:default}
#vaBandeja .bn-sec{border:0;border-radius:9px;padding:7px 11px;font-size:12.5px;font-weight:700;background:var(--va-gris-tenue);color:var(--va-marca);cursor:pointer;margin-top:6px}
#vaBandeja .bn-other{display:flex;align-items:center;gap:10px;border:1px solid var(--va-borde);border-radius:12px;padding:10px 12px;margin-bottom:8px;background:var(--va-fondo);font-size:13.5px;color:var(--va-texto)}
#vaBandeja .bn-other span{flex:1;line-height:1.35}
#vaBandeja .bn-ir{display:inline-flex;align-items:center;gap:5px;border:0;border-radius:9px;padding:7px 12px;font-size:13px;font-weight:700;background:var(--va-marca);color:#fff;text-decoration:none;white-space:nowrap;flex:none}
#vaBandeja .bn-ir:active{filter:brightness(1.1)}
#vaBandeja .bn-av{display:flex;align-items:center;gap:10px;border:1px solid var(--va-borde);border-radius:12px;padding:10px 12px;margin-bottom:8px;background:var(--va-marca-tenue);font-size:13.5px;color:var(--va-texto)}
#vaBandeja .bn-av.bn-av-col{flex-direction:column;align-items:stretch;gap:8px}
#vaBandeja .bn-av .bn-av-txt{flex:1;min-width:0;line-height:1.35}
#vaBandeja .bn-av .bn-av-txt b{display:block;color:var(--va-marca);font-size:13px}
#vaBandeja .bn-av .bn-av-ok{border:0;border-radius:9px;padding:7px 10px;font-size:12.5px;font-weight:700;background:var(--va-marca);color:#fff;cursor:pointer;white-space:nowrap;flex:none}
#vaBandeja .bn-av-acts{display:flex;gap:8px;flex-wrap:wrap}
#vaBandeja .bn-av-acts button{flex:1;min-width:120px;border:0;border-radius:9px;padding:8px 10px;font-size:12.5px;font-weight:700;cursor:pointer}
#vaBandeja .bn-av-del{background:var(--va-mal-fondo);color:var(--va-mal)}
#vaBandeja .bn-av-keep{background:var(--va-marca);color:#fff}
#vaBandeja .bn-av-sec{background:var(--va-gris-tenue);color:var(--va-marca)}
#vaBandeja .bn-av-thumbs{display:flex;gap:6px;flex-wrap:wrap;margin-top:2px}
#vaBandeja .bn-av-th{position:relative;width:58px;height:58px;border-radius:9px;overflow:hidden;border:1px solid var(--va-borde-campo);background:var(--va-gris-tenue);padding:0;cursor:pointer;flex:none}
#vaBandeja .bn-av-th img{width:100%;height:100%;object-fit:cover;display:block}
#vaBandeja .bn-av-th .bn-th-vid{position:absolute;bottom:2px;left:2px;background:rgba(15,23,42,.82);color:#fff;font-size:9px;font-weight:700;padding:1px 4px;border-radius:4px}
#vaBandeja .bn-av-th .bn-th-more{position:absolute;inset:0;background:rgba(15,23,42,.62);color:#fff;font-size:13px;font-weight:800;display:flex;align-items:center;justify-content:center}
#vaBandeja details{margin-top:10px;font-size:12.5px;color:var(--va-suave)}`;
  document.head.appendChild(st);

  // [K 12-12, Q24] Aviso permanente (no descartable) en todos los módulos mientras alguna bolsa o plataforma esté en negativo
  const nb = document.createElement('div');
  nb.id = 'vaNegBanner'; nb.hidden = true;
  // [K 23-12] Aviso unificado de modo sin cobertura en las 6 apps (regla permanente UI común)
  const ob = document.createElement('div');
  ob.id = 'vaOffBanner'; ob.hidden = true;
  ob.textContent = 'Sin cobertura: trabajando en local. Tus cambios se sincronizarán al volver la red.';
  function pintarOffBanner() {
    if (document.documentElement.classList.contains('va-emb')) { ob.hidden = true; return; }
    ob.hidden = typeof navigator === 'undefined' || navigator.onLine !== false;
  }
  const escM = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtM = n => esPrivM() ? '•••• €' : ((Number(n) || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €');
  function getNegItems() {
    const items = [];
    const pref = actual ? '../' : './';
    try {
      const r = JSON.parse(localStorage.getItem(P + 'va-inv-resumen') || 'null');
      const cj = r && r.cajas;
      if (cj) Object.keys(cj).forEach(id => {
        if (typeof cj[id] === 'number' && cj[id] < -0.005) {
          const o = window.VAComun && window.VAComun.get ? window.VAComun.get(id) : null;
          items.push({ modulo: 'inversiones', ico: '📈', nom: (o && o.nombre) || 'Plataforma', val: cj[id], url: pref + 'Inversiones/#tab=operaciones&cuenta=' + encodeURIComponent(id) });
        }
      });
    } catch (e) {}
    try {
      const bn = JSON.parse(localStorage.getItem(P + 'va-bolsas-neg') || '[]');
      if (Array.isArray(bn)) bn.forEach(x => {
        if (x && typeof x.saldo === 'number' && x.saldo < -0.005) {
          items.push({ modulo: 'ahorros', ico: '💰', nom: x.nombre || 'Bolsa', val: x.saldo, url: pref + 'Ahorros/#patrimonio' });
        }
      });
    } catch (e) {}
    return items;
  }
  function pintarNegBanner() {
    if (document.documentElement.classList.contains('va-emb')) { nb.hidden = true; return; }
    const items = getNegItems();
    if (!items.length) { nb.hidden = true; nb.innerHTML = ''; pintarCampana(); if (bnEl && bnEl.classList.contains('on')) pintarBandeja(); return; }
    nb.hidden = false;
    nb.innerHTML = '<span>⚠ Saldo negativo:</span>' + items.map(it => `<a href="${it.url}">${it.ico} ${escM(it.nom)} (${fmtM(it.val)})</a>`).join('<span>·</span>');
    pintarCampana();
    if (bnEl && bnEl.classList.contains('on')) pintarBandeja();
  }

  // [K 13-12, Paso 4] Campana 🔔 arriba a la derecha en cabecera común + Hoja transparente de Bandeja (COM_BANDEJA)
  const APPS_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/></svg>';
  function unificarBotonApps() {
    document.querySelectorAll('[data-apps]').forEach(btn => {
      if (btn.querySelector('svg')) return;
      btn.innerHTML = `<span style="display:flex;height:1.35rem;align-items:center;justify-content:center">${APPS_SVG}</span>Apps`;
    });
  }
  let bellBtn = null;
  let privBtn = null;
  const EYE_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/></svg>';
  function pintarBotonPriv() {
    if (!privBtn) return;
    const on = esPrivM();
    privBtn.classList.toggle('on', on);
    privBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    privBtn.setAttribute('aria-label', on ? 'Mostrar cifras' : 'Ocultar cifras');
    privBtn.title = on ? 'Cifras ocultas (pulsa para mostrar)' : 'Ocultar cifras';
    privBtn.innerHTML = on ? EYE_OFF_SVG : EYE_SVG;
  }
  function inyectarBotonPriv() {
    if (document.documentElement.classList.contains('va-emb') || privBtn || !APP_DINERO.includes(actualKey)) return;
    const slot = document.querySelector('[data-va-bell-slot]');
    const hdr = document.querySelector('header');
    if (!slot && !hdr) return;
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('data-va-priv', '');
    b.onclick = () => { if (window.VAComun && window.VAComun.toggleCifrasOcultas) window.VAComun.toggleCifrasOcultas(); };
    if (slot) {
      slot.insertBefore(b, slot.firstChild);
    } else {
      if (getComputedStyle(hdr).position === 'static') hdr.style.position = 'relative';
      b.style.position = 'absolute'; b.style.top = 'calc(12px + env(safe-area-inset-top))'; b.style.right = '54px';
      hdr.appendChild(b);
    }
    privBtn = b;
    pintarBotonPriv();
  }
  function inyectarCampana() {
    if (document.documentElement.classList.contains('va-emb') || bellBtn) return;
    const slot = document.querySelector('[data-va-bell-slot]');
    const hdr = document.querySelector('header');
    if (!slot && !hdr) return;
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('data-va-bell', ''); b.setAttribute('aria-label', 'Bandeja'); b.title = 'Bandeja';
    b.innerHTML = '🔔<i class="va-bdg" hidden></i>';
    b.onclick = () => abrirBandeja();
    if (slot) {
      slot.appendChild(b);
    } else {
      if (getComputedStyle(hdr).position === 'static') hdr.style.position = 'relative';
      b.style.position = 'absolute'; b.style.top = 'calc(12px + env(safe-area-inset-top))'; b.style.right = '12px';
      hdr.appendChild(b);
    }
    bellBtn = b;
  }
  function pintarCampana() {
    if (!bellBtn) return;
    const C = window.VAComun;
    const pend = C && C.bandeja ? C.bandeja(false).length : 0;
    const avs = C && C.avisosPareja ? C.avisosPareja(false).length : 0;
    const negs = getNegItems().length;
    const badge = pend + avs + negs + (C && C.avisosDeuda ? C.avisosDeuda().length : 0);
    bellBtn.hidden = false;
    bellBtn.classList.toggle('has-pend', badge > 0);
    const bi = bellBtn.querySelector('.va-bdg');
    if (bi) { bi.hidden = badge === 0; bi.textContent = badge > 99 ? '99+' : String(badge); }
  }

  const bnEl = document.createElement('div');
  bnEl.id = 'vaBandeja'; bnEl.className = 'va-pop';
  // data-bn-num dice cómo se lee el campo (importe o cantidad), con la misma regla que en todas las apps. Los importes se guardan al céntimo; precios y cantidades, sin redondear.
  const leeCampo = i => i ? window.VAComun.leerNumero(i.value, i.dataset.bnNum).valor : 0;
  const leeEuros = i => Math.round(leeCampo(i) * 100) / 100;
  // Si lo escrito no es un número o tiene dos lecturas, se dice en la fila mientras se escribe. false = así no se puede apuntar
  function avisarNumero(i) {
    const n = window.VAComun.avisoNumero(i.value, i.dataset.bnNum), a = i.closest('.bn-it').querySelector('.num-aviso');
    a.textContent = n.texto; a.classList.toggle('mal', n.mal); a.hidden = !n.texto;
    return !n.mal;
  }
  bnEl.addEventListener('input', e => { if (e.target.matches('[data-bn-num]')) avisarNumero(e.target); });
  const fmtQtyM = n => {
    const v = Number(n) || 0;
    return v > 0 ? v.toFixed(8).replace(/\.?0+$/, '').replace('.', ',') : '';
  };
  function dupAhorros(it, otrosPend) {
    if (it.modulo !== 'ahorros' || !(it.importe > 0)) return null;
    try {
      const f0 = new Date((it.fecha || new Date().toISOString().slice(0, 10)) + 'T12:00:00').getTime();
      // Un préstamo o un pago de deuda también es dinero que entra o que sale: el aviso del banco llega como ingreso o gasto
      const C = window.VAComun, esDeu = t => t === 'deuda' || t === 'amortizacion';
      const dir = (m, aviso) => !esDeu(m.tipo) ? m.tipo : aviso && m.tipoOrig ? m.tipoOrig : (m.tipo === 'deuda') === (C.sentidoDe(C.getDeuda(m.deudaId) || {}) !== 'me_deben') ? 'ingreso' : 'gasto';
      const coincide = m => m && !m.borrado && dir(m, m.modulo) === dir(it, true)
        && Math.abs((Number(m.importe) || 0) - it.importe) <= 1
        && Math.abs((new Date((m.fecha || '2000-01-01') + 'T12:00:00').getTime() - f0) / 864e5) <= 2;
      if (it.tipo !== 'traspaso') {
        const ah = JSON.parse(localStorage.getItem(P + 'va-ahorros-v1') || 'null');
        const cp = JSON.parse(localStorage.getItem(P + 'va-ahorros-compartidos') || 'null');
        const movs = (ah && Array.isArray(ah.movs) ? ah.movs : []).concat(cp && Array.isArray(cp.list) ? cp.list : []);
        const hitMov = movs.find(coincide);
        if (hitMov) return hitMov;
      }
      // [K 25-12, #88] También detectar posibles duplicados contra otras filas pendientes más antiguas de la propia Bandeja
      if (Array.isArray(otrosPend) && otrosPend.length > 1) {
        const tsIt = Number(it.tsIngesta) || Number(it.ts) || 0;
        const hitBn = otrosPend.find(x => {
          if (!x || x.id === it.id || x.modulo !== 'ahorros' || !coincide(x)) return false;
          const tsX = Number(x.tsIngesta) || Number(x.ts) || 0;
          return tsX < tsIt || (tsX === tsIt && String(x.id).localeCompare(String(it.id)) < 0);
        });
        if (hitBn) return { concepto: (hitBn.concepto || 'Bandeja') + ' · en Bandeja', enBandeja: true };
      }
      return null;
    } catch (e) { return null; }
  }
  function avisarSinSitio(que) {
    window.VAUI.toast('⚠️ La memoria de este navegador está llena. ' + que + ' Libera espacio y vuelve a intentarlo.', { ms: 9000 });
  }
  // La Bandeja se repinta entera (llega otro aviso, se descarta una fila, cambia el tipo…): lo ya tecleado en cada fila se recoge antes y se repone después
  const claveBn = e => [...e.attributes].map(a => a.name).find(n => /^data-bn-/.test(n) && n !== 'data-bn-num');
  function recogerEscrito() {
    const filas = {};
    bnEl.querySelectorAll('.bn-it').forEach(f => {
      const campos = {}, foco = document.activeElement;
      f.querySelectorAll('input,select').forEach(e => {
        const k = claveBn(e); if (!k || k === 'data-bn-tipo') return;   // el tipo se guarda al elegirlo
        const def = e.type === 'checkbox' ? e.defaultChecked : e.tagName === 'SELECT' ? ([...e.options].find(o => o.defaultSelected) || e.options[0] || {}).value : e.defaultValue;
        const v = e.type === 'checkbox' ? e.checked : e.value;
        if (v !== def) campos[k] = v;
      });
      const det = f.querySelector('details'), kf = f.contains(foco) && claveBn(foco);
      filas[f.dataset.bnId] = { campos, abierto: !!(det && det.open), foco: kf ? { k: kf, i: foco.type === 'text' ? foco.selectionStart : null, j: foco.type === 'text' ? foco.selectionEnd : null } : null };
    });
    return filas;
  }
  const filaBn = id => [...bnEl.querySelectorAll('.bn-it')].find(f => f.dataset.bnId === id);
  function reponerEscrito(filas, soloListas) {
    Object.entries(filas).forEach(([id, x]) => {
      const f = filaBn(id); if (!f) return;
      Object.entries(x.campos).forEach(([k, v]) => {
        const e = f.querySelector('[' + k + ']'); if (!e || (e.tagName === 'SELECT') !== soloListas) return;
        if (e.type === 'checkbox') { if (!e.disabled) e.checked = v; return; }
        e.value = v;
        if (!soloListas) ['input', 'change'].forEach(n => e.dispatchEvent(new Event(n, { bubbles: true })));
      });
      if (soloListas) return;
      const det = f.querySelector('details'); if (det && x.abierto) det.open = true;
      const e = x.foco && f.querySelector('[' + x.foco.k + ']'); if (!e) return;
      e.focus({ preventScroll: true }); if (x.foco.i !== null) e.setSelectionRange(x.foco.i, x.foco.j);
    });
  }
  function pintarBandeja() {
    const C = window.VAComun;
    const negs = getNegItems();
    const pend = C && C.bandeja ? C.bandeja(false) : [];
    const avs = C && C.avisosPareja ? C.avisosPareja(false) : [];
    const modDe = x => String((x && x.modulo) || 'ahorros').toLowerCase();
    const negsProp = negs.filter(x => modDe(x) === actualKey);
    const negsOtros = negs.filter(x => modDe(x) !== actualKey);
    const pendProp = pend.filter(x => modDe(x) === actualKey);
    const pendOtros = pend.filter(x => modDe(x) !== actualKey);
    const avsProp = avs.filter(x => modDe(x) === actualKey);
    const avsOtros = avs.filter(x => modDe(x) !== actualKey);
    const otrosMap = new Map();
    const sumarOtro = mod => { otrosMap.set(mod, (otrosMap.get(mod) || 0) + 1); };
    negsOtros.forEach(x => sumarOtro(modDe(x)));
    pendOtros.forEach(x => sumarOtro(modDe(x)));
    avsOtros.forEach(x => sumarOtro(modDe(x)));
    const histTodos = C && C.bandeja ? C.bandeja(true).filter(x => x.estado !== 'pendiente') : [];
    const hist = (actualKey && actualKey !== 'comunes' ? histTodos.filter(x => modDe(x) === actualKey) : histTodos).slice(0, 25);
    const mv = C && C.modulos ? C.modulos() : { ahorros: true, inversiones: true, bolsas: false };
    const bolsas = C && C.cuentas ? C.cuentas() : [];
    const hayBolsaCobee = bolsas.some(b => b && b.exentoIrpf);
    const plats = C && C.plataformas ? C.plataformas().filter(x => !x.borrado) : [];
    const optsBolsa = sel => `<option value="">Sin bolsa</option>` + bolsas.map(b => `<option value="${escM(b.id)}"${b.id === sel ? ' selected' : ''}>${escM(b.nombre)}</option>`).join('');
    const optsPlat = sel => `<option value="">— Plataforma —</option>` + plats.map(p => `<option value="${escM(p.id)}"${p.id === sel ? ' selected' : ''}>${escM(p.nombre)}</option>`).join('');
    const deu = C && C.avisosDeuda ? C.avisosDeuda() : [], deuProp = actualKey === 'deudas' ? deu : [];
    if (!deuProp.length) deu.forEach(() => sumarOtro('deudas'));
    const total = pend.length + avs.length + negs.length + deu.length;
    const pref = actual ? '../' : './';

    let html = `<div class="va-hoja" role="dialog"><div class="va-cab"><span>🔔 Bandeja${total ? ' (' + total + ')' : ''}</span><button type="button" class="va-x" aria-label="Cerrar">✕</button></div>`;
    if (negsProp.length) {
      html += `<div class="bn-neg"><b>⚠ Saldo negativo:</b> ` + negsProp.map(it => `<a href="${it.url}">${it.ico} ${escM(it.nom)} (${fmtM(it.val)})</a>`).join(' · ') + `</div>`;
    }
    if (avsProp.length) {
      const REC_ACC = ['rec_borrado', 'rec_quitado', 'rec_tarjeta_quitada', 'rec_compartir'];
      const recThumbsHtml = av => {
        const items = (av.datos && Array.isArray(av.datos.items)) ? av.datos.items : [];
        if (!items.length) return '';
        const show = items.slice(0, 4);
        const extra = items.length - show.length;
        return `<div class="bn-av-thumbs">${show.map((it, i) => {
          const url = typeof window.vaRecMediaUrl === 'function'
            ? window.vaRecMediaUrl(it.thumbKey || it.r2Key, it.demoUrl || '')
            : (it.demoUrl || '');
          const isLastMore = extra > 0 && i === show.length - 1;
          return `<button type="button" class="bn-av-th" data-av-preview-id="${escM(av.id)}" data-av-preview-idx="${i}" title="Ver en grande">
            ${url ? `<img src="${escM(url)}" alt="" loading="lazy">` : '<span style="font-size:20px">🖼️</span>'}
            ${it.tipo === 'vid' ? '<span class="bn-th-vid">▶</span>' : ''}
            ${isLastMore ? `<span class="bn-th-more">+${extra + 1}</span>` : ''}
          </button>`;
        }).join('')}</div>`;
      };
      html += avsProp.map(av => {
        const meta = APP_META[modDe(av)] || { icono: '🔔' };
        const thHtml = recThumbsHtml(av);
        if (av.accion === 'rec_compartir') {
          const hSug = (av.datos && av.datos.hitoTitulo) ? av.datos.hitoTitulo : '';
          return `<div class="bn-av bn-av-col" data-av-id="${escM(av.id)}" data-av-rec="1">
            <div class="bn-av-txt"><b>${meta.icono} ${escM(av.titulo || 'Recuerdos · compartir')}</b>${escM(av.mensaje || '')}${hSug ? `<div style="font-size:12px;color:var(--va-suave);margin-top:2px">Tarjeta sugerida: <b>${escM(hSug)}</b></div>` : ''}</div>
            ${thHtml}
            <div class="bn-av-acts">
              <button type="button" class="bn-av-keep" data-av-rec-act="aceptar_pareja" data-av-rec-id="${escM(av.id)}">💑 Aceptar en pareja</button>
              <button type="button" class="bn-av-sec" data-av-rec-act="aceptar_pareja_otra" data-av-rec-id="${escM(av.id)}">📁 Otra tarjeta</button>
              <button type="button" class="bn-av-del" data-av-rec-act="rechazar_pareja" data-av-rec-id="${escM(av.id)}">✕ Rechazar</button>
            </div>
          </div>`;
        }
        if (av.accion === 'rec_borrado' || av.accion === 'rec_quitado' || av.accion === 'rec_tarjeta_quitada') {
          return `<div class="bn-av bn-av-col" data-av-id="${escM(av.id)}" data-av-rec="1">
            <div class="bn-av-txt"><b>${meta.icono} ${escM(av.titulo || 'Recuerdos')}</b>${escM(av.mensaje || '')}</div>
            ${thHtml}
            <div class="bn-av-acts">
              <button type="button" class="bn-av-keep" data-av-rec-act="privado" data-av-rec-id="${escM(av.id)}">🔒 Mantener como propia</button>
              <button type="button" class="bn-av-del" data-av-rec-act="borrar" data-av-rec-id="${escM(av.id)}">🗑️ Borrar del todo</button>
            </div>
          </div>`;
        }
        if (av.accion === 'rec_rechazado') {
          return `<div class="bn-av bn-av-col" data-av-id="${escM(av.id)}">
            <div class="bn-av-txt"><b>${meta.icono} ${escM(av.titulo || 'Recuerdos')}</b>${escM(av.mensaje || '')}</div>
            ${thHtml}
            <div class="bn-av-acts">
              <button type="button" class="bn-av-keep" data-av-ok="${escM(av.id)}">✓ Entendido</button>
            </div>
          </div>`;
        }
        return `<div class="bn-av" data-av-id="${escM(av.id)}">
          <div class="bn-av-txt"><b>${meta.icono} ${escM(av.titulo || 'Aviso')}</b>${escM(maskTxtM(av.mensaje || ''))}</div>
          <button type="button" class="bn-av-ok" data-av-ok="${escM(av.id)}">✓ Visto</button>
        </div>`;
      }).join('');
      const avsNormales = avsProp.filter(a => !REC_ACC.includes(a.accion));
      if (avsNormales.length > 1) html += `<button type="button" class="bn-sec" id="vaAvTodos" style="width:100%;margin:0 0 8px">Marcar todos como vistos</button>`;
    }
    html += deuProp.map(x => `<div class="bn-av" data-deu-aviso="${escM(x.deudaId)}"><div class="bn-av-txt"><b>🤝 ${x.cobro ? 'Toca cobrar' : 'Toca pagar'}</b>${escM(C.nombreDeuda(C.getDeuda(x.deudaId)))}${x.importe ? ' · ' + fmtM(x.importe) : ''} · desde el ${x.fecha.split('-').reverse().join('/')}</div>
      <button type="button" class="bn-av-ok" data-deu-pago="${x.total}">${x.cobro ? 'Apuntar cobro' : 'Apuntar pago'}</button></div>`).join('');
    if (pendProp.length) {
      html += pendProp.map(it => {
        const esInv = modDe(it) === 'inversiones';
        const esStaking = esInv && it.origen === 'staking';
        const esDivAuto = esInv && it.origen === 'dividendo_auto';
        const modOculto = esInv ? !mv.inversiones : !mv.ahorros;
        const dup = !esInv ? dupAhorros(it, pendProp) : null;
        const chk = esStaking ? (!modOculto && Number(it.cantidad) > 0) : (!modOculto && !dup && (Number(it.importe) > 0));
        // [K 01-01] Deudas: al aceptar se abre el alta con todo puesto, para elegir la deuda, repartir o crear otra
        const esDeu = it.tipo === 'deuda' || it.tipo === 'amortizacion', entra = C.entraBandeja(it), hab = esDeu ? C.deudaHabitual(it) : null, dHab = hab && hab.tipo === it.tipo ? C.getDeuda(hab.deudaId) : null;
        const oDeu = (t, txt) => `<option value="${t}"${it.tipo === t ? ' selected' : ''}>${txt}</option>`;
        const optsDeu = esInv || (!mv.deudas && !esDeu) ? '' : entra ? oDeu('deuda', '↓ Deuda recibida') + oDeu('amortizacion', '↓ Me pagan una deuda') : oDeu('amortizacion', '↑ Pago de deuda') + oDeu('deuda', '↑ Presto dinero');
        const modTag = esInv ? '📈 Inversiones' : '💰 Ahorros';
        const impVal = it.importe > 0 ? String(it.importe).replace('.', ',') : '';
        const qtyVal = esStaking ? fmtQtyM(it.cantidad) : '';
        const pxVal = esStaking && it.precioUnitario > 0 ? String(it.precioUnitario).replace('.', ',') : '';
        const fechaIso = (/^\d{4}-\d{2}-\d{2}$/.test(String(it.fecha || ''))) ? String(it.fecha) : new Date().toISOString().slice(0, 10);
        const fechaBonita = fechaIso.split('-').reverse().join('/');
        const retDedVal = (it.retencionDeducible != null && Number(it.retencionDeducible) >= 0) ? String(it.retencionDeducible).replace('.', ',') : '';
        const comVal = Number(it.comision) > 0 ? String(it.comision).replace('.', ',') : '';
        const detResumenExtra = (esInv && !esStaking && it.retencionDeducible != null && Math.abs(Number(it.retencionDeducible) - (Number(it.retencion) || 0)) >= 0.005)
          ? ` · IRPF ded. ${fmtM(it.retencionDeducible)}`
          : '';
        const detHtml = `<details class="bn-det">
            <summary><span data-bn-fsum>${escM(fechaBonita)}</span>${escM(detResumenExtra)} · Detalles</summary>
            <div class="bn-det-body">
              ${esInv ? `<div class="bn-grid">
                <div><label class="bn-lbl">Fecha</label><input type="date" data-bn-fecha value="${escM(fechaIso)}"></div>
                <div><label class="bn-lbl">Comisión (€)</label><input type="text" inputmode="decimal" data-bn-com data-bn-num="importe" data-va-priv-inp placeholder="0,00" value="${escM(comVal)}"></div>
              </div>${!esStaking ? `<div class="bn-grid">
                <div><label class="bn-lbl">Ret. deducible IRPF (€)</label><input type="text" inputmode="decimal" data-bn-retded data-bn-num="importe" data-va-priv-inp placeholder="Igual que retención" value="${escM(retDedVal)}"></div>
                <div><label class="bn-lbl">${it.exDate ? 'Ex-dividendo' : 'Divisa'}</label><input type="text" disabled value="${escM(it.exDate ? String(it.exDate).split('-').reverse().join('/') : (it.divisa || 'EUR'))}"></div>
              </div>` : ''}` : `<div><label class="bn-lbl">Fecha</label><input type="date" data-bn-fecha value="${escM(fechaIso)}"></div>`}
            </div>
          </details>`;
        return `<div class="bn-it" data-bn-id="${escM(it.id)}">
          <div class="bn-top">
            <input type="checkbox" data-bn-chk${chk ? ' checked' : ''}${modOculto ? ' disabled' : ''}>
            <span class="bn-tag">${modTag}</span>
            ${esStaking ? `<span class="bn-tag tr">Staking ${escM(it.simbolo || '')}</span>` : ''}
            ${esDivAuto ? `<span class="bn-tag tr">Dividendo ${escM(it.simbolo || '')}</span>` : ''}
            ${it.emparejado ? '<span class="bn-tag tr">Traspaso emparejado</span>' : ''}
            ${it.pago === 'cobee' ? '<span class="bn-tag">Cobee</span>' : ''}
            ${dup ? `<span class="bn-tag warn">⚠ Posible duplicado (${escM(dup.concepto)})</span>` : ''}
            ${modOculto ? '<span class="bn-tag warn">Módulo oculto</span>' : ''}
            <button type="button" class="bn-del" data-bn-del="${escM(it.id)}" title="Descartar">✕</button>
          </div>
          ${esStaking ? `<div class="bn-grid">
            <input type="text" inputmode="decimal" data-bn-qty data-bn-num="cantidad" data-va-priv-inp placeholder="Cantidad (${escM(it.simbolo || 'uds')})" value="${escM(qtyVal)}">
            <input type="text" data-bn-con placeholder="Concepto" value="${escM(it.concepto || '')}">
          </div>
          <div class="bn-grid" style="margin-top:6px">
            <select data-bn-plat>${optsPlat(it.plataformaId || '')}</select>
            <input type="text" inputmode="decimal" data-bn-px data-bn-num="importe" data-va-priv-inp placeholder="Precio unit. (€)" value="${escM(pxVal)}">
          </div>` : `<div class="bn-grid">
            <input type="text" inputmode="decimal" data-bn-imp data-bn-num="importe" data-va-priv-inp placeholder="Importe (€)" value="${escM(impVal)}">
            <input type="text" data-bn-con placeholder="Concepto" value="${escM(it.concepto || '')}">
          </div>
          ${esInv ? `<div class="bn-grid" style="margin-top:6px">
            <select data-bn-plat>${optsPlat(it.plataformaId || '')}</select>
            <input type="text" inputmode="decimal" data-bn-ret data-bn-num="importe" data-va-priv-inp placeholder="Retención (€, opc.)" value="${it.retencion ? escM(String(it.retencion).replace('.', ',')) : ''}">
          </div>` : `<div class="${mv.bolsas || it.bolsaId ? 'bn-grid' : ''}" style="margin-top:6px">
            <select data-bn-tipo>
              <option value="gasto"${it.tipo === 'gasto' ? ' selected' : ''}>− Gasto</option>
              <option value="ingreso"${it.tipo === 'ingreso' ? ' selected' : ''}>+ Ingreso</option>
              ${mv.bolsas || it.tipo === 'traspaso' ? `<option value="traspaso"${it.tipo === 'traspaso' ? ' selected' : ''}>⇄ Traspaso</option>` : ''}
              ${optsDeu}
            </select>
            ${mv.bolsas || it.bolsaId ? `<select data-bn-bolsa>${optsBolsa(it.bolsaId || '')}</select>` : ''}
          </div>
          ${(mv.bolsas || it.bolsaDestinoId) && it.tipo === 'traspaso' ? `<div style="margin-top:6px"><select data-bn-bdest>${optsBolsa(it.bolsaDestinoId || '')}</select></div>` : ''}
          ${esDeu ? `<div class="bn-raw">${dHab ? 'Como la última vez: <b>' + escM(C.nombreDeuda(dHab)) + '</b>. Al aceptar lo confirmas.' : 'Al aceptar eliges la deuda.'}</div>` : ''}
          ${!hayBolsaCobee && !esDeu && it.tipo !== 'traspaso' ? `<label class="bn-cb"><input type="checkbox" data-bn-cobee${it.pago === 'cobee' ? ' checked' : ''}>Pagado con Cobee</label>` : ''}`}`}
          <div class="num-aviso" role="status" hidden></div>
          ${detHtml}
          ${it.raw ? `<div class="bn-raw">${it.app ? escM(it.app) + ': ' : ''}${escM(maskTxtM(it.raw))}</div>` : ''}
        </div>`;
      }).join('');
      html += `<button type="button" class="bn-act" id="vaBnAceptar">Aceptar marcadas</button>`;
    }
    if (otrosMap.size) {
      const ordenApps = ['ahorros', 'inversiones', 'tareas', 'deudas', 'impuestos', 'recuerdos', 'comunes'];
      const modsOtros = [...otrosMap.keys()].sort((a, b) => {
        const ia = ordenApps.indexOf(a), ib = ordenApps.indexOf(b);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
      });
      html += `<div style="margin-top:${(pendProp.length || negsProp.length) ? '10px' : '0'}">` + modsOtros.map(mod => {
        const n = otrosMap.get(mod) || 0;
        const meta = APP_META[mod] || { nombre: mod.charAt(0).toUpperCase() + mod.slice(1), icono: '🔔', ruta: mod };
        const txtN = n === 1 ? '1 notificación' : n + ' notificaciones';
        return `<div class="bn-other" data-bn-other="${escM(mod)}">
          <span>Tienes ${txtN} en <b>${escM(meta.nombre)}</b></span>
          <a class="bn-ir" href="${pref}${meta.ruta}/#bandeja=1">${meta.icono} Ir</a>
        </div>`;
      }).join('') + `</div>`;
    }
    if (hist.length) {
      html += `<details><summary>Historial / entrenamiento (${hist.length})</summary><div style="margin-top:6px">` +
        hist.map(x => `<div style="padding:4px 0;border-bottom:1px solid var(--va-gris-tenue)">${x.estado === 'aceptada' ? '✔' : '✕'} <b>${escM(x.concepto || x.app || '')}</b> ${x.importe ? fmtM(x.importe) : ''} <span style="opacity:.7">(${escM(x.fecha || '')})</span></div>`).join('') +
        `<button type="button" class="bn-sec" id="vaBnCopiar">Copiar JSON (para reglas)</button></div></details>`;
    }
    html += `</div>`;
    const escrito = recogerEscrito(), hojaAntes = bnEl.querySelector('.va-hoja'), alto = hojaAntes ? hojaAntes.scrollTop : 0;
    bnEl.querySelectorAll('input.va-mc-sel-inp').forEach(inp => { if (inp._vaMcApi && inp._vaMcApi.destroy) inp._vaMcApi.destroy(); });
    bnEl.innerHTML = html;
    reponerEscrito(escrito, true);   // las listas, antes de convertirlas en desplegables propios
    if (window.VAComun && window.VAComun.unificarSelects) window.VAComun.unificarSelects(bnEl);

    bnEl.querySelectorAll('.bn-neg a').forEach(a => a.addEventListener('click', () => bnEl.classList.remove('on')));
    bnEl.querySelectorAll('[data-av-ok]').forEach(b => {
      b.onclick = () => {
        if (C && C.marcarAvisoLeido) C.marcarAvisoLeido(b.dataset.avOk);
        pintarBandeja(); pintarCampana();
        if (!C.bandeja(false).length && !(C.avisosPareja ? C.avisosPareja(false).length : 0) && !getNegItems().length) bnEl.classList.remove('on');
      };
    });
    bnEl.querySelectorAll('[data-deu-pago]').forEach(b => {
      b.onclick = () => C.abrirEnModulo('Ahorros', 'pago=' + encodeURIComponent(b.closest('[data-deu-aviso]').dataset.deuAviso) + (Number(b.dataset.deuPago) ? '&imp=' + b.dataset.deuPago : ''), () => { pintarBandeja(); pintarCampana(); });
    });
    bnEl.querySelectorAll('[data-av-preview-id]').forEach(b => {
      b.onclick = () => {
        const avId = b.dataset.avPreviewId;
        const idx = Number(b.dataset.avPreviewIdx) || 0;
        const av = C && C.avisosPareja ? C.avisosPareja(false).find(a => a.id === avId) : null;
        if (av && av.datos && Array.isArray(av.datos.items) && av.datos.items.length) {
          window.dispatchEvent(new CustomEvent('va-rec-preview', { detail: { av, items: av.datos.items, idx } }));
        }
      };
    });
    bnEl.querySelectorAll('[data-av-rec-act]').forEach(b => {
      b.onclick = () => {
        const avId = b.dataset.avRecId;
        const accion = b.dataset.avRecAct;
        const av = C && C.avisosPareja ? C.avisosPareja(false).find(a => a.id === avId) : null;
        if (av) {
          const detail = { av, accion, handled: false, deferRead: false };
          window.dispatchEvent(new CustomEvent('va-rec-borrado-resuelto', { detail }));
          if (detail.deferRead) return;
          if (!detail.handled) { window.VAUI.ir('../Recuerdos/#bandeja=1'); return; }   // solo Recuerdos sabe hacerlo: el aviso sigue sin leer hasta que se responda allí
        }
        if (C && C.marcarAvisoLeido) C.marcarAvisoLeido(avId);
        pintarBandeja(); pintarCampana();
        if (!C.bandeja(false).length && !(C.avisosPareja ? C.avisosPareja(false).length : 0) && !getNegItems().length) bnEl.classList.remove('on');
      };
    });
    const btnAvT = bnEl.querySelector('#vaAvTodos');
    if (btnAvT) btnAvT.onclick = () => {
      if (C && C.marcarAvisosModuloLeidos) C.marcarAvisosModuloLeidos(actualKey);
      pintarBandeja(); pintarCampana();
      if (!C.bandeja(false).length && !(C.avisosPareja ? C.avisosPareja(false).length : 0) && !getNegItems().length) bnEl.classList.remove('on');
    };
    bnEl.querySelectorAll('[data-bn-tipo]').forEach(sel => {
      sel.onchange = () => {
        const el = sel.closest('.bn-it'), x = el && C.bandeja(true).find(r => r.id === el.dataset.bnId);
        if (x) { const v = sel.value; C.upsertBandeja(Object.assign({}, x, { clave: C.claveAviso(x), tipo: v, tipoOrig: v === 'gasto' || v === 'ingreso' ? v : x.tipoOrig || x.tipo })); pintarBandeja(); }
      };
    });
    bnEl.querySelectorAll('[data-bn-fecha]').forEach(inp => {
      inp.onchange = () => {
        const sum = inp.closest('.bn-det')?.querySelector('[data-bn-fsum]');
        if (sum && /^\d{4}-\d{2}-\d{2}$/.test(inp.value)) sum.textContent = inp.value.split('-').reverse().join('/');
      };
    });
    bnEl.querySelectorAll('[data-bn-retded]').forEach(inp => {
      inp.oninput = () => { inp.dataset.edited = '1'; };
    });
    bnEl.querySelectorAll('[data-bn-del]').forEach(b => {
      b.onclick = () => {
        const x = C.bandeja(true).find(r => r.id === b.dataset.bnDel);
        if (x) C.upsertBandeja(Object.assign({}, x, { estado: 'descartada' }));
        pintarBandeja(); pintarCampana();
      };
    });
    const btnCop = bnEl.querySelector('#vaBnCopiar');
    if (btnCop) btnCop.onclick = () => {
      const txt = JSON.stringify(C.bandeja(true).slice(0, 50));
      try { navigator.clipboard.writeText(txt); btnCop.textContent = '¡Copiado!'; } catch (e) {}
    };
    const btnAc = bnEl.querySelector('#vaBnAceptar');
    if (btnAc) btnAc.onclick = () => {
      const rows = [...bnEl.querySelectorAll('.bn-it')].filter(el => el.querySelector('[data-bn-chk]')?.checked);
      if (!rows.length) return;
      const malos = rows.flatMap(el => [...el.querySelectorAll('[data-bn-num]')]).filter(i => !avisarNumero(i));
      if (malos.length) {
        const i = malos[0], det = i.closest('details'); if (det) det.open = true;
        avisarNumero(i); window.VAUI.toast('Corrige el número marcado'); i.focus(); return;
      }
      let nAh = 0, nInv = 0;
      let ahData = null, invData = null;
      const deDeuda = [];   // se confirman una a una en el alta de Ahorros
      const aceptadas = [];   // se marcan al final, solo si lo apuntado ha quedado guardado
      const leerAh = () => {
        if (ahData) return ahData;
        try { ahData = JSON.parse(localStorage.getItem(P + 'va-ahorros-v1') || 'null'); } catch (e) {}
        if (!ahData || !Array.isArray(ahData.movs)) ahData = { v: 1, movs: [], emojis: {}, periodo: 'mes', saldoInicial: 0 };
        return ahData;
      };
      const leerInv = () => {
        if (invData) return invData;
        try { invData = JSON.parse(localStorage.getItem(P + 'va-inv-v1') || 'null'); } catch (e) {}
        if (!invData || !Array.isArray(invData.ops)) invData = { v: 1, cuentas: [], activos: [], ops: [], caja: [], config: {} };
        return invData;
      };
      const apunta = (l, x) => { const i = l.findIndex(y => y && y.id === x.id); if (i < 0) l.push(x); else l[i] = x; };   // el mismo id = ya aceptada en otro móvil
      rows.forEach(el => {
        const id = el.dataset.bnId;
        const orig = C.bandeja(true).find(r => r.id === id);
        if (!orig) return;
        const fechaInp = (el.querySelector('[data-bn-fecha]')?.value || '').trim();
        const fecha = /^\d{4}-\d{2}-\d{2}$/.test(fechaInp) ? fechaInp : (orig.fecha || new Date().toISOString().slice(0, 10));
        if (orig.modulo === 'inversiones' && orig.origen === 'staking') {
          const qty = leeCampo(el.querySelector('[data-bn-qty]'));
          if (!(qty > 0)) return;
          const px = leeCampo(el.querySelector('[data-bn-px]'));
          const com = leeEuros(el.querySelector('[data-bn-com]'));
          const concepto = (el.querySelector('[data-bn-con]')?.value || '').trim() || orig.concepto || ('Staking ' + (orig.simbolo || ''));
          const cuentaId = el.querySelector('[data-bn-plat]')?.value || orig.plataformaId || '';
          const inv = leerInv();
          const op = {
            id: C.idApunte(orig),
            fecha, cuentaId, activoId: orig.activoId || '', tipo: 'dividendo_staking', cantidad: qty, precioUnitario: px,
            comision: com, divisa: orig.divisa || 'EUR', tipoCambioEUR: 1, mueveCaja: false, origenCaja: false, retencion: 0,
            nota: concepto, ts: Date.now()
          };
          apunta(inv.ops, op); nInv++;
          if (orig.stakingId) {
            inv.config = inv.config || {};
            inv.config.stakingBase = inv.config.stakingBase || {};
            inv.config.stakingBase[orig.stakingId] = {
              rewardsTotal: Number(orig.stakingRewardsTotal) || 0,
              staked: Number(orig.stakingStaked) || 0,
              total: Number(orig.stakingTotal) || 0,
              fecha, ts: Date.now()
            };
          }
          const valorEur = Math.round(qty * px * 100) / 100;
          aceptadas.push(Object.assign({}, orig, {
            estado: 'aceptada', fecha, cantidad: qty, precioUnitario: px, comision: com, importe: valorEur, concepto, plataformaId: cuentaId,
            apuntado: { modulo: 'inversiones', opId: op.id, fecha, cantidad: qty, precioUnitario: px, comision: com, cuentaId, activoId: orig.activoId || '' }
          }));
          return;
        }
        const imp = leeEuros(el.querySelector('[data-bn-imp]'));
        if (!(imp > 0)) return;
        const concepto = (el.querySelector('[data-bn-con]')?.value || '').trim() || orig.concepto || 'Notificación';
        if (orig.modulo === 'inversiones') {
          const cuentaId = el.querySelector('[data-bn-plat]')?.value || orig.plataformaId || '';
          const ret = leeEuros(el.querySelector('[data-bn-ret]'));
          const com = leeEuros(el.querySelector('[data-bn-com]'));
          const retDedEl = el.querySelector('[data-bn-retded]');
          const retDed = (retDedEl && retDedEl.dataset.edited === '1' && retDedEl.value.trim() !== '')
            ? leeEuros(retDedEl)
            : ((orig.retencionDeducible != null && Math.abs(ret - (Number(orig.retencion) || 0)) < 0.005)
              ? Number(orig.retencionDeducible)
              : ret);
          const inv = leerInv();
          const op = {
            id: C.idApunte(orig),
            fecha, cuentaId, activoId: orig.activoId || '', tipo: 'dividendo_staking', cantidad: 0, precioUnitario: imp,
            comision: com, divisa: 'EUR', tipoCambioEUR: 1, mueveCaja: true, origenCaja: true, retencion: ret,
            ...(retDed !== ret ? { retencionDeducible: retDed } : {}),
            nota: concepto, ts: Date.now()
          };
          apunta(inv.ops, op); nInv++;
          if (orig.divKey) {
            inv.config = inv.config || {};
            inv.config.divBase = inv.config.divBase || {};
            inv.config.divBase[orig.divKey] = { fecha, importe: imp, retencion: ret, opId: op.id, ts: Date.now() };
          }
          aceptadas.push(Object.assign({}, orig, { estado: 'aceptada', fecha, importe: imp, concepto, plataformaId: cuentaId, retencion: ret, comision: com, retencionDeducible: retDed, apuntado: { modulo: 'inversiones', opId: op.id, fecha, activoId: orig.activoId || '', importe: imp, cuentaId, retencion: ret, comision: com } }));
        } else {
          const tipoM = el.querySelector('[data-bn-tipo]')?.value || orig.tipo || 'gasto';
          const bolsaId = el.querySelector('[data-bn-bolsa]')?.value || '';
          const bolsaDestinoId = tipoM === 'traspaso' ? (el.querySelector('[data-bn-bdest]')?.value || orig.bolsaDestinoId || '') : '';
          if (tipoM === 'deuda' || tipoM === 'amortizacion') { deDeuda.push(Object.assign({}, orig, { clave: C.claveAviso(orig), fecha, importe: imp, concepto, bolsaId })); return; }
          const ah = leerAh();
          const mov = {
            id: C.idApunte(orig),
            fecha, tipo: tipoM, importe: imp, concepto
          };
          const chkCb = el.querySelector('[data-bn-cobee]');
          const pagoCb = chkCb ? chkCb.checked : (orig.pago === 'cobee');
          const esCbB = (pagoCb || (C.esBolsaExenta && C.esBolsaExenta(bolsaId))) && (tipoM === 'gasto' || tipoM === 'ingreso');
          if (esCbB) mov.pago = 'cobee';
          if (bolsaId && (!mov.pago || (C.esBolsaExenta && C.esBolsaExenta(bolsaId)))) mov.bolsaId = bolsaId;
          if (tipoM === 'traspaso' && bolsaDestinoId) mov.bolsaDestinoId = bolsaDestinoId;
          apunta(ah.movs, mov); nAh++;
          aceptadas.push(Object.assign({}, orig, { estado: 'aceptada', fecha, tipo: tipoM, importe: imp, concepto, pago: esCbB ? 'cobee' : '', bolsaId, bolsaDestinoId, apuntado: { modulo: 'ahorros', movId: mov.id, fecha, tipo: tipoM, importe: imp, concepto, pago: esCbB ? 'cobee' : '', bolsaId, bolsaDestinoId } }));
        }
      });
      if (nAh && !window.VASync.guardar(P + 'va-ahorros-v1', ahData)) nAh = 0;
      if (nInv && !window.VASync.guardar(P + 'va-inv-v1', invData)) nInv = 0;
      const guardadas = aceptadas.filter(x => (x.apuntado.modulo === 'inversiones' ? nInv : nAh));
      guardadas.forEach(x => C.upsertBandeja(x, { silencioso: true }));
      if (guardadas.length < aceptadas.length) avisarSinSitio('No se ha apuntado: sigue en la Bandeja.');
      if (aceptadas.length && !guardadas.length) return;   // sin repintar: se conserva lo corregido en las filas
      deDeuda.forEach(x => C.upsertBandeja(x, { silencioso: true }));
      if (nAh || nInv) {
        if (C && C.sincronizarNtfyTrasLectura) C.sincronizarNtfyTrasLectura();
        window.dispatchEvent(new CustomEvent('va-bandeja-aplicada', { detail: { nAh, nInv } }));
      }
      const acaba = () => { pintarBandeja(); pintarCampana(); if (!C.bandeja(false).length && !(C.avisosPareja ? C.avisosPareja(false).length : 0) && !getNegItems().length) bnEl.classList.remove('on'); };
      acaba();
      const sigue = () => {
        const x = deDeuda.shift(); if (!x) return;
        let hecho = false;
        C.abrirEnModulo('Ahorros', 'pago=&bn=' + encodeURIComponent(x.id), r => {
          if (hecho) return; hecho = true;
          if (r && r.id) window.dispatchEvent(new CustomEvent('va-bandeja-aplicada', { detail: { nAh: 1, nInv: 0 } }));
          acaba(); sigue();
        });
      };
      sigue();
    };
    reponerEscrito(escrito, false);
    const hoja = bnEl.querySelector('.va-hoja'); if (hoja && alto) hoja.scrollTop = alto;
  }
  function abrirBandeja() {
    if (window.VAComun && window.VAComun.limpiarNotifLocal) window.VAComun.limpiarNotifLocal();
    if (window.VAComun && window.VAComun.conciliarBandeja) window.VAComun.conciliarBandeja();
    if (!bnEl.classList.contains('on')) bnEl.querySelectorAll('.bn-it').forEach(f => f.remove());   // al abrirla de nuevo empieza limpia
    pintarBandeja();
    bnEl.classList.add('on');
  }
  function checkHashBandeja() {
    if (document.documentElement.classList.contains('va-emb')) return;
    const h = location.hash || '';
    if (!/(?:^#|&)bandeja=1(?:&|$)/i.test(h)) return;
    const limpio = h.replace(/^#/, '').split('&').filter(p => p && !/^bandeja=1$/i.test(p)).join('&');
    try { history.replaceState(null, '', location.pathname + location.search + (limpio ? '#' + limpio : '')); } catch (e) {}
    setTimeout(() => abrirBandeja(), 60);
  }
  window.vaAbrirBandeja = abrirBandeja;
  window.vaPintarBandeja = pintarBandeja;

  const m = document.createElement('div');
  m.id = 'vaMenu'; m.className = 'va-pop';
  function pintarMenu() {
    const mods = construirLista();
    const T = window.VATemas, pref = T.preferencia(), hoy = T.porFecha(new Date());
    const temasHtml = `<div class="va-priv-bar"><span class="va-priv-lbl">🎨 Fondo${T.actual().saludo ? ' · ' + T.actual().saludo : ''}</span></div><div class="va-temas">${
      [{ id: 'auto', icono: hoy.id === 'normal' ? '🗓️' : hoy.icono, nombre: 'De temporada' + (hoy.id === 'normal' ? '' : ' · ' + hoy.nombre) }, { id: 'normal', icono: '🔵', nombre: 'Original' }].map(t => `<button type="button" data-tema="${t.id}" aria-pressed="${t.id === pref}"${t.id === pref ? ' class="on"' : ''}>${t.icono ? t.icono + ' ' : ''}${t.nombre}</button>`).join('')}</div>`;
    const privOn = esPrivM();
    const privHtml = `<div class="va-priv-bar"><span class="va-priv-lbl">${privOn ? '🙈 Cifras de dinero ocultas' : '👁️ Cifras de dinero visibles'}</span><button type="button" class="va-priv-tog${privOn ? ' on' : ''}" data-priv-tog>${privOn ? 'Mostrar cifras' : 'Ocultar cifras'}</button></div>`;
    m.innerHTML = `<div class="va-hoja"><div class="va-cab"><span>${esTest ? 'VidaAdulta TEST' : 'VidaAdulta'}</span><button type="button" class="va-x" aria-label="Cerrar">✕</button></div><div class="rej">${
      mods.map(x => `<a href="../${x.ruta}/"${x.ruta.toLowerCase() === actual.toLowerCase() ? ' class="on"' : ''}><b>${x.icono}</b>${x.nombre}</a>`).join('')}</div>${privHtml}${temasHtml}</div>`;
    const pt = m.querySelector('[data-priv-tog]');
    if (pt) pt.onclick = () => { if (window.VAComun && window.VAComun.toggleCifrasOcultas) window.VAComun.toggleCifrasOcultas(); pintarMenu(); };
    m.querySelectorAll('[data-tema]').forEach(b => { b.onclick = () => { T.elegir(b.dataset.tema); pintarMenu(); }; });
  }
  pintarMenu();
  function fijarBarrasComunes() {
    if (document.documentElement.classList.contains('va-emb')) return;
    let wrap = document.getElementById('vaTopBars');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'vaTopBars';
      document.body.insertBefore(wrap, document.body.firstChild);
    }
    const tb = document.getElementById('testbar');
    if (tb) {
      if (esTest) tb.textContent = 'ENTORNO DE PRUEBAS · VidaAdulta Test (datos aislados)';
      if (tb.parentNode !== wrap) wrap.insertBefore(tb, wrap.firstChild);
    }
    if (ob.parentNode !== wrap) wrap.appendChild(ob);
    if (nb.parentNode !== wrap) wrap.appendChild(nb);
  }
  window.addEventListener('va-aviso-pareja', ev => {
    const av = ev && ev.detail; if (!av || document.documentElement.classList.contains('va-emb')) return;
    window.VAUI.toast('🔔 ' + (av.titulo || 'Aviso') + (av.mensaje ? ': ' + maskTxtM(av.mensaje) : ''), { ms: 5000, accion: { texto: 'Ver', fn: abrirBandeja } });
    pintarCampana();
    if (bnEl.classList.contains('on')) pintarBandeja();
  });

  const montar = () => {
    document.body.appendChild(m);
    document.body.appendChild(bnEl);
    [m, bnEl].forEach(el => window.VAUI.popup(el, { clase: 'on' }));
    fijarBarrasComunes();
    unificarBotonApps();
    inyectarCampana();
    inyectarBotonPriv();
    pintarOffBanner();
    pintarNegBanner();
    pintarCampana();
    if (window.VAComun && window.VAComun.unificarSelects) window.VAComun.unificarSelects(document.body);
    checkHashBandeja();
  };
  if (document.body) montar(); else document.addEventListener('DOMContentLoaded', montar);
  window.addEventListener('online', pintarOffBanner);
  window.addEventListener('offline', pintarOffBanner);
  window.addEventListener('hashchange', checkHashBandeja);
  window.addEventListener('storage', e => { if (e.key === P + 'va-inv-resumen' || e.key === P + 'va-bolsas-neg') pintarNegBanner(); if (e.key === P + 'va-comun-v1') pintarCampana(); });
  if (window.VAComun && window.VAComun.onCambio) window.VAComun.onCambio(() => { pintarNegBanner(); pintarCampana(); if (bnEl.classList.contains('on')) pintarBandeja(); });
  window.addEventListener('va-priv-cambio', () => {
    pintarBotonPriv();
    pintarNegBanner();
    if (bnEl.classList.contains('on')) pintarBandeja();
    if (m.classList.contains('on')) pintarMenu();
  });
  window.vaPintarNegBanner = pintarNegBanner;
  m.addEventListener('click', e => {
    const a = e.target.closest('a');
    if (a && a.classList.contains('on')) {
      e.preventDefault();
      m.classList.remove('on');
      if (window.VAComun && window.VAComun.irInicio) window.VAComun.irInicio();
    }
  });
  // Re-evalúa al abrir Apps (así desmarcar verAvanzado en Ahorros oculta Inversiones al instante sin F5)
  document.addEventListener('click', e => { if (e.target.closest('[data-apps]')) { pintarMenu(); m.classList.add('on'); } });
})();
