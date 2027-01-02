// [K 31-12] Renta del trabajo y de autónomo (base general del IRPF), sin pantalla ni datos guardados: window.RentaCalc.
// Orientativo: declaración individual en territorio común. Plan de pensiones y deducciones (comunidad, vivienda): las que apunte cada uno [K 01-01].
(function (raiz) {
  'use strict';
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  // Escalas [desde, tipo %] de 2026. Autonómicas: Ministerio de Hacienda, «Tributación autonómica. Medidas 2026», cap. IV (23-09-2026). País Vasco y Navarra tienen Hacienda propia.
  // Se revisan cada enero y antes de la campaña: al añadir un año, subir ULTIMO y dejar en ANTES lo que tenía el anterior quien cambie.
  const ESTATAL = [[0, 9.5], [12450, 12], [20200, 15], [35200, 18.5], [60000, 22.5], [300000, 24.5]];
  const COMUNIDADES = {
    and: ['Andalucía', [[0, 9.5], [13000, 12], [21100, 15], [35200, 18.5], [60000, 22.5]]],
    ara: ['Aragón', [[0, 9.5], [13072.5, 12], [21210, 15], [36960, 18.5], [52500, 20.5], [60000, 23], [80000, 24], [90000, 25], [130000, 25.5]]],
    ast: ['Asturias', [[0, 9], [12450, 12], [17707.2, 14], [33007.2, 19.2], [53407.2, 21.5], [70000, 22.5], [90000, 25], [175000, 26]]],
    bal: ['Baleares', [[0, 9], [10000, 11.25], [18000, 14.25], [30000, 17.5], [48000, 19], [70000, 21.75], [90000, 22.75], [120000, 23.75], [175000, 24.75]]],
    can: ['Canarias', [[0, 9], [13748, 11.5], [19422, 14], [35924, 18.5], [57566, 23.5], [93268, 25], [123745, 26]]],
    cnt: ['Cantabria', [[0, 8.5], [13000, 11], [21000, 14.5], [35200, 18], [60000, 22.5], [90000, 24.5]]],
    clm: ['Castilla-La Mancha', [[0, 9.5], [12450, 12], [20200, 15], [35200, 18.5], [60000, 22.5]]],
    cyl: ['Castilla y León', [[0, 9], [12450, 12], [20200, 14], [35200, 18.5], [53407.2, 21.5]]],
    cat: ['Cataluña', [[0, 9.5], [12500, 12.5], [22000, 16], [33000, 19], [53000, 21.5], [90000, 23.5], [120000, 24.5], [175000, 25.5]]],
    ext: ['Extremadura', [[0, 7.75], [12450, 9.75], [20200, 16], [24200, 17.5], [35200, 21], [60000, 23.5], [80200, 24], [99200, 24.5], [120200, 25]]],
    gal: ['Galicia', [[0, 9], [12985.35, 11.65], [21068.6, 14.9], [35200, 18.4], [60000, 22.5]]],
    rio: ['La Rioja', [[0, 8], [12450, 10.6], [20200, 13.6], [35200, 17.8], [40000, 18.3], [50000, 19], [60000, 24.5], [120000, 27]]],
    mad: ['Madrid', [[0, 8.5], [13362.22, 10.7], [19004.63, 12.8], [35425.68, 17.4], [57320.4, 20.5]]],
    mur: ['Murcia', [[0, 9.5], [12450, 11.2], [20200, 13.3], [34000, 17.9], [60000, 22.5]]],
    val: ['Comunitat Valenciana', [[0, 8.8], [12000, 11.7], [22000, 14.6], [32000, 17], [42000, 19.4], [52000, 21.9], [62000, 24.4], [72000, 26.1], [100000, 27.35], [150000, 28.35], [200000, 29.35]]]
  };
  const PRIMERO = 2025, ULTIMO = 2026, ANTES = { 2025: {   // manual de la Renta 2025
    ext: [[0, 8], [12450, 10], [20200, 16], [24200, 17.5], [35200, 21], [60000, 23.5], [80200, 24], [99200, 24.5], [120200, 25]],
    val: [[0, 9], [12000, 12], [22000, 15], [32000, 17.5], [42000, 20], [52000, 22.5], [62000, 25], [72000, 26.5], [100000, 27.5], [150000, 28.5], [200000, 29.5]]
  } };
  // Año de los tramos que se usan para la Renta de ese año: si no es el mismo, la pantalla lo avisa
  const tramosDe = anio => Math.min(ULTIMO, Math.max(PRIMERO, Number(anio) || ULTIMO));
  const escala = (base, t) => t.reduce((s, [desde, tipo], i) => s + Math.max(0, Math.min(base, i + 1 < t.length ? t[i + 1][0] : Infinity) - desde) * tipo / 100, 0);
  const tipoEn = (base, t) => t.filter(([desde]) => base >= desde).pop()[1];
  // [K 02-01] Cuánto cae en cada tramo: [{ desde, hasta, tipo, base, cuota }]. Los tramos del Estado y los de la comunidad se cortan en sitios distintos: salen los de los dos a la vez, con los tipos sumados.
  // libre: los primeros euros que no pagan (el mínimo personal), como un tramo al 0 %. Las cuotas suman lo mismo que escala(base) − escala(libre).
  function repartoTramos(base, libre, tablas) {
    const cortes = [...new Set([0, libre].concat(...tablas.map(t => t.map(([d]) => d))))].sort((a, b) => a - b), out = [];
    cortes.forEach((desde, i) => {
      const hasta = i + 1 < cortes.length ? cortes[i + 1] : Infinity, en = Math.max(0, Math.min(base, hasta) - desde), tipo = desde < libre ? 0 : r2(tablas.reduce((s, t) => s + tipoEn(desde, t), 0)), u = out[out.length - 1];
      if (!(en > 0)) return;
      if (u && u.tipo === tipo) { u.hasta = hasta; u.base = r2(u.base + en); u.cuota = r2(u.base * tipo / 100); } else out.push({ desde, hasta, tipo, base: r2(en), cuota: r2(en * tipo / 100) });
    });
    return out;
  }

  // Seguridad Social del trabajador: 4,70 + 1,55 + 0,10 + MEI (0,17 en 2027; 0,15 en 2026; 0,13 en 2025), hasta la base máxima (Orden de cotización; la de 2027, del proyecto: revisar al publicarse)
  const SS = { 2025: [6.48, 4909.5], 2026: [6.5, 5101.2], 2027: [6.52, 5341.2] };
  const ssDe = anio => SS[Math.min(2027, Math.max(2025, Number(anio) || 2026))];
  function segSocial(bruto, anio, meses = 12) { const [tipo, tope] = ssDe(anio); return r2(Math.min(Math.max(0, Number(bruto) || 0), tope * meses) * tipo / 100); }

  // Reducción por rendimientos del trabajo (art. 20 LIRPF), sobre bruto − Seguridad Social; no vale con otras rentas de más de 6.500 €
  function reduccionTrabajo(neto, otras) {
    if (otras > 6500 || neto >= 19747.5) return 0;
    return r2(neto <= 14852 ? 7302 : neto <= 17673.52 ? 7302 - 1.75 * (neto - 14852) : 2364.34 - 1.14 * (neto - 17673.52));
  }
  // Deducción por sueldos bajos [importe, hasta qué bruto entera]; por encima baja 0,20 € por euro. 2026: RDL 5/2026; 2027: RDL 38/2026, que también la descuenta de la nómina
  const BAJOS = { 2026: [590.89, 17094], 2027: [1033.58, 18004] };
  const rebaja = (bruto, anio) => { const [imp, hasta] = BAJOS[anio] || [0, 0]; return r2(Math.max(0, Math.min(imp, imp - 0.2 * (bruto - hasta)))); };
  const deduccionSueldo = (bruto, otras, anio) => (!(bruto > 0) || otras > 6500 ? 0 : rebaja(bruto, anio));
  // Provisiones y gastos de difícil justificación del autónomo (estimación directa simplificada)
  const dificil = anio => (anio >= 2026 ? [0.10, 3000] : anio === 2023 ? [0.07, 2000] : [0.05, 2000]);
  // Plan de pensiones individual: 1.500 € al año y nunca más del 30 % de lo ganado trabajando (art. 52 LIRPF)
  const PLAN = [1500, 0.3];
  const MINIMO = 5550, HIJOS = [2400, 2700, 4000, 4500];
  const minimoDe = hijos => MINIMO + Array.from({ length: Math.max(0, Math.min(10, Number(hijos) || 0)) }, (_, i) => HIJOS[Math.min(i, 3)] / 2).reduce((a, b) => a + b, 0);

  // rentas: [{ tipo:'nomina', bruto, exento, ss, retenido } | { tipo:'autonomo', ingresos, gastos, cuota, retenido, pagos }] del año.
  // exento: parte del bruto que no paga IRPF (trabajo en el extranjero, dietas, ticket comida) pero sí cotiza. extra: { plan, deducciones } del año.
  // ahorro: resumenEjercicio del motor de Inversiones (o null). hijos: los de la casa; cada uno declara por su lado y cuenta la mitad.
  function calcular({ anio, rentas = [], comunidad, hijos = 0, ahorro = null, extra = {} }) {
    const S = (l, k) => l.reduce((t, x) => t + (Number(x[k]) || 0), 0), y = Number(anio), tabla = (ANTES[tramosDe(y)] || {})[comunidad] || (COMUNIDADES[comunidad] || [])[1];
    const nom = rentas.filter(x => x.tipo !== 'autonomo'), aut = rentas.filter(x => x.tipo === 'autonomo');
    const bruto = r2(S(nom, 'bruto')), exento = r2(Math.min(bruto, S(nom, 'exento'))), ss = r2(nom.reduce((t, x) => t + (typeof x.ss === 'number' ? x.ss : segSocial(x.bruto, y)), 0));
    const antes = aut.length ? r2(S(aut, 'ingresos') - S(aut, 'gastos') - S(aut, 'cuota')) : 0, [pct, tope] = dificil(y);
    const actividad = r2(antes - Math.min(tope, Math.max(0, antes) * pct));
    const deAhorro = ahorro ? Math.max(0, (Number(ahorro.ventas) || 0)) + Math.max(0, Number(ahorro.dividendos) || 0) : 0, otras = Math.max(0, actividad) + deAhorro;
    const neto = r2(bruto - exento - ss), reduccion = bruto > 0 ? Math.min(Math.max(0, neto - 2000), reduccionTrabajo(neto, otras)) : 0;
    const trabajo = bruto > 0 ? r2(Math.max(0, neto - 2000 - reduccion)) : 0, ganado = Math.max(0, trabajo + actividad);
    const plan = r2(Math.min(Math.max(0, Number(extra.plan) || 0), PLAN[0], ganado * PLAN[1])), base = r2(ganado - plan);
    const minimo = minimoDe(hijos);
    const pagado = r2(S(rentas, 'retenido') + S(aut, 'pagos'));
    const out = { bruto, exento, ss, neto, reduccion, trabajo, actividad, plan, base, minimo, pagado, sinComunidad: !tabla && rentas.length > 0 };
    if (!tabla) return Object.assign(out, { cuota: 0, deduccion: 0, otras: 0, resultado: null, tramo: 0, medio: 0, ahorroMinimo: 0 });
    const enBase = Math.min(minimo, base), cuotaIntegra = r2([ESTATAL, tabla].reduce((t, e) => t + escala(base, e) - escala(enBase, e), 0));
    const deduccion = Math.min(cuotaIntegra, deduccionSueldo(bruto - exento, otras, y)), otrasDed = r2(Math.min(cuotaIntegra - deduccion, Math.max(0, Number(extra.deducciones) || 0))), cuota = r2(cuotaIntegra - deduccion - otrasDed);
    // Lo que sobra del mínimo personal rebaja la base del ahorro, al 19 % de su primer tramo
    const ahorroMinimo = ahorro && ahorro.base > 0 ? r2(Math.min(minimo - enBase, ahorro.base, 6000) * 0.19) : 0;
    return Object.assign(out, { tramos: repartoTramos(base, enBase, [ESTATAL, tabla]), cuotaIntegra, cuota, deduccion, otras: otrasDed, resultado: r2(cuota - pagado), ahorroMinimo, tramo: base > minimo ? r2(tipoEn(base, ESTATAL) + tipoEn(base, tabla)) : 0, medio: base > 0 ? r2(cuota / base * 100) : 0 });
  }
  // ---------- Sueldo [K 01-01]: lo que descuentan de la nómina, para estimar el año sin el certificado ----------
  // Tipo de retención, en %: «Algoritmo de cálculo del tipo de retención» de la Agencia Tributaria (2026 y 2027). Situación familiar 3, hijos a medias. bruto: sin la parte exenta
  const RETENCION = [[0, 19], [12450, 24], [20200, 30], [35200, 37], [60000, 45], [300000, 47]], SIN_RETENER = [15876, 16342, 16867];
  function retencion({ anio, bruto, ss, hijos = 0 }) {
    const n = Math.max(0, Number(hijos) || 0), libre = SIN_RETENER[Math.min(2, n)], neto = Math.max(0, bruto - ss);
    if (!(bruto > libre)) return 0;
    const base = Math.max(0, neto - Math.min(neto, 2000) - reduccionTrabajo(neto, 0) - (n > 2 ? 600 : 0));
    let cuota = Math.max(0, escala(base, RETENCION) - escala(minimoDe(n), RETENCION) - (Number(anio) >= 2027 ? rebaja(bruto, Number(anio)) : 0));
    if (bruto <= 35200) cuota = Math.min(cuota, (bruto - libre) * 0.43);
    return Math.floor(cuota / bruto * 1e4 + 1e-6) / 100;   // se corta en el segundo decimal
  }
  // sueldos: [{ desde:'AAAA-MM', empresa, fijo, variable, exento, pagas }], fijo al año (0 = dejó de cobrar); variable y exento, lo de un año natural: cuentan los del último del año.
  // Devuelve el año como una nómina más { bruto, exento, ss, retenido } y lo que llega cada mes; null si ese año no hay sueldo.
  function sueldoDe({ sueldos = [], anio, hijos = 0 }) {
    const l = sueldos.filter(s => s && s.desde).sort((a, b) => (a.desde < b.desde ? -1 : 1)), y = Number(anio);
    const mes = Array.from({ length: 12 }, (_, i) => l.filter(s => s.desde <= y + '-' + String(i + 1).padStart(2, '0')).pop()).filter(s => s && s.fijo > 0);
    if (!mes.length) return null;
    const u = mes[mes.length - 1], pagas = Math.max(12, Number(u.pagas) || 12);
    const bruto = r2(mes.reduce((t, s) => t + s.fijo / 12, 0) + (Number(u.variable) || 0)), exento = r2(Math.min(bruto, Number(u.exento) || 0)), ss = segSocial(bruto, y, mes.length);
    const tipo = retencion({ anio: y, bruto: r2(bruto - exento), ss, hijos }), retenido = r2((bruto - exento) * tipo / 100);
    const paga = r2(u.fijo / pagas), ssMes = segSocial(u.fijo / 12, y, 1), irpf = r2(paga * tipo / 100);
    return { tipo, bruto, variable: r2(u.variable), exento, ss, retenido, neto: r2(bruto - ss - retenido), nombre: u.empresa || '', meses: mes.length, mes: { paga, ss: ssMes, irpf, neto: r2(paga - ssMes - irpf) }, extras: pagas - 12, extra: pagas > 12 ? r2(paga - irpf) : 0 };
  }
  // Dónde se hace la Renta: las comunidades de aquí y los sitios que la app no calcula
  const OTROS = { fuera: 'Fuera de España', pv: 'País Vasco', nav: 'Navarra' }, lugar = c => OTROS[c] || (COMUNIDADES[c] || [])[0] || '';
  const LUGARES = Object.keys(COMUNIDADES).concat(Object.keys(OTROS)).map(c => [c, lugar(c)]).sort((a, b) => (a[0] === 'fuera') - (b[0] === 'fuera') || a[1].localeCompare(b[1], 'es'));
  const api = { calcular, segSocial, retencion, sueldoDe, tramosDe, lugar, LUGARES, COMUNIDADES, TOPE_PLAN: PLAN[0] };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.RentaCalc = api;
})(typeof window !== 'undefined' ? window : this);
