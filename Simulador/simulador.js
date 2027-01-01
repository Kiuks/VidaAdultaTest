// [K 01-01] Simulador: qué pasaría año a año con unos supuestos. Sin pantalla ni datos guardados: window.SimCalc. Solo cifras, no recomienda nada.
// Simplificaciones: el IRPF se paga dentro de su año y con los últimos tramos que tiene la app; el dinero disponible no rinde; no se cuentan los impuestos de vender ni de rescatar el plan.
(function (raiz) {
  'use strict';
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  // Supuestos de un escenario nuevo. gasto y disponible vacíos (null) = lo que dice Ahorros hoy. compra: algo que se paga con un préstamo; cAhorra = lo que se deja de pagar al mes (el alquiler)
  const DEFECTO = { anios: 20, sueldoSube: 0, gasto: null, gastoSube: 0, disponible: null, invMes: 0, invRenta: 0, planAno: 0, planRenta: 0,
    compra: false, cAnio: 0, cPrecio: 0, cEntrada: 0, cGastos: 10, cInteres: 3, cPlazo: 25, cSube: 0, cAhorra: 0 };
  // real: { anio, mes (0-11), disponible, inversiones, bienes, meDeben, gasto (al mes), sueldos, perfil: año => ({ comunidad, hijos }), deudas: [{ pendiente, interes, cuota (0 = no se sabe) }] }, siempre en mi parte
  // personas: [{ rol, sueldos, perfil }] en lugar de sueldos y perfil si es de los dos: cada uno con su Renta; el plan es de planDe
  // con: { renta: RentaCalc, cuadroPagos, cuotaFrancesa } (los de la app)
  function simular(real, escenario, con) {
    const e = Object.assign({}, DEFECTO, escenario), crece = (pct, n) => Math.pow(1 + (Number(pct) || 0) / 100, n), mes0 = real.anio * 12 + real.mes, filas = [], meses = [];
    const gente = real.personas || [{ sueldos: real.sueldos, perfil: real.perfil }], delPlan = gente.find(x => x.rol && x.rol === e.planDe) || gente[0];
    const sueldo = y => gente.map(x => cobra(y, x)).reduce((t, x) => ({ neto: r2(t.neto + x.neto), irpf: r2(t.irpf + x.irpf) }), { neto: 0, irpf: 0 });
    const cobra = (y, x) => {
      const f = crece(e.sueldoSube, y - real.anio), p = x.perfil(y) || {}, s = con.renta.sueldoDe({ anio: y, hijos: p.hijos, sueldos: (x.sueldos || []).map(x => Object.assign({}, x, { fijo: x.fijo * f, variable: (x.variable || 0) * f })) });
      if (!s) return { neto: 0, irpf: 0 };
      const c = con.renta.calcular({ anio: y, comunidad: p.comunidad, hijos: p.hijos, rentas: [{ tipo: 'nomina', bruto: s.bruto, exento: s.exento, ss: s.ss }], extra: { plan: x === delPlan ? e.planAno : 0 } }), irpf = c.resultado === null ? s.retenido : c.cuota;
      return { neto: r2(s.bruto - s.ss - irpf), irpf };
    };
    // Cada préstamo, mes a mes: lo que se paga y lo que queda
    const prestamo = (capital, interes, cuota, desde) => { const c = cuota > 0 ? con.cuadroPagos({ capital, interes, cuota, mes: desde }) : null, m = new Map(c ? c.filas.map(f => [f.mes, f]) : []), fin = c ? c.filas[c.filas.length - 1].mes : Infinity;
      return { desde, fin, intereses: c ? c.intereses : 0, paga: i => (m.get(i) || { cuota: 0 }).cuota, queda: i => (i < desde ? 0 : m.has(i) ? m.get(i).queda : i > fin ? 0 : capital) }; };
    const deudas = (real.deudas || []).map(d => prestamo(d.pendiente, d.interes, d.cuota, mes0));
    let compra = null, mCompra = Infinity;
    if (e.compra && e.cPrecio > 0) {
      const entrada = Math.min(e.cPrecio, Math.max(0, e.cEntrada)), hipoteca = r2(e.cPrecio - entrada), gastos = r2(e.cPrecio * e.cGastos / 100), c = con.cuotaFrancesa(hipoteca, e.cInteres, Math.round(e.cPlazo * 12));
      mCompra = Math.max(mes0, (Number(e.cAnio) || real.anio) * 12);
      compra = { necesitas: r2(entrada + gastos), gastos, hipoteca, cuota: c ? c.cuota : 0, intereses: 0, anio: Math.floor(mCompra / 12), pct: null };
      if (hipoteca > 0 && c) { const p = prestamo(hipoteca, e.cInteres, c.cuota, mCompra); compra.intereses = p.intereses; deudas.push(p); } else if (hipoteca > 0) compra = Object.assign(compra, { sinPlazo: true });
    }
    let disp = e.disponible === null ? Number(real.disponible) || 0 : e.disponible, inv = Number(real.inversiones) || 0, plan = 0, minimo = null;
    const gasto = e.gasto === null ? Number(real.gasto) || 0 : e.gasto;
    for (let y = real.anio; y < real.anio + Math.max(1, Math.min(50, Math.round(e.anios))); y++) {
      const s = sueldo(y), f = { anio: y, meses: 0, neto: 0, irpf: 0, gastos: 0, cuotas: 0 }; let i;
      for (i = Math.max(mes0, y * 12); i < (y + 1) * 12; i++) {
        const g = gasto * crece(e.gastoSube, y - real.anio) - (i >= mCompra ? e.cAhorra * crece(e.gastoSube, y - real.anio) : 0), c = deudas.reduce((t, d) => t + d.paga(i), 0);
        if (i === mCompra) disp -= compra.necesitas;
        disp += s.neto / 12 - g - c - e.invMes - e.planAno / 12;
        inv = inv * crece(e.invRenta, 1 / 12) + e.invMes; plan = plan * crece(e.planRenta, 1 / 12) + e.planAno / 12;
        f.meses++; f.neto += s.neto / 12; f.irpf += s.irpf / 12; f.gastos += g; f.cuotas += c;
        meses.push({ mes: i, queda: r2(disp), cuotas: r2(c) });
        if (!minimo || disp < minimo.valor - 0.005) minimo = { valor: r2(disp), mes: i };
      }
      if (compra && compra.anio === y && s.neto > 0) compra.pct = Math.round(compra.cuota * 12 / s.neto * 100);
      const debe = deudas.reduce((t, d) => t + d.queda(i - 1), 0), bienes = (Number(real.bienes) || 0) + (i > mCompra ? e.cPrecio * crece(e.cSube, y - compra.anio) : 0), neto = disp + inv + plan + (Number(real.meDeben) || 0) - debe;
      filas.push(Object.assign(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, r2(v)])), { disponible: r2(disp), inversiones: r2(inv), plan: r2(plan), bienes: r2(bienes), deudas: r2(debe), patrimonio: r2(neto), conBienes: r2(neto + bienes) }));
    }
    // acaban: último pago de cada préstamo ({ mes, id }; id 'compra' = el de la compra), si cae dentro de lo simulado
    const acaban = deudas.map((d, k) => ({ mes: d.fin, id: real.deudas && real.deudas[k] ? real.deudas[k].id || '' : 'compra' })).filter(x => meses.some(m => m.mes === x.mes));
    return { filas, meses, minimo, compra: compra && Object.assign(compra, { mes: mCompra }), acaban };
  }
  const api = { simular, DEFECTO };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.SimCalc = api;
})(typeof window !== 'undefined' ? window : this);
