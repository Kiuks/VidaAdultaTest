// Piezas comunes de pantalla de VidaAdulta: pop-ups, mensajes y confirmaciones (window.VAUI). Aspecto en comun.css.
//
// POP-UPS: VAUI.popup(el, { cerrar, x, fuera, foco, clase }) — se registra UNA vez y no hay que avisar de nada más: el gestor observa el elemento
// y sabe solo si está abierto. Todos se comportan igual: ✕, tocar fuera, Esc y botón atrás cierran SOLO el de arriba.
//   cerrar  función de la app que lo cierra (si al cerrar hay que guardar, limpiar…). Sin ella se oculta y ya está. Si no lo cierra, sigue abierto.
//   x       true: pone la ✕ arriba a la derecha, o usa la que ya haya en su cabecera. No hace falta darle onclick.
//   fuera   true: tocar el fondo lo cierra.
//   foco    true: al abrirse el foco pasa a la hoja, y al cerrarse vuelve al botón que lo abrió.
//   clase   si se abre poniendo una clase en vez de quitar hidden (p. ej. 'on', o 'chart-fs' en el body).
//
// Cómo se registra cada tipo:
//   fondo <div hidden> con la hoja dentro   VAUI.popup($('#dlg'), { cerrar: cerrarDlg })           se abre con el.hidden = false
//   <dialog>                                VAUI.popup($('#dlg'), { cerrar })                       se abre con el.showModal()
//   role=dialog sin fondo (menú flotante)   VAUI.popup($('#menu'), { cerrar })                      «fuera» = todo lo que no sea él
//   creado al vuelo                         VAUI.popup(bg, { cerrar: () => fin(null) })             se cierra con bg.remove()
//   abierto por clase                       VAUI.popup(el, { clase: 'on' })
//   pantalla completa (vídeo, gráfica)      VAUI.popup(caja, { clase: 'hv-fs', x: false, fuera: false, foco: false, cerrar: salir })
//   desplegable (matchcode)                 VAUI.popup(lista, { x: false, fuera: false, foco: false })   Esc y atrás cierran la lista antes que el pop-up
//   marco con otra app (abrirEnModulo)      VAUI.popup(iframe, { x: false, fuera: false })          atrás cierra lo que haya abierto dentro del marco
// Encima de un <dialog> abierto solo se ve otro <dialog> (el navegador lo pinta por delante de todo): ahí no abras un <div>.
//
// Navegar a otra app desde un pop-up: los enlaces <a> van solos; desde código, VAUI.ir(url) en vez de location.href = url.
(function () {
  'use strict';
  const EMB = document.documentElement.classList.contains('va-emb');
  const CAPA = 1000;
  const MS_TOAST = 2600, MS_SEGURO = 3000;
  const ES_X = /^[✕✖×]$/;

  const todos = [];     // registrados
  const pila = [];      // abiertos, el último es el de arriba

  // ---------- Qué está abierto ----------
  const abierta = p => p.el.isConnected && !p.el.hidden && p.el.style.visibility !== 'hidden'
    && (!p.esDialog || p.el.open) && (!p.clase || p.el.classList.contains(p.clase));
  const arriba = () => pila[pila.length - 1];
  const hijo = p => { try { return p.marco && p.el.contentWindow.VAUI || null; } catch (e) { return null; } };
  const padre = () => { try { return EMB && parent !== window && parent.VAUI || null; } catch (e) { return null; } };

  function actualizar(p) {
    const i = pila.indexOf(p), ab = abierta(p);
    if (ab && i < 0) alAbrir(p);
    else if (!ab && i >= 0) { pila.splice(i, 1); alCerrar(p); }
    if (p.el.isConnected) p.visto = true;
    else if (p.visto) todos.splice(todos.indexOf(p), 1);
  }
  function revisar() {
    todos.slice().forEach(actualizar);
    if (EMB) { const v = padre(); if (v) v.revisar(); return; }
    // Al abrir se anota ya (dentro del toque del usuario); al cerrar se espera, por si el mismo código abre otro o cambia de app
    if (niveles() > prof) cuadrar(); else setTimeout(cuadrar, 0);
  }
  // Con varios cambios en el mismo golpe, el orden de apertura es el de los avisos del observador
  function alCambiar(avisos) {
    avisos.forEach(a => todos.filter(p => p.el === a.target || [...a.addedNodes].includes(p.el)).forEach(actualizar));
    revisar();
  }
  const moAtributos = new MutationObserver(alCambiar), moHijos = new MutationObserver(alCambiar);
  const moHoja = new MutationObserver(() => pila.forEach(ponerX));   // si la app repinta la hoja, la ✕ vuelve

  function popup(el, cfg) {
    if (!el) return;
    const clase = cfg && cfg.clase || '';
    if (todos.some(p => p.el === el && p.clase === clase)) return;
    const p = Object.assign({ x: true, fuera: true, foco: true, cerrar: null }, cfg, {
      el, clase, esDialog: el.tagName === 'DIALOG', marco: el.tagName === 'IFRAME', sinFondo: el.tagName !== 'DIALOG' && el.getAttribute('role') === 'dialog'
    });
    todos.push(p);
    moAtributos.observe(el, { attributes: true, attributeFilter: ['hidden', 'open', 'class', 'style'] });
    moHijos.observe(el.parentNode || document.body, { childList: true });
    if (p.x) moHoja.observe(el, { childList: true, subtree: true });
    if (p.esDialog) el.addEventListener('cancel', e => {   // atrás de Android sobre un <dialog>
      if (e.target !== el) return;
      e.preventDefault(); e.stopImmediatePropagation();
      cerrar(p);
    });
    queueMicrotask(revisar);
  }

  function cerrar(p) {
    if (p.cerrar) p.cerrar();
    else if (p.marco) { const v = hijo(p); if (v && v.abiertos().length) v.cerrarArriba(); else p.el.remove(); }
    else if (p.clase) p.el.classList.remove(p.clase);
    else if (p.esDialog) p.el.close();
    else p.el.hidden = true;
    revisar();
  }
  function cerrarArriba() { const p = arriba(); if (p) cerrar(p); return !!p; }

  // ---------- Hoja, ✕ y foco ----------
  function hoja(p) {
    if (p.esDialog || p.sinFondo) return p.el;
    return p.el.querySelector('[role=dialog]') || (p.el.childElementCount === 1 ? p.el.firstElementChild : p.el);
  }
  function ponerX(p) {
    if (!p.x || p.el.querySelector('.va-x')) return;
    let b = [...p.el.querySelectorAll('button')].find(k => ES_X.test(k.textContent.trim())
      && (/cerrar/i.test((k.getAttribute('aria-label') || '') + k.title) || k.closest('.modal-head,.modal-cab,.cab,.hd')));
    if (!b) {
      b = document.createElement('button');
      b.type = 'button'; b.textContent = '✕'; b.className = 'va-x-nueva';
      hoja(p).prepend(b);
    }
    b.classList.add('va-x');
    if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', 'Cerrar');
  }

  let foco = null, focoAntes = null;
  document.addEventListener('focusin', e => { if (e.target !== foco) { focoAntes = foco; foco = e.target; } }, true);
  const seEscribe = b => b.matches('input:not([type=checkbox]):not([type=radio]):not([type=button]),textarea,select,[contenteditable]');
  const enfocar = b => { try { b.focus({ preventScroll: true }); } catch (e) {} };

  function alAbrir(p) {
    p.volver = p.el.contains(foco) ? focoAntes : foco;
    pila.push(p);
    if (!p.esDialog) p.el.style.zIndex = CAPA + pila.length;   // el último abierto, siempre encima
    ponerX(p);
    if (!p.foco || p.marco) return;
    const h = hoja(p);
    if (!h.hasAttribute('role')) h.setAttribute('role', 'dialog');
    h.setAttribute('aria-modal', 'true');
    if (!h.hasAttribute('tabindex')) h.tabIndex = -1;
    h.setAttribute('data-va-hoja', '');   // comun.css le quita el contorno: el foco en la hoja entera no señala nada
    if (!p.el.contains(document.activeElement)) enfocar(h);
  }
  function alCerrar(p) {
    if (!p.esDialog) p.el.style.zIndex = '';
    p.el.querySelectorAll('.sure').forEach(desarmar);   // un «¿Seguro?» a medias no vale para el siguiente registro que se abra
    if (!p.foco) return;
    const a = document.activeElement;
    if (a && a !== document.body && !p.el.contains(a)) return;
    // Nunca a un campo de texto: sacaría el teclado del móvil o reabriría su desplegable
    if (p.volver && p.volver.isConnected && !seEscribe(p.volver)) enfocar(p.volver);
    else if (arriba() && arriba().foco && !arriba().marco) enfocar(hoja(arriba()));
  }

  // ---------- ✕, tocar fuera y Esc ----------
  const parar = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  function esFuera(p, e, donde) {
    if (p.sinFondo) return !p.el.contains(e.target);
    if (e.target !== p.el || (donde && donde !== p.el)) return false;   // empezar a arrastrar dentro (seleccionar texto) y soltar fuera no cierra
    if (!p.esDialog) return true;
    const r = p.el.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  }
  let toque = null;   // qué había arriba al apoyar el dedo: si era un desplegable, ese toque lo cierra a él y no al pop-up
  window.addEventListener('pointerdown', e => { toque = { p: arriba(), donde: e.target }; foco = focoAntes = null; }, true);
  window.addEventListener('click', e => {
    todos.slice().forEach(actualizar);   // lo que se haya cerrado en este mismo instante ya no cuenta
    const p = arriba(), t = toque; toque = null;
    if (!p || !(e.target instanceof Element)) return;
    const x = e.target.closest('.va-x');
    if (x && p.el.contains(x)) { parar(e); cerrar(p); return; }
    if (!p.fuera || !esFuera(p, e, t && t.donde)) return;
    parar(e);
    if (!t || t.p === p) cerrar(p);
  }, true);
  window.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.isComposing || !arriba()) return;
    parar(e);
    cerrarArriba();
  }, true);

  // ---------- Botón atrás ----------
  // Cada pop-up abierto tiene una entrada propia en el historial ({vaui: nivel}); atrás gasta la última y cierra el de arriba.
  // Al cerrar de otra forma, cuadrar() retira la entrada sobrante. Dentro de un marco no se toca el historial: cuenta el padre.
  const nivelDe = s => s && s.vaui || 0;
  let prof = nivelDe(history.state), viajando = 0, saliendo = 0, cargada = document.readyState === 'complete';
  const niveles = () => pila.reduce((n, p) => { const v = hijo(p); return n + (v ? Math.max(1, v.abiertos().length) : 1); }, 0);

  function cuadrar() {
    if (EMB || viajando || saliendo) return;
    const dif = niveles() - prof;
    if (dif > 0) {
      history.scrollRestoration = 'manual';   // al volver, que la página de debajo no salte a donde estaba al abrir
      for (let i = 0; i < dif; i++) history.pushState(Object.assign({}, history.state, { vaui: ++prof }), '');
    } else if (dif < 0) {
      if (!cargada) return;
      viajando = setTimeout(() => { viajando = 0; prof = niveles(); }, 1000);   // el navegador no ha viajado: no insistir
      history.go(dif);
    } else if (!prof) history.scrollRestoration = 'auto';
  }
  window.addEventListener('popstate', e => {
    if (EMB) return;
    prof = nivelDe(e.state);
    if (viajando) { clearTimeout(viajando); viajando = 0; }
    else for (let n = niveles() - prof; n > 0 && pila.length; n--) cerrarArriba();
    cuadrar();
  });
  // Si el pop-up se cierra porque se va a otra app, retirar su entrada cancelaría el viaje
  window.addEventListener('beforeunload', () => {
    clearTimeout(saliendo);
    saliendo = setTimeout(() => { saliendo = 0; cuadrar(); }, 3000);   // era una descarga o un enlace externo: seguimos aquí
  });
  // Al volver a la app sobre la entrada de un pop-up que ya no está
  window.addEventListener('load', () => setTimeout(() => { cargada = true; cuadrar(); }, 0));
  window.addEventListener('pageshow', e => {
    if (!e.persisted) return;
    clearTimeout(saliendo); saliendo = 0; prof = nivelDe(history.state);
    revisar();
  });

  // La entrada del pop-up se sustituye por la app nueva, para que atrás vuelva a la pantalla y no a un pop-up que ya no existe
  function ir(url) { if (prof && !EMB) location.replace(url); else location.assign(url); }
  window.addEventListener('click', e => {
    if (!prof || EMB || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || !(e.target instanceof Element)) return;
    const a = e.target.closest('a[href]');
    if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download') || a.origin !== location.origin) return;
    e.preventDefault();
    ir(a.href);
  });

  // ---------- Mensaje flotante ----------
  let tst = null, tToast = 0;
  // toast(texto, { ms, accion: { texto, fn } }). En la capa superior del navegador (popover): se ve también con un <dialog> abierto.
  function toast(texto, o) {
    const v = padre(); if (v) return v.toast(texto, o);
    o = o || {};
    if (!tst) {
      tst = document.createElement('div');
      tst.id = 'vaToast'; tst.className = 'va-toast'; tst.setAttribute('role', 'status');
      if (tst.showPopover) tst.popover = 'manual'; else tst.hidden = true;
      document.body.appendChild(tst);
    }
    ocultarToast();
    tst.textContent = texto;
    tst.classList.toggle('con-accion', !!o.accion);
    tst.onclick = o.accion ? () => { ocultarToast(); o.accion.fn(); } : null;
    if (o.accion) { const b = document.createElement('button'); b.type = 'button'; b.textContent = o.accion.texto; tst.appendChild(b); }
    if (tst.showPopover) tst.showPopover(); else tst.hidden = false;
    tToast = setTimeout(ocultarToast, o.ms || MS_TOAST);
  }
  function ocultarToast() {
    clearTimeout(tToast);
    if (!tst.hidePopover) tst.hidden = true;
    else if (tst.matches(':popover-open')) tst.hidePopover();
  }

  // ---------- Confirmar un borrado ----------
  // UN registro propio: doble toque en el mismo botón. Se llama en cada toque: b.onclick = () => VAUI.doble(b, '¿Seguro?', borrar)
  const armados = new WeakMap();
  function desarmar(b) {
    const a = armados.get(b); if (!a) return false;
    clearTimeout(a.t); armados.delete(b);
    b.classList.remove('sure'); b.replaceChildren(...a.nodos);
    return true;
  }
  function doble(b, textoSeguro, fn) {
    if (desarmar(b)) { fn(); return; }
    armados.set(b, { nodos: [...b.childNodes], t: setTimeout(() => desarmar(b), MS_SEGURO) });
    b.textContent = textoSeguro || '¿Seguro?'; b.classList.add('sure');
  }

  // Varios registros, algo que afecta a la pareja o algo irreversible: pregunta aparte → Promise<boolean>
  function confirmar(o) {
    const v = padre(); if (v) return v.confirmar(o);
    return new Promise(res => {
      const d = document.createElement('dialog'), pon = (tag, cls, txt) => { const e = document.createElement(tag); e.className = cls; e.textContent = txt; return e; };
      const fin = si => { d.close(); d.remove(); res(si); };
      const no = pon('button', 'va-btn sec no', o.cancelar || 'Cancelar'), si = pon('button', 'va-btn si' + (o.peligro ? ' peligro' : ''), o.ok || 'Aceptar');
      no.type = si.type = 'button'; no.onclick = () => fin(false); si.onclick = () => fin(true);
      const pie = pon('div', 'va-pie', ''); pie.append(no, si);
      d.className = 'va-dialogo'; d.id = 'vaDlg';
      if (o.titulo) d.append(pon('div', 'va-tit', o.titulo));
      if (o.texto) d.append(pon('div', 'va-txt', o.texto));
      d.append(pie);
      document.body.appendChild(d);
      popup(d, { cerrar: () => fin(false) });
      d.showModal();
      (o.peligro ? no : si).focus();
    });
  }

  window.VAUI = { popup, abiertos: () => pila.map(p => p.el), cerrarArriba, toast, doble, confirmar, ir, revisar };
})();
