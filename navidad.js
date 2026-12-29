// Skin navideña opcional y 100 % frontend para VidaAdulta [K 18-12].
// Activa automáticamente del 15 dic al 7 ene (tras Reyes vuelve sola al tema normal).
// Reversible en 1 toque desde el menú Apps (por dispositivo). Nunca toca iframes embebidos (.va-emb) ni datos.
(function () {
  if (document.documentElement.classList.contains('va-emb')) return;
  const KEY = 'va-tema-navidad';
  const actual = (location.pathname.match(/\/(Ahorros|Tareas|Inversiones|Deudas|Impuestos|Recuerdos|Comunes)\//i) || [])[1] || '';
  let base = actual ? '../navidad/' : 'navidad/';
  try {
    if (document.currentScript && document.currentScript.src) {
      base = new URL('navidad/', document.currentScript.src).href;
    }
  } catch (e) {}

  function enTemporada() {
    const d = new Date(), m = d.getMonth(), day = d.getDate();
    return (m === 11 && day >= 15) || (m === 0 && day <= 7);
  }
  function activo() {
    try {
      const v = localStorage.getItem(KEY);
      if (v === 'on') return true;
      if (v === 'off') return false;
    } catch (e) {}
    return enTemporada();
  }
  function setActivo(on) {
    try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) {}
    aplicar();
  }

  let stEl = null, bgEl = null, cvEl = null, rafId = 0, flakes = [];

  function asegurarEstilo() {
    if (stEl) return;
    stEl = document.createElement('style');
    stEl.id = 'vaNavSt';
    stEl.textContent = `
html.va-navidad:not(.va-emb){background:#8ba7cc}
html.va-navidad:not(.va-emb) body{background:transparent!important}
#vaNavBg{position:fixed;inset:0;z-index:-1;pointer-events:none;background:#8ba7cc url("${base}fondo.jpg?v=2") center bottom / cover no-repeat}
#vaNieve{position:fixed;inset:0;width:100%;height:100%;z-index:15;pointer-events:none}
body.chart-fs #vaNieve,body.va-vid-fs #vaNieve{display:none!important}
html.va-navidad:not(.va-emb) body.va-vid-fs .card,
html.va-navidad:not(.va-emb) .card:has(.hv-fs){
  backdrop-filter:none!important;-webkit-backdrop-filter:none!important;
}
html.va-navidad:not(.va-emb) header{
  background:linear-gradient(180deg,rgba(10,26,56,.34),rgba(10,26,56,.54)),url("${base}cabecera.jpg?v=2") center 28% / cover no-repeat!important;
  border-bottom:1px solid rgba(255,224,130,.42);
  text-shadow:0 1px 3px rgba(6,18,40,.55);
}
html.va-navidad:not(.va-emb) .card,
html.va-navidad:not(.va-emb) .f-drop{
  background:rgba(255,255,255,.46)!important;
  backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);
  border:1px solid rgba(255,255,255,.62);
  box-shadow:0 4px 18px rgba(15,41,82,.14);
}
html.va-navidad:not(.va-emb) .card input:not([type=checkbox]):not([type=radio]),
html.va-navidad:not(.va-emb) .card select,
html.va-navidad:not(.va-emb) .alta input{
  background:rgba(255,255,255,.38)!important;
  border-color:rgba(15,41,82,.18);
  color:#132033;
}
html.va-navidad:not(.va-emb) .seg,
html.va-navidad:not(.va-emb) .emobtn,
html.va-navidad:not(.va-emb) .stat:not(.s-out):not(.s-inv):not(.s-debt),
html.va-navidad:not(.va-emb) .comp-fil,
html.va-navidad:not(.va-emb) .weeknav button,
html.va-navidad:not(.va-emb) .btn.sec{
  background:rgba(255,255,255,.36);
}
html.va-navidad:not(.va-emb) .card label,
html.va-navidad:not(.va-emb) .card .small,
html.va-navidad:not(.va-emb) .card .stat .l,
html.va-navidad:not(.va-emb) .card .mc .d,
html.va-navidad:not(.va-emb) .card .weeknav .wk small{
  color:#172740;
}
html.va-navidad:not(.va-emb) main.llenar .lista.nueva{
  background:rgba(255,255,255,.46)!important;
  border-color:rgba(255,255,255,.78);
}
html.va-navidad:not(.va-emb) details > summary{
  background:rgba(255,255,255,.68);padding:5px 10px;border-radius:9px;display:inline-block;color:#162438;
}
html.va-navidad:not(.va-emb) .leyenda{
  background:rgba(255,255,255,.66);padding:4px 8px;border-radius:8px;color:#1b2c44;
}
html.va-navidad:not(.va-emb) nav{
  background:rgba(255,255,255,.74)!important;
  backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);
  border-top:1px solid rgba(255,255,255,.72)!important;
}
html.va-navidad:not(.va-emb) body > a{
  background:rgba(255,255,255,.52)!important;
  backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);
  border:1px solid rgba(255,255,255,.70);
  box-shadow:0 3px 14px rgba(15,41,82,.14);
}
html.va-navidad:not(.va-emb) body > h1{
  color:#fff;text-shadow:0 2px 10px rgba(10,26,56,.65);
}
.va-nav-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:12px;padding-top:10px;border-top:1px solid #eef2f7}
.va-nav-sal{font-size:12.5px;color:#7a5a10;font-weight:600}
.va-nav-tog{border:1px solid #e2d3a8;background:#fffaf0;color:#7a5a10;border-radius:10px;padding:7px 11px;font-size:13px;font-weight:700;cursor:pointer}
.va-nav-tog.off{border-color:#d8e1ec;background:#f3f6fa;color:#516278}
`;
    document.head.appendChild(stEl);
  }

  function pararNieve() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (cvEl) { cvEl.remove(); cvEl = null; }
  }

  function arrancarNieve() {
    if (cvEl || !document.body) return;
    try { if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (e) {}
    cvEl = document.createElement('canvas');
    cvEl.id = 'vaNieve';
    cvEl.setAttribute('aria-hidden', 'true');
    document.body.appendChild(cvEl);
    const ctx = cvEl.getContext('2d');
    if (!ctx) { pararNieve(); return; }
    let w = 0, h = 0;
    const resize = () => {
      w = cvEl.width = window.innerWidth;
      h = cvEl.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize, { passive: true });
    flakes = Array.from({ length: 30 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 1.4 + Math.random() * 2.4,
      vy: 0.35 + Math.random() * 0.65,
      vx: (Math.random() - 0.5) * 0.25,
      ph: Math.random() * Math.PI * 2,
      a: 0.42 + Math.random() * 0.45
    }));
    let last = 0;
    const step = ts => {
      if (!cvEl) return;
      rafId = requestAnimationFrame(step);
      if (document.hidden || ts - last < 33) return;   // ~30 fps, ligero para batería móvil
      last = ts;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.vy;
        f.x += f.vx + Math.sin(ts * 0.0008 + f.ph) * 0.28;
        if (f.y > h + 6) { f.y = -6; f.x = Math.random() * w; }
        if (f.x < -6) f.x = w + 6;
        else if (f.x > w + 6) f.x = -6;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${f.a.toFixed(2)})`;
        ctx.fill();
      }
    };
    rafId = requestAnimationFrame(step);
  }

  function aplicar() {
    asegurarEstilo();
    const on = activo();
    document.documentElement.classList.toggle('va-navidad', on);
    if (on) {
      if (!bgEl && document.body) {
        bgEl = document.createElement('div');
        bgEl.id = 'vaNavBg';
        bgEl.setAttribute('aria-hidden', 'true');
        document.body.insertBefore(bgEl, document.body.firstChild);
      }
      arrancarNieve();
    } else {
      if (bgEl) { bgEl.remove(); bgEl = null; }
      pararNieve();
    }
  }

  window.VANavidad = {
    activo,
    enTemporada,
    setActivo,
    toggle: () => { setActivo(!activo()); return activo(); }
  };

  if (document.body) aplicar(); else document.addEventListener('DOMContentLoaded', aplicar);
})();
