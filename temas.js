// Aspecto de temporada de VidaAdulta (window.VATemas). Un tema solo cambia variables, fondos y partículas; nunca datos ni disposición, ni los marcos embebidos.
//
// AÑADIR UN TEMA = añadir una entrada a TEMAS (y sus imágenes en temas/<id>/). Campos:
// Cada persona solo elige entre «De temporada» (el que toque por fecha) y «Original»: un tema pasado no se puede volver a poner [K 31-12].
//   id, nombre, icono   lo que sale en el menú Apps
//   desde, hasta        'MM-DD', los dos incluidos; puede cruzar el año. Si coinciden varios, manda el primero de la lista. Sin tema para hoy → Original
//   saludo              frase del menú Apps mientras está puesto (opcional)
//   barra               color de la barra del móvil (opcional)
//   La imagen, en tonos claros o medios: las tarjetas son translúcidas y su letra es oscura
//   vars                --vt-fondo (vertical), --vt-fondo-ancho (apaisado, para PC; opcional) y --vt-cabecera (obligatorias salvo la segunda, en CSS; las url() son relativas a temas/), y las que se quieran cambiar de HOJA (--vt-…)
//                       o de comun.css (--va-…)
//   particulas          [{ tipo, detras, … }] con un tipo de TIPOS; detras: true las pinta por debajo de las tarjetas
(function () {
  'use strict';
  const EMB = document.documentElement.classList.contains('va-emb');
  const KEY = 'va-tema', KEY_ANTIGUA = 'va-tema-navidad';
  const RUTA = new URL('temas/', document.currentScript.src).href;

  const TEMAS = [
    { id: 'normal', nombre: 'Original', icono: '🔵' },
    {
      id: 'navidad', nombre: 'Navidad', icono: '🎄', desde: '12-15', hasta: '12-30',
      saludo: '✨ ¡Felices Fiestas! 🎄🎅👑👑👑',
      vars: {
        '--vt-base': '#8ba7cc',
        '--vt-fondo': 'url(navidad/fondo.jpg) center bottom / cover no-repeat',
        '--vt-cabecera': 'linear-gradient(180deg,rgba(10,26,56,.34),rgba(10,26,56,.54)),url(navidad/cabecera.jpg) center 28% / cover no-repeat'
      },
      particulas: [{ tipo: 'nieve', n: 30 }]
    },
    {
      id: 'anonuevo', nombre: 'Año Nuevo', icono: '🎆', desde: '12-31', hasta: '01-07',
      saludo: '🎆 ¡Feliz Año Nuevo! 🥂🍇',
      barra: '#0c1f45',
      vars: {
        '--vt-base': '#9aa6cf',
        '--vt-fondo': 'url(anonuevo/fondo.jpg) center bottom / cover no-repeat',
        '--vt-fondo-ancho': 'url(anonuevo/fondo_ancho.jpg) center bottom / cover no-repeat',
        '--vt-cabecera': 'linear-gradient(180deg,rgba(10,26,56,.34),rgba(10,26,56,.54)),url(anonuevo/cabecera.jpg) center 28% / cover no-repeat'
      },
      particulas: [{ tipo: 'fuegos', detras: true, cada: 5 }, { tipo: 'confeti', detras: true, n: 26 }]   // detrás: un papelillo sobre una cifra parece un signo menos
    }
  ];

  // Los valores tras la coma son los de Navidad y sirven de partida a los demás
  const HOJA = `
html.va-tema:not(.va-emb){background:var(--vt-base)}
html.va-tema:not(.va-emb) body{background:transparent!important}
#vaTemaFondo{position:fixed;inset:0;z-index:-1;pointer-events:none;background:var(--vt-fondo);background-color:var(--vt-base)}
@media (min-aspect-ratio:1/1){#vaTemaFondo{background:var(--vt-fondo-ancho,var(--vt-fondo));background-color:var(--vt-base)}}
.va-particulas{position:fixed;inset:0;width:100%;height:100%;z-index:15;pointer-events:none}
.va-particulas.detras{z-index:-1}
body.chart-fs .va-particulas,body.va-vid-fs .va-particulas{display:none!important}
html.va-tema:not(.va-emb) body.va-vid-fs .card,
html.va-tema:not(.va-emb) .card:has(.hv-fs){
  backdrop-filter:none!important;-webkit-backdrop-filter:none!important;
}
html.va-tema:not(.va-emb) header{
  background:var(--vt-cabecera)!important;
  border-bottom:1px solid var(--vt-cabecera-borde,rgba(255,224,130,.42));
  text-shadow:0 1px 3px rgba(6,18,40,.55);
}
html.va-tema:not(.va-emb) .card,
html.va-tema:not(.va-emb) .f-drop{
  background:var(--vt-tarjeta,rgba(255,255,255,.46))!important;
  backdrop-filter:var(--vt-desenfoque,blur(3px));-webkit-backdrop-filter:var(--vt-desenfoque,blur(3px));
  border:1px solid var(--vt-tarjeta-borde,rgba(255,255,255,.62));
  box-shadow:var(--vt-tarjeta-sombra,0 4px 18px rgba(15,41,82,.14));
}
html.va-tema:not(.va-emb) .card input:not([type=checkbox]):not([type=radio]),
html.va-tema:not(.va-emb) .card select,
html.va-tema:not(.va-emb) .alta input{
  background-color:var(--vt-campo,rgba(255,255,255,.38))!important;
  border-color:rgba(15,41,82,.18);
  color:#132033;
}
html.va-tema:not(.va-emb) .seg,
html.va-tema:not(.va-emb) .emobtn,
html.va-tema:not(.va-emb) .stat:not(.s-out):not(.s-inv):not(.s-debt),
html.va-tema:not(.va-emb) .comp-fil,
html.va-tema:not(.va-emb) .weeknav button,
html.va-tema:not(.va-emb) .btn.sec{
  background:var(--vt-relleno,rgba(255,255,255,.36));
}
html.va-tema:not(.va-emb) .card label:not(:has(input)),
html.va-tema:not(.va-emb) .card .small,
html.va-tema:not(.va-emb) .card .stat .l,
html.va-tema:not(.va-emb) .card .mc .d,
html.va-tema:not(.va-emb) .card .weeknav .wk small{
  color:var(--vt-rotulo,#172740);
}
html.va-tema:not(.va-emb) main.llenar .lista.nueva{
  background:var(--vt-tarjeta,rgba(255,255,255,.46))!important;
  border-color:rgba(255,255,255,.78);
}
html.va-tema:not(.va-emb) main details > summary{
  background:var(--vt-suelto,rgba(255,255,255,.68));padding:5px 10px;border-radius:9px;width:fit-content;max-width:100%;color:#162438;
}
html.va-tema:not(.va-emb) .leyenda{
  background:var(--vt-suelto,rgba(255,255,255,.66));padding:4px 8px;border-radius:8px;color:#1b2c44;
}
html.va-tema:not(.va-emb) nav{
  background:var(--vt-nav,rgba(255,255,255,.74))!important;
  backdrop-filter:var(--vt-nav-desenfoque,blur(10px));-webkit-backdrop-filter:var(--vt-nav-desenfoque,blur(10px));
  border-top:1px solid var(--vt-nav-borde,rgba(255,255,255,.72))!important;
}
html.va-tema:not(.va-emb) body > a{
  background:var(--vt-enlace,rgba(255,255,255,.52))!important;
  backdrop-filter:var(--vt-desenfoque,blur(3px));-webkit-backdrop-filter:var(--vt-desenfoque,blur(3px));
  border:1px solid var(--vt-enlace-borde,rgba(255,255,255,.70));
  box-shadow:0 3px 14px rgba(15,41,82,.14);
}
html.va-tema:not(.va-emb) body > h1{
  color:#fff;text-shadow:0 2px 10px rgba(10,26,56,.65);
}
html.va-tema:not(.va-emb) header :is(.hpill,.pill-tax){text-shadow:none}
html.va-tema:not(.va-emb) main :is(.small,.vacio,.sec-tit,.calnav .t,.cal .cab,.sec-aj h3,.campo label):not(.card *),
html.va-tema:not(.va-emb) main > p{
  color:#132033;text-shadow:0 0 3px #fff,0 0 7px #fff,0 0 12px rgba(255,255,255,.9);
}
html.va-tema:not(.va-emb) main > p{background:var(--vt-suelto,rgba(255,255,255,.66));padding:8px 12px;border-radius:10px}`;

  // ---------- Qué tema toca ----------
  const leer = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const tema = id => TEMAS.find(t => t.id === id);
  // 'auto' (de temporada) o 'normal' (original). Quien desactivó la Navidad con el botón antiguo sigue en Original
  function preferencia() {
    const v = leer(KEY);
    if (v) return v === 'normal' ? v : 'auto';
    return leer(KEY_ANTIGUA) === 'off' ? 'normal' : 'auto';
  }
  function porFecha(d) {
    const h = String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    return TEMAS.find(t => t.desde && (t.desde <= t.hasta ? h >= t.desde && h <= t.hasta : h >= t.desde || h <= t.hasta)) || tema('normal');
  }
  const actual = () => preferencia() === 'auto' ? porFecha(new Date()) : tema('normal');
  function elegir(id) {
    try { localStorage.setItem(KEY, id); } catch (e) {}
    aplicar();
  }

  // ---------- Partículas ----------
  // Cada tipo recibe su entrada y devuelve pintar(ctx, ancho, alto, ms) → false si en ese momento no tiene nada que enseñar
  const azar = (a, b) => a + Math.random() * (b - a);
  const TIPOS = {
    nieve({ n }) {
      let copos = null;
      return (ctx, w, h, ms) => {
        copos = copos || Array.from({ length: n }, () => ({ x: azar(0, w), y: azar(0, h), r: azar(1.4, 3.8), vy: azar(.35, 1), vx: azar(-.125, .125), ph: azar(0, Math.PI * 2), a: azar(.42, .87) }));
        for (const f of copos) {
          f.y += f.vy;
          f.x += f.vx + Math.sin(ms * .0008 + f.ph) * .28;
          if (f.y > h + 6) { f.y = -6; f.x = azar(0, w); }
          if (f.x < -6) f.x = w + 6; else if (f.x > w + 6) f.x = -6;
          ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255,255,255,${f.a.toFixed(2)})`; ctx.fill();
        }
      };
    },
    confeti({ n }) {
      const COL = ['232,193,90', '246,222,150', '190,205,232', '111,163,224', '226,122,150'];
      let pap = null;
      return (ctx, w, h, ms) => {
        pap = pap || Array.from({ length: n }, (_, i) => ({ x: azar(0, w), y: azar(0, h), l: azar(5, 8), g: azar(2.5, 4), vy: azar(.45, 1), ph: azar(0, 6), gi: azar(.0012, .0026), c: COL[i % COL.length], a: azar(.6, .9) }));
        for (const f of pap) {
          f.y += f.vy;
          f.x += Math.sin(ms * .0009 + f.ph) * .45;
          if (f.y > h + 10) { f.y = -10; f.x = azar(0, w); }
          const giro = ms * f.gi + f.ph;
          ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(giro * .6); ctx.scale(1, Math.cos(giro * 1.7));   // el papel da la vuelta al caer
          ctx.fillStyle = `rgba(${f.c},${f.a.toFixed(2)})`; ctx.fillRect(-f.l / 2, -f.g / 2, f.l, f.g);
          ctx.restore();
        }
      };
    },
    fuegos({ cada }) {
      const COL = ['255,214,120', '255,240,200', '140,190,255', '255,160,180'], VIDA = 2100;
      let cohetes = [], sig = 0;
      return (ctx, w, h, ms) => {
        if (ms > sig) {
          sig = ms + azar(.7, 1.4) * cada * 1000;
          const n = 30, R = azar(.13, .22) * Math.min(w, 700);
          cohetes.push({ t: ms, x: azar(.12, .95) * w, y: azar(.06, .62) * h, c: COL[Math.floor(azar(0, COL.length))], R, chispas: Array.from({ length: n }, (_, i) => ({ a: i / n * Math.PI * 2 + azar(-.08, .08), f: azar(.72, 1) })) });
        }
        cohetes = cohetes.filter(c => ms - c.t < VIDA);
        for (const c of cohetes) {
          const k = (ms - c.t) / VIDA, abre = 1 - Math.pow(1 - k, 3), a = .85 * (1 - k) * Math.min(1, k * 12);
          ctx.lineWidth = 1.4; ctx.lineCap = 'round'; ctx.strokeStyle = `rgba(${c.c},${a.toFixed(3)})`;
          ctx.beginPath();
          for (const s of c.chispas) {
            const cae = 26 * k * k, r1 = c.R * abre * s.f, r0 = r1 * (.62 + .3 * k);
            ctx.moveTo(c.x + Math.cos(s.a) * r0, c.y + Math.sin(s.a) * r0 + cae * .7);
            ctx.lineTo(c.x + Math.cos(s.a) * r1, c.y + Math.sin(s.a) * r1 + cae);
          }
          ctx.stroke();
        }
        return cohetes.length > 0;
      };
    }
  };

  let capas = [], raf = 0;
  function medir() {
    capas.forEach(c => { c.w = innerWidth; c.h = innerHeight; c.cv.width = c.w * c.nitidez; c.cv.height = c.h * c.nitidez; });
  }
  function paso(ms) {
    raf = requestAnimationFrame(paso);
    const b = document.body.classList;
    if (ms - paso.ultimo < 33 || b.contains('chart-fs') || b.contains('va-vid-fs')) return;   // ~30 fps; con la pestaña oculta el navegador ya no llama
    paso.ultimo = ms;
    for (const c of capas) {
      if (!c.limpia) { c.ctx.setTransform(1, 0, 0, 1, 0, 0); c.ctx.clearRect(0, 0, c.cv.width, c.cv.height); }
      c.ctx.setTransform(c.nitidez, 0, 0, c.nitidez, 0, 0);
      c.limpia = c.pintar(c.ctx, c.w, c.h, ms) === false;
    }
  }
  paso.ultimo = 0;
  function pararParticulas() {
    cancelAnimationFrame(raf); raf = 0;
    capas.forEach(c => c.cv.remove()); capas = [];
  }
  function arrancarParticulas(lista) {
    if (!lista || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    capas = lista.map(p => {
      const cv = document.createElement('canvas');
      cv.className = 'va-particulas' + (p.detras ? ' detras' : ''); cv.setAttribute('aria-hidden', 'true');
      document.body.appendChild(cv);
      return { cv, ctx: cv.getContext('2d'), pintar: TIPOS[p.tipo](p), nitidez: p.tipo === 'nieve' ? 1 : Math.min(2, devicePixelRatio || 1) };
    });
    medir();
    raf = requestAnimationFrame(paso);
  }

  // ---------- Poner y quitar ----------
  const estilo = document.createElement('style'); estilo.id = 'vaTemaCss';
  const fondo = document.createElement('div'); fondo.id = 'vaTemaFondo'; fondo.setAttribute('aria-hidden', 'true');
  let puesto = null, barraNormal = null;
  function aplicar() {
    const t = actual(), vestido = !!t.vars, html = document.documentElement;
    if (EMB || t === puesto) return;
    puesto = t;
    if (vestido) {
      const vars = Object.entries(t.vars).map(([k, v]) => k + ':' + v.replace(/url\(/g, 'url(' + RUTA)).join(';');
      estilo.textContent = `html.va-tema{${vars}}${HOJA}`;
      document.head.appendChild(estilo);
    }
    html.classList.toggle('va-tema', vestido);
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) { if (barraNormal === null) barraNormal = meta.content; meta.content = t.barra || barraNormal; }
    pararParticulas();
    if (vestido) { document.body.prepend(fondo); arrancarParticulas(t.particulas); }
    else { fondo.remove(); estilo.remove(); }
  }

  window.VATemas = { preferencia, actual, elegir, porFecha };

  if (EMB) return;
  window.addEventListener('resize', medir, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) aplicar(); });   // la app abierta de un día para otro
  if (document.body) aplicar(); else document.addEventListener('DOMContentLoaded', aplicar);
})();
