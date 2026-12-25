// Motor de cálculo financiero y fiscal de VidaAdulta · Inversiones (v1)
// Sin dependencias externas; funciona tanto en navegador (window.InvEngine) como en Node.js (pruebas unitarias).
(function (root) {
  'use strict';

  // ---------- Parámetros fijos confirmados [K 07-12] ----------
  const CONST = {
    IRPF_TRAMOS: [
      [6000, 0.19],
      [50000, 0.21],
      [200000, 0.23],
      [300000, 0.27],
      [Infinity, 0.30]
    ],
    ART27_RECARGO_MES: 0.01,     // 1 %/mes hasta 12 meses (sin demora)
    ART27_RECARGO_12M: 0.15,     // 15 % fijo > 12 meses (+ demora desde mes 13)
    ART27_RED_PRONTO: 0.25,      // reducción 25 % pronto pago (15 % -> 11,25 % efectivo)
    ART191_SANCION_GRAVE: 0.75,  // sanción grave por ocultación (75 % conservador en horquilla 50-100 %)
    INTERES_DEMORA: 0.040625,    // interés de demora AEAT (4,0625 % anual)
    ANIOS_PRESCRIPCION: 4,
    CLASES: ['accion', 'fondo', 'etf', 'cripto', 'otros'],
    CLASE_LABELS: {
      accion: 'Acción',
      fondo: 'Fondo',
      etf: 'ETF',
      cripto: 'Cripto',
      otros: 'Otros'
    },
    OP_ORDEN: { compra: 1, dividendo_staking: 2, comision: 2, traspaso: 3, venta: 4 }
  };

  // ---------- Utilidades de fecha y número ----------
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const r8 = n => Math.round((Number(n) || 0) * 1e8) / 1e8;
  const norm = s => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  function parseIso(s) {
    const [y, m, d] = String(s || '').split('-').map(Number);
    return new Date(Date.UTC(y || 2020, (m || 1) - 1, d || 1));
  }

  function toIso(dt) {
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function addDaysIso(isoStr, days) {
    const dt = parseIso(isoStr);
    dt.setUTCDate(dt.getUTCDate() + days);
    return toIso(dt);
  }

  function daysBetween(isoA, isoB) {
    const a = parseIso(isoA).getTime();
    const b = parseIso(isoB).getTime();
    return Math.floor((b - a) / 86400000);
  }

  function fullMonthsBetween(isoA, isoB) {
    if (isoB <= isoA) return 0;
    const [ya, ma, da] = isoA.split('-').map(Number);
    const [yb, mb, db] = isoB.split('-').map(Number);
    let m = (yb - ya) * 12 + (mb - ma);
    if (db < da) m -= 1;
    return Math.max(0, m);
  }

  function parseNum(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    let s = String(v || '').trim().replace(/\s+/g, '');
    if (!s) return 0;
    // Detecta formato español "1.234,56" frente a anglosajón "1,234.56"
    if (s.includes(',') && s.includes('.')) {
      if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
      else s = s.replace(/,/g, '');
    } else if (s.includes(',')) {
      s = s.replace(',', '.');
    }
    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
  }

  // ---------- IRPF Ahorro España (escala progresiva real 2025/2026) ----------
  function irpfAhorro(base) {
    let b = Number(base) || 0;
    if (b <= 0) return 0;
    let prev = 0;
    let tax = 0;
    for (const [lim, rate] of CONST.IRPF_TRAMOS) {
      if (b <= prev) break;
      const chunk = Math.min(b, lim) - prev;
      if (chunk > 0) tax += chunk * rate;
      prev = lim;
    }
    return r2(tax);
  }

  // ---------- Cálculo LGT por ejercicio fiscal (Art. 27 Declarar / Art. 191 Riesgo multa) ----------
  function computeLgtYear(cuota, anio, hoyIso, modo) {
    const c = Math.max(0, Number(cuota) || 0);
    if (c <= 0) {
      return { anio, prescrito: false, enPlazo: false, cuota: 0, recargo: 0, sancion: 0, demora: 0, total: 0, mesesRetraso: 0 };
    }
    const plazoVol = `${anio + 1}-06-30`;
    const prescripcion = `${anio + 1 + CONST.ANIOS_PRESCRIPCION}-06-30`;

    if (hoyIso <= plazoVol) {
      return { anio, prescrito: false, enPlazo: true, cuota: r2(c), recargo: 0, sancion: 0, demora: 0, total: r2(c), mesesRetraso: 0 };
    }
    if (hoyIso > prescripcion) {
      return { anio, prescrito: true, enPlazo: false, cuota: 0, recargo: 0, sancion: 0, demora: 0, total: 0, mesesRetraso: 0 };
    }

    const dias = Math.max(1, daysBetween(plazoVol, hoyIso));
    const meses = Math.max(1, fullMonthsBetween(plazoVol, hoyIso) + (dias > 0 ? 1 : 0) - (fullMonthsBetween(plazoVol, hoyIso) > 0 && hoyIso.slice(8) === plazoVol.slice(8) ? 1 : 0));
    // Meses completos + mes iniciado (Art. 27: 1 % primer mes + 1 % por cada mes completo adicional)
    const mesesArt27 = Math.min(13, fullMonthsBetween(plazoVol, hoyIso) + 1);

    if (modo === 'declarar') {
      if (mesesArt27 <= 12) {
        const recBruto = c * (CONST.ART27_RECARGO_MES * mesesArt27);
        const recargo = r2(recBruto * (1 - CONST.ART27_RED_PRONTO));
        return { anio, prescrito: false, enPlazo: false, cuota: r2(c), recargo, sancion: 0, demora: 0, total: r2(c + recargo), mesesRetraso: mesesArt27 };
      }
      const recargo = r2(c * CONST.ART27_RECARGO_12M * (1 - CONST.ART27_RED_PRONTO));
      const inicioDemora = `${anio + 2}-06-30`;
      const diasDemora = Math.max(0, daysBetween(inicioDemora, hoyIso));
      const demora = r2(c * CONST.INTERES_DEMORA * (diasDemora / 365));
      return { anio, prescrito: false, enPlazo: false, cuota: r2(c), recargo, sancion: 0, demora, total: r2(c + recargo + demora), mesesRetraso: mesesArt27 };
    }

    if (modo === 'multa') {
      const sancion = r2(c * CONST.ART191_SANCION_GRAVE);
      const demora = r2(c * CONST.INTERES_DEMORA * (dias / 365));
      return { anio, prescrito: false, enPlazo: false, cuota: r2(c), recargo: 0, sancion, demora, total: r2(c + sancion + demora), mesesRetraso: meses };
    }

    return { anio, prescrito: false, enPlazo: false, cuota: 0, recargo: 0, sancion: 0, demora: 0, total: 0, mesesRetraso: 0 };
  }

  // ---------- Resolución de precios y FX EUR/USD ----------
  // Formato prices: { generado, fx: { EURUSD: [[iso, val], ...], latest: { EURUSD: 1.08 } },
  //                   assets: { KEY: { currency: 'USD'|'EUR', price: 123, date: '2026-12-07', series: [['2020-01-02', 75.1], ...] } } }
  function findInSeries(series, fechaIso) {
    if (!Array.isArray(series) || !series.length) return null;
    if (!fechaIso) return series[series.length - 1];
    let lo = 0, hi = series.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (series[mid][0] <= fechaIso) { ans = mid; lo = mid + 1; }
      else hi = mid - 1;
    }
    if (ans >= 0) return series[ans];
    return null;
  }

  function getFxToEur(divisa, prices, fechaIso) {
    const div = String(divisa || 'EUR').toUpperCase();
    if (div === 'EUR') return 1;
    if (div === 'USD' || div === 'USDC' || div === 'USDT') {
      const fxSeries = prices && prices.fx && prices.fx.EURUSD;
      if (fechaIso && Array.isArray(fxSeries) && fxSeries.length) {
        const pt = findInSeries(fxSeries, fechaIso);
        if (pt && pt[1] > 0) return 1 / pt[1];
      }
      const latest = prices && prices.fx && prices.fx.latest && prices.fx.latest.EURUSD;
      if (latest > 0) return 1 / latest;
      return 1 / 1.08; // fallback conservador si no hay prices.json aún
    }
    const pair = 'EUR' + div;
    const latestPair = prices && prices.fx && prices.fx.latest && prices.fx.latest[pair];
    if (latestPair > 0) return 1 / latestPair;
    return 1;
  }

  function lookupPriceEntry(activo, prices) {
    if (!prices || !prices.assets || !activo) return null;
    const map = prices.assets;
    const aliases = prices.aliases || {};
    const cands = [
      activo.simbolo,
      String(activo.simbolo || '').toUpperCase(),
      activo.yahooSymbol,
      activo.coingeckoId,
      String(activo.coingeckoId || '').toLowerCase(),
      activo.id
    ].filter(Boolean);
    for (const k of cands) {
      if (map[k]) return map[k];
      if (aliases[k] && map[aliases[k]]) return map[aliases[k]];
    }
    return null;
  }

  // ---------- [K 08-12, F3] INV_PRECIO: precios manuales con fecha (la gráfica interpola entre fechas) ----------
  let PRECIOS_MAN = new Map();   // activoId -> [{fecha, precio}] ordenado
  function setPreciosManuales(lista) {
    const m = new Map();
    (lista || []).forEach(p => {
      if (!p || p.borrado || !p.activoId || !(Number(p.precio) > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(String(p.fecha || ''))) return;
      if (!m.has(p.activoId)) m.set(p.activoId, []);
      m.get(p.activoId).push({ fecha: p.fecha, precio: Number(p.precio) });
    });
    m.forEach(arr => arr.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0)));
    PRECIOS_MAN = m;
  }
  // Precio manual (divisa del activo) en una fecha: antes del primero = primero; entre dos = interpolado; después = último. Sin fecha = último.
  function precioManualEn(activo, fechaIso) {
    const pts = activo && PRECIOS_MAN.get(activo.id);
    if (pts && pts.length) {
      if (!fechaIso || fechaIso >= pts[pts.length - 1].fecha) return { precio: pts[pts.length - 1].precio, fecha: pts[pts.length - 1].fecha };
      if (fechaIso <= pts[0].fecha) return { precio: pts[0].precio, fecha: pts[0].fecha };
      for (let i = 1; i < pts.length; i++) {
        if (fechaIso <= pts[i].fecha) {
          const a = pts[i - 1], b = pts[i], t = daysBetween(a.fecha, fechaIso) / Math.max(1, daysBetween(a.fecha, b.fecha));
          return { precio: a.precio + (b.precio - a.precio) * t, fecha: fechaIso };
        }
      }
    }
    if (activo && Number(activo.precioManual) > 0) return { precio: Number(activo.precioManual), fecha: activo.precioManualFecha || '' };   // datos antiguos aún sin migrar
    return null;
  }

  function getAssetPriceEUR(activo, prices, fechaIso, fallbackEur) {
    if (!activo) return { priceEUR: fallbackEur || 0, date: fechaIso || '', source: 'ninguna' };
    const pmF = precioManualEn(activo, fechaIso);
    if (activo.fuentePrecio === 'manual' && pmF) {
      const fx = getFxToEur(activo.divisa || 'EUR', prices, fechaIso);
      return { priceEUR: pmF.precio * fx, date: pmF.fecha || fechaIso || '', source: 'manual' };
    }
    const entry = lookupPriceEntry(activo, prices);
    if (entry) {
      const div = entry.currency || activo.divisa || 'EUR';
      if (fechaIso && Array.isArray(entry.series) && entry.series.length) {
        const pt = findInSeries(entry.series, fechaIso);
        if (pt && Number(pt[1]) > 0) {
          return { priceEUR: Number(pt[1]) * getFxToEur(div, prices, fechaIso), date: pt[0], source: entry.source || activo.fuentePrecio || 'mercado' };
        }
      }
      if (!fechaIso && Number(entry.price) > 0) {
        return { priceEUR: Number(entry.price) * getFxToEur(div, prices, null), date: entry.date || '', source: entry.source || activo.fuentePrecio || 'mercado' };
      }
    }
    if (pmF) {
      const fx = getFxToEur(activo.divisa || 'EUR', prices, fechaIso);
      return { priceEUR: pmF.precio * fx, date: pmF.fecha || '', source: 'manual' };
    }
    return { priceEUR: Number(fallbackEur) || 0, date: '', source: 'coste' };
  }

  // ---------- Filtros ----------
  function defaultFiltros() {
    return {
      incluirBlanco: true,
      incluirNegro: false,
      escenarioNegro: 'cero', // 'cero' | 'declarar' | 'multa'
      clases: [],             // vacío = todas
      subclases: [],          // vacío = todas
      activoIds: [],          // vacío = todos
      sector: '',
      mercado: '',
      cuentaId: '',
      cuentaIds: [],          // vacío = todas
      incluirEfectivo: true
    };
  }

  function matchFiscalidad(fiscalidad, filtros) {
    const f = fiscalidad === 'negro' ? 'negro' : 'blanco';
    if (f === 'blanco') return filtros.incluirBlanco !== false;
    return !!filtros.incluirNegro;
  }

  function hasPortfolioSubfilters(filtros) {
    if (!filtros) return false;
    return !!(
      (filtros.clases && filtros.clases.length) ||
      (filtros.subclases && filtros.subclases.length) ||
      (filtros.activoIds && filtros.activoIds.length) ||
      filtros.sector ||
      filtros.mercado ||
      (filtros.cuentaIds && filtros.cuentaIds.length) ||
      filtros.cuentaId ||
      filtros.incluirEfectivo === false
    );
  }

  function matchAssetFilter(activo, fiscalidad, filtros) {
    if (!matchFiscalidad(fiscalidad, filtros)) return false;
    if (!activo) return false;
    if (filtros.clases && filtros.clases.length && !filtros.clases.includes(activo.clase || 'otros')) return false;
    if (filtros.subclases && filtros.subclases.length && !filtros.subclases.includes(activo.subclase || '')) return false;
    if (filtros.activoIds && filtros.activoIds.length && !filtros.activoIds.includes(activo.id)) return false;
    if (filtros.sector && norm(activo.sector) !== norm(filtros.sector)) return false;
    if (filtros.mercado && norm(activo.mercado) !== norm(filtros.mercado)) return false;
    return true;
  }

  // ---------- Motor FIFO (operaciones -> lotes abiertos + ganancias realizadas) ----------
  function sortOps(ops) {
    return ops
      .filter(o => o && !o.borrado && o.fecha)
      .slice()
      .sort((a, b) => {
        if (a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1;
        const oa = CONST.OP_ORDEN[a.tipo] || 5;
        const ob = CONST.OP_ORDEN[b.tipo] || 5;
        if (oa !== ob) return oa - ob;
        return String(a.id || '').localeCompare(String(b.id || ''));
      });
  }

  function createFifoState() {
    return {
      lotsByPool: new Map(), // key: `${activoId}|${fiscalidad}` -> [{qty, costEUR, fechaFiscal, cuentaId, opId}]
      lastCostPerUnit: new Map(), // activoId -> EUR/u (fallback si no hay cotización)
      realized: [],          // {anio, fecha, activoId, cuentaId, fiscalidad, proceedsEUR, costEUR, gainEUR, tipo}
      cashByCuenta: new Map() // cuentaId -> EUR
    };
  }

  // [K 12-12] La fiscalidad vive en el dato maestro de cuenta/plataforma (COM_INTERLOCUTOR): cambiar la cuenta actualiza todas sus operaciones.
  // Solo se usa op.fiscalidad como respaldo si la operación no apunta a ninguna cuenta existente.
  function getOpFiscalidad(op, cuentasMap) {
    const c = cuentasMap && cuentasMap.get(op.cuentaId);
    if (c && (c.fiscalidad === 'blanco' || c.fiscalidad === 'negro')) return c.fiscalidad;
    return op && op.fiscalidad === 'negro' ? 'negro' : 'blanco';
  }

  function applyOpToFifo(fifo, op, cuentasMap) {
    // [F3] Comisión de custodia (antes INV_CAJA): solo resta liquidez de la plataforma
    if (op.tipo === 'comision') {
      const impC = Math.max(0, Number(op.precioUnitario) || 0) * (Number(op.tipoCambioEUR) > 0 ? Number(op.tipoCambioEUR) : 1);
      if (op.cuentaId) fifo.cashByCuenta.set(op.cuentaId, (fifo.cashByCuenta.get(op.cuentaId) || 0) - impC);
      return;
    }
    const fisc = getOpFiscalidad(op, cuentasMap);
    const qty = Math.max(0, Number(op.cantidad) || 0);
    const px = Math.max(0, Number(op.precioUnitario) || 0);
    const com = Math.max(0, Number(op.comision) || 0);
    const fx = Number(op.tipoCambioEUR) > 0 ? Number(op.tipoCambioEUR) : 1;
    const poolKey = `${op.activoId}|${fisc}`;
    const anio = Number(String(op.fecha).slice(0, 4)) || 2026;

    if (op.tipo === 'compra') {
      if (qty <= 0) return;
      const costEUR = (qty * px + com) * fx;
      let lots = fifo.lotsByPool.get(poolKey);
      if (!lots) { lots = []; fifo.lotsByPool.set(poolKey, lots); }
      lots.push({ qty, costEUR, fechaFiscal: op.fecha, cuentaId: op.cuentaId || '', opId: op.id });
      fifo.lastCostPerUnit.set(op.activoId, costEUR / qty);
      if (op.mueveCaja && op.cuentaId) {
        fifo.cashByCuenta.set(op.cuentaId, (fifo.cashByCuenta.get(op.cuentaId) || 0) - costEUR);
      }
      return;
    }

    if (op.tipo === 'dividendo_staking') {
      const valEUR = (qty > 0 ? qty * px : px) * fx - com * fx;
      if (qty > 0) {
        let lots = fifo.lotsByPool.get(poolKey);
        if (!lots) { lots = []; fifo.lotsByPool.set(poolKey, lots); }
        lots.push({ qty, costEUR: Math.max(0, valEUR), fechaFiscal: op.fecha, cuentaId: op.cuentaId || '', opId: op.id });
        if (px > 0) fifo.lastCostPerUnit.set(op.activoId, px * fx);
      } else if (op.mueveCaja && op.cuentaId) {
        // [F5] Retención en origen (p. ej. Clicktrade): llega el neto; tributa el bruto y la retención se descuenta en Impuestos
        const retEUR = Math.max(0, Number(op.retencion) || 0) * fx;
        fifo.cashByCuenta.set(op.cuentaId, (fifo.cashByCuenta.get(op.cuentaId) || 0) + valEUR - retEUR);
      }
      if (valEUR > 0) {
        // [K 24-12, #84] En caja entra bruto − retencion total; en Impuestos (RCM) se deduce retencionDeducible (tope 15 % convenio + 19 % ES) si viene informada
        const retImp = op.retencionDeducible != null ? Math.max(0, Number(op.retencionDeducible) || 0) : Math.max(0, Number(op.retencion) || 0);
        fifo.realized.push({ anio, fecha: op.fecha, activoId: op.activoId, cuentaId: op.cuentaId || '', fiscalidad: fisc, proceedsEUR: valEUR, costEUR: 0, gainEUR: valEUR, tipo: 'dividendo_staking',
          retencionEUR: r2(retImp * fx) });
      }
      return;
    }

    if (op.tipo === 'traspaso') {
      // Fiscalmente neutro en fondos traspasables: traslada fechaFiscal y costEUR FIFO al activo destino
      const srcId = op.activoOrigenId;
      const srcQtyNeed = Math.max(0, Number(op.cantidadOrigen) || 0);
      if (!srcId || srcQtyNeed <= 0 || qty <= 0) return;
      const srcKey = `${srcId}|${fisc}`;
      const srcLots = fifo.lotsByPool.get(srcKey) || [];
      let rem = srcQtyNeed;
      const movedLots = [];
      let totalMovedSrcQty = 0;
      while (rem > 1e-10 && srcLots.length) {
        const lot = srcLots[0];
        const take = Math.min(lot.qty, rem);
        const frac = take / lot.qty;
        const takeCost = lot.costEUR * frac;
        movedLots.push({ srcQty: take, costEUR: takeCost, fechaFiscal: lot.fechaFiscal, cuentaId: op.cuentaId || lot.cuentaId, opId: op.id });
        lot.qty = r8(lot.qty - take);
        lot.costEUR -= takeCost;
        if (lot.qty <= 1e-9) srcLots.shift();
        rem = r8(rem - take);
        totalMovedSrcQty += take;
      }
      let dstLots = fifo.lotsByPool.get(poolKey);
      if (!dstLots) { dstLots = []; fifo.lotsByPool.set(poolKey, dstLots); }
      const denom = totalMovedSrcQty > 0 ? totalMovedSrcQty : srcQtyNeed;
      if (movedLots.length) {
        movedLots.forEach(m => {
          const dstQty = qty * (m.srcQty / denom);
          dstLots.push({ qty: dstQty, costEUR: m.costEUR, fechaFiscal: m.fechaFiscal, cuentaId: m.cuentaId, opId: op.id });
        });
      } else {
        // Si no había lotes origen cargados todavía, crea lote al valor del traspaso
        dstLots.push({ qty, costEUR: qty * px * fx, fechaFiscal: op.fecha, cuentaId: op.cuentaId || '', opId: op.id });
      }
      if (px > 0) fifo.lastCostPerUnit.set(op.activoId, px * fx);
      return;
    }

    if (op.tipo === 'venta') {
      if (qty <= 0) return;
      const proceedsEUR = Math.max(0, (qty * px - com) * fx);
      const lots = fifo.lotsByPool.get(poolKey) || [];
      let rem = qty;
      let costConsumed = 0;
      while (rem > 1e-10 && lots.length) {
        const lot = lots[0];
        const take = Math.min(lot.qty, rem);
        const frac = take / lot.qty;
        const takeCost = lot.costEUR * frac;
        costConsumed += takeCost;
        lot.qty = r8(lot.qty - take);
        lot.costEUR -= takeCost;
        if (lot.qty <= 1e-9) lots.shift();
        rem = r8(rem - take);
      }
      const gainEUR = proceedsEUR - costConsumed;
      fifo.realized.push({
        anio, fecha: op.fecha, activoId: op.activoId, cuentaId: op.cuentaId || '',
        fiscalidad: fisc, proceedsEUR, costEUR: costConsumed, gainEUR, tipo: 'venta'
      });
      if (px > 0) fifo.lastCostPerUnit.set(op.activoId, px * fx);
      if (op.mueveCaja && op.cuentaId) {
        fifo.cashByCuenta.set(op.cuentaId, (fifo.cashByCuenta.get(op.cuentaId) || 0) + proceedsEUR);
      }
      // Si la comisión de permuta se pagó en una cripto en cartera (comisionActivoId + comisionCantidad), descontar sus lotes FIFO
      const comActId = op.comisionActivoId;
      const comCant = Math.max(0, Number(op.comisionCantidad) || 0);
      if (comActId && comCant > 0) {
        const comPool = `${comActId}|${fisc}`;
        const comLots = fifo.lotsByPool.get(comPool) || [];
        let remC = comCant;
        while (remC > 1e-10 && comLots.length) {
          const lot = comLots[0];
          const take = Math.min(lot.qty, remC);
          const frac = take / lot.qty;
          lot.qty = r8(lot.qty - take);
          lot.costEUR -= lot.costEUR * frac;
          if (lot.qty <= 1e-9) comLots.shift();
          remC = r8(remC - take);
        }
      }
    }
  }

  function applyCajaToFifo(fifo, c, prices) {
    if (!c || c.borrado) return;
    const cid = c.cuentaId || '__sin_asignar__';
    const fx = Number(c.tipoCambioEUR) > 0 ? Number(c.tipoCambioEUR) : getFxToEur(c.divisa || 'EUR', prices, c.fecha);
    const impEUR = (Number(c.importe) || 0) * fx;
    const sign = (c.tipo === 'aportacion' || c.tipo === 'dividendo') ? 1 : -1;
    fifo.cashByCuenta.set(cid, (fifo.cashByCuenta.get(cid) || 0) + sign * impEUR);
  }

  // ---------- Cálculo de impuestos sobre un estado FIFO en fecha hoyIso ----------
  function computeTaxesFromState(latenteBlanco, latenteNegro, realized, config, filtros, hoyIso) {
    const anioActual = Number(String(hoyIso).slice(0, 4)) || 2026;
    const perdidas = Array.isArray(config && config.perdidasArrastradas) ? config.perdidasArrastradas : [];

    // 1) Blanco: plusvalía latente - pérdidas arrastradas vigentes (<= 4 años) -> tramos IRPF reales
    const incBlanco = filtros.incluirBlanco !== false;
    const perdBlancoDisp = incBlanco ? perdidas
      .filter(p => (p.fiscalidad || 'blanco') === 'blanco' && (anioActual - (Number(p.anio) || 0)) <= CONST.ANIOS_PRESCRIPCION && Number(p.importe) > 0)
      .reduce((s, p) => s + Number(p.importe), 0) : 0;
    const latBUse = incBlanco ? latenteBlanco : 0;
    const baseBlanco = Math.max(0, latBUse - perdBlancoDisp);
    const perdBlancoUsada = latBUse > 0 ? Math.min(latBUse, perdBlancoDisp) : 0;
    const cuotaBlanco = incBlanco ? irpfAhorro(baseBlanco) : 0;

    // 2) Negro: según escenario ('cero' | 'declarar' | 'multa')
    const esc = filtros.incluirNegro ? (filtros.escenarioNegro || 'cero') : 'cero';
    const negroOut = {
      escenario: esc,
      plusvaliaLatente: r2(latenteNegro),
      cuotaLatente: 0,
      realizadasNoPrescritas: 0,
      cuotaRealizada: 0,
      recargoArt27: 0,
      sancionArt191: 0,
      demora: 0,
      totalNegro: 0,
      detalleAnios: [],
      sinHistorialVentas: false
    };

    if (filtros.incluirNegro && (esc === 'declarar' || esc === 'multa')) {
      // Agrupar ganancias realizadas en negro por año fiscal
      const byYear = new Map();
      realized.forEach(ev => {
        if (ev.fiscalidad !== 'negro') return;
        byYear.set(ev.anio, (byYear.get(ev.anio) || 0) + ev.gainEUR);
      });
      // Recorrer años en orden cronológico aplicando compensación de pérdidas negativas entre años (4 años, nunca hacia atrás)
      const anios = [...byYear.keys()].sort((a, b) => a - b);
      const negCarry = []; // [{anio, rem}]
      perdidas
        .filter(p => p.fiscalidad === 'negro' && (anioActual - (Number(p.anio) || 0)) <= CONST.ANIOS_PRESCRIPCION && Number(p.importe) > 0)
        .sort((a, b) => (Number(a.anio) || 0) - (Number(b.anio) || 0))
        .forEach(p => negCarry.push({ anio: Number(p.anio) || (anioActual - 1), rem: Number(p.importe) }));

      let hayVentasNoPrescritas = false;
      anios.forEach(y => {
        let g = byYear.get(y);
        if (g < 0) {
          negCarry.push({ anio: y, rem: -g });
          return;
        }
        // Compensar pérdidas previas no caducadas (0 <= y - loss.anio <= 4 años)
        for (const loss of negCarry) {
          if (g <= 0) break;
          if (y >= loss.anio && (y - loss.anio) <= CONST.ANIOS_PRESCRIPCION && loss.rem > 0) {
            const use = Math.min(g, loss.rem);
            g -= use;
            loss.rem -= use;
          }
        }
        const cuotaY = irpfAhorro(g);
        const det = computeLgtYear(cuotaY, y, hoyIso, esc);
        if (!det.prescrito && g > 0) {
          hayVentasNoPrescritas = true;
          negroOut.realizadasNoPrescritas = r2(negroOut.realizadasNoPrescritas + g);
          negroOut.cuotaRealizada = r2(negroOut.cuotaRealizada + det.cuota);
          negroOut.recargoArt27 = r2(negroOut.recargoArt27 + det.recargo);
          negroOut.sancionArt191 = r2(negroOut.sancionArt191 + det.sancion);
          negroOut.demora = r2(negroOut.demora + det.demora);
          negroOut.detalleAnios.push({ ...det, ganancia: r2(g) });
        }
      });

      // Compensación de pérdidas sobrantes contra plusvalía latente actual en negro
      const sobrantePerd = negCarry
        .filter(l => anioActual - l.anio <= CONST.ANIOS_PRESCRIPCION)
        .reduce((s, l) => s + l.rem, 0);
      const baseLatenteNegro = Math.max(0, latenteNegro - sobrantePerd);
      negroOut.cuotaLatente = irpfAhorro(baseLatenteNegro);
      negroOut.sinHistorialVentas = !hayVentasNoPrescritas;
      negroOut.totalNegro = r2(
        negroOut.cuotaLatente +
        negroOut.cuotaRealizada +
        negroOut.recargoArt27 +
        negroOut.sancionArt191 +
        negroOut.demora
      );
    }

    const blancoOut = {
      plusvaliaLatente: r2(latBUse),
      perdidasCompensadas: r2(perdBlancoUsada),
      baseImponible: r2(baseBlanco),
      cuotaIRPF: cuotaBlanco
    };

    return {
      blanco: blancoOut,
      negro: negroOut,
      totalImpuestos: r2(blancoOut.cuotaIRPF + negroOut.totalNegro)
    };
  }

  // ---------- [K 08-12, F5; 12-12 límite 25 % Art. 49 LIRPF] Resumen de un ejercicio (solo blanco = lo declarable) ----------
  // Separa compartimentos de la base del ahorro:
  //   · GPP (ganancias/pérdidas patrimoniales = ventas)
  //   · RCM (rendimientos capital mobiliario = dividendos + intereses opcionales)
  // 1) Cruce dentro del ejercicio con tope del 25 % del saldo positivo del otro compartimento.
  // 2) Compensación de pérdidas IMP_PERDIDA de los 4 años anteriores: primero en su bolsa (sin tope) y el resto en la otra bolsa hasta completar el 25 % de ese compartimento.
  // Es una ESTIMACIÓN: lo declarado (IMP_EJERCICIO) manda.
  function resumenEjercicio(realized, perdidas, anio, interesesExtra) {
    const ev = (realized || []).filter(e => e && e.fiscalidad !== 'negro' && Number(e.anio) === Number(anio));
    const ventas = r2(ev.filter(e => e.tipo === 'venta').reduce((s, e) => s + (Number(e.gainEUR) || 0), 0));
    const dividendosInv = r2(ev.filter(e => e.tipo === 'dividendo_staking').reduce((s, e) => s + (Number(e.gainEUR) || 0), 0));
    const intereses = r2(Number(interesesExtra && interesesExtra.importe) || 0);
    const dividendos = r2(dividendosInv + intereses);
    const retenciones = r2(ev.reduce((s, e) => s + (Number(e.retencionEUR) || 0), 0) + (Number(interesesExtra && interesesExtra.retenciones) || 0));
    const bruto = r2(ventas + dividendos);

    // Paso 1: cruce dentro del ejercicio (límite 25 %)
    let gpp = ventas, rcm = dividendos, cruceActual = 0, limite25Aplicado = false;
    let cruceSobreRcm = 0, cruceSobreGpp = 0;
    if (gpp < 0 && rcm > 0) {
      const tope = r2(rcm * 0.25);
      const c = r2(Math.min(-gpp, tope));
      if (-gpp > tope + 0.005) limite25Aplicado = true;
      rcm = r2(rcm - c); gpp = r2(gpp + c); cruceActual = c; cruceSobreRcm = c;
    } else if (rcm < 0 && gpp > 0) {
      const tope = r2(gpp * 0.25);
      const c = r2(Math.min(-rcm, tope));
      if (-rcm > tope + 0.005) limite25Aplicado = true;
      gpp = r2(gpp - c); rcm = r2(rcm + c); cruceActual = c; cruceSobreGpp = c;
    }

    // Paso 2: pérdidas arrastradas de los 4 años anteriores por bolsa
    const vigentes = (perdidas || []).filter(p => p && !p.borrado && Number(p.ejercicio) < Number(anio) && Number(anio) - Number(p.ejercicio) <= CONST.ANIOS_PRESCRIPCION);
    const dispPat = r2(vigentes.filter(p => p.tipo !== 'capital_mobiliario').reduce((s, p) => s + (Number(p.importe) || 0), 0));
    const dispRcm = r2(vigentes.filter(p => p.tipo === 'capital_mobiliario').reduce((s, p) => s + (Number(p.importe) || 0), 0));
    const disp = r2(dispPat + dispRcm);

    // 2a) Mismo compartimento (sin tope)
    let remPat = dispPat, remRcm = dispRcm;
    const compPatPropio = gpp > 0 ? r2(Math.min(gpp, remPat)) : 0;
    gpp = r2(gpp - compPatPropio); remPat = r2(remPat - compPatPropio);
    const compRcmPropio = rcm > 0 ? r2(Math.min(rcm, remRcm)) : 0;
    rcm = r2(rcm - compRcmPropio); remRcm = r2(remRcm - compRcmPropio);

    // 2b) Cruce con el otro compartimento (hasta completar el 25 % del saldo positivo del año)
    let compPatCruce = 0, compRcmCruce = 0;
    if (remPat > 0 && rcm > 0) {
      const topeRcm = r2(Math.max(0, r2(Math.max(0, dividendos) * 0.25) - cruceSobreRcm));
      const maxC = r2(Math.min(rcm, topeRcm));
      compPatCruce = r2(Math.min(remPat, maxC));
      if (remPat > topeRcm + 0.005 && rcm > topeRcm + 0.005) limite25Aplicado = true;
      rcm = r2(rcm - compPatCruce); remPat = r2(remPat - compPatCruce);
    }
    if (remRcm > 0 && gpp > 0) {
      const topeGpp = r2(Math.max(0, r2(Math.max(0, ventas) * 0.25) - cruceSobreGpp));
      const maxC = r2(Math.min(gpp, topeGpp));
      compRcmCruce = r2(Math.min(remRcm, maxC));
      if (remRcm > topeGpp + 0.005 && gpp > topeGpp + 0.005) limite25Aplicado = true;
      gpp = r2(gpp - compRcmCruce); remRcm = r2(remRcm - compRcmCruce);
    }

    const compensadasPropio = r2(compPatPropio + compRcmPropio);
    const compensadasCruce = r2(compPatCruce + compRcmCruce);
    const compensadas = r2(compensadasPropio + compensadasCruce);
    const base = r2(Math.max(0, gpp) + Math.max(0, rcm));
    const cuota = irpfAhorro(base);
    const perdidaNuevaPat = gpp < 0 ? r2(-gpp) : 0;
    const perdidaNuevaRcm = rcm < 0 ? r2(-rcm) : 0;
    const perdidaNueva = r2(perdidaNuevaPat + perdidaNuevaRcm);
    return {
      anio: Number(anio), ventas, dividendos, dividendosInv, intereses, bruto,
      cruceEjercicio: cruceActual,
      perdidasDisponibles: disp, perdidasPatDisp: dispPat, perdidasRcmDisp: dispRcm,
      compensadas, compensadasPropio, compensadasCruce, limite25Aplicado,
      base, cuota, retenciones, resultado: r2(cuota - retenciones),
      perdidaNueva, perdidaNuevaPat, perdidaNuevaRcm
    };
  }

  // ---------- Foto actual de la cartera (KPIs, posiciones, efectivo, desgloses) ----------
  function computePortfolio(state, prices, rawFiltros, hoyIso) {
    const filtros = Object.assign(defaultFiltros(), rawFiltros || {});
    const hoy = hoyIso || toIso(new Date());
    const cuentas = (state.cuentas || []).filter(c => c && !c.borrado);
    const activos = (state.activos || []).filter(a => a && !a.borrado);
    const cuentasMap = new Map(cuentas.map(c => [c.id, c]));
    const activosMap = new Map(activos.map(a => [a.id, a]));

    const fifo = createFifoState();
    sortOps(state.ops || []).forEach(op => applyOpToFifo(fifo, op, cuentasMap));
    (state.caja || []).forEach(c => applyCajaToFifo(fifo, c, prices));

    const ctaSet = (filtros.cuentaIds && filtros.cuentaIds.length)
      ? new Set(filtros.cuentaIds)
      : (filtros.cuentaId ? new Set([filtros.cuentaId]) : null);

    // Posiciones abiertas
    const posiciones = [];
    let latenteBlanco = 0;
    let latenteNegro = 0;
    let brutoPosBlanco = 0;
    let brutoPosNegro = 0;
    let costePosBlanco = 0;
    let costePosNegro = 0;
    let costePosiciones = 0;

    for (const [poolKey, lots] of fifo.lotsByPool.entries()) {
      const [activoId, fisc] = poolKey.split('|');
      const activo = activosMap.get(activoId);
      if (!activo) continue;
      if (!matchAssetFilter(activo, fisc, filtros)) continue;

      const filteredLots = ctaSet ? lots.filter(l => ctaSet.has(l.cuentaId)) : lots;
      const qty = r8(filteredLots.reduce((s, l) => s + l.qty, 0));
      if (qty <= 1e-8) continue;

      const costeEUR = filteredLots.reduce((s, l) => s + l.costEUR, 0);
      const pxInfo = getAssetPriceEUR(activo, prices, null, fifo.lastCostPerUnit.get(activoId) || (costeEUR / qty));
      const valorEUR = qty * pxInfo.priceEUR;
      const plusvaliaEUR = valorEUR - costeEUR;
      const pct = costeEUR > 0 ? (plusvaliaEUR / costeEUR) * 100 : 0;

      // Desglose por cuenta
      const porCuenta = new Map();
      filteredLots.forEach(l => {
        const k = l.cuentaId || '__sin_asignar__';
        const cur = porCuenta.get(k) || { cuentaId: k, qty: 0, costeEUR: 0 };
        cur.qty = r8(cur.qty + l.qty);
        cur.costeEUR += l.costEUR;
        porCuenta.set(k, cur);
      });

      if (fisc === 'negro') {
        brutoPosNegro += valorEUR;
        latenteNegro += plusvaliaEUR;
        costePosNegro += costeEUR;
      } else {
        brutoPosBlanco += valorEUR;
        latenteBlanco += plusvaliaEUR;
        costePosBlanco += costeEUR;
      }
      costePosiciones += costeEUR;

      posiciones.push({
        activoId,
        activo,
        fiscalidad: fisc,
        qty,
        costeEUR: r2(costeEUR),
        costeMedioEUR: qty > 0 ? costeEUR / qty : 0,
        precioEUR: pxInfo.priceEUR,
        fechaPrecio: pxInfo.date,
        fuenteUsada: pxInfo.source,
        valorEUR: r2(valorEUR),
        plusvaliaEUR: r2(plusvaliaEUR),
        pct: r2(pct),
        cuentas: [...porCuenta.values()]
      });
    }
    posiciones.sort((a, b) => b.valorEUR - a.valorEUR);

    // Efectivo por cuenta (INV_CAJA + mueveCaja)
    let efectivoBlancoEUR = 0;
    let efectivoNegroEUR = 0;
    const cajasPorCuenta = [];
    const semaforosPorCuenta = new Map();
    (state.caja || []).forEach(c => {
      if (!c || c.borrado) return;
      if (c.estadoOrigen && c.estadoOrigen !== 'ok') {
        const k = c.cuentaId || '__sin_asignar__';
        semaforosPorCuenta.set(k, (semaforosPorCuenta.get(k) || 0) + 1);
      }
    });

    const seenCuentas = new Set();
    cuentas.forEach(c => {
      seenCuentas.add(c.id);
      if (ctaSet && !ctaSet.has(c.id)) return;
      const saldo = r2(fifo.cashByCuenta.get(c.id) || 0);
      const fisc = c.fiscalidad === 'negro' ? 'negro' : 'blanco';
      if (!matchFiscalidad(fisc, filtros)) return;
      if (fisc === 'negro') efectivoNegroEUR += saldo;
      else efectivoBlancoEUR += saldo;
      cajasPorCuenta.push({
        cuentaId: c.id,
        nombre: c.nombre,
        fiscalidad: fisc,
        divisa: c.divisa || 'EUR',
        saldoEUR: saldo,
        alertas: semaforosPorCuenta.get(c.id) || 0
      });
    });
    // Efectivo sin asignar (si un movimiento de Ahorros no emparejó con ninguna cuenta aún)
    if (!ctaSet && matchFiscalidad('blanco', filtros) && fifo.cashByCuenta.has('__sin_asignar__')) {
      const saldo = r2(fifo.cashByCuenta.get('__sin_asignar__') || 0);
      if (Math.abs(saldo) > 0.005 || (semaforosPorCuenta.get('__sin_asignar__') || 0) > 0) {
        efectivoBlancoEUR += saldo;
        cajasPorCuenta.push({
          cuentaId: '__sin_asignar__',
          nombre: 'Sin asignar (puente Ahorros)',
          fiscalidad: 'blanco',
          divisa: 'EUR',
          saldoEUR: saldo,
          alertas: semaforosPorCuenta.get('__sin_asignar__') || 0
        });
      }
    }

    const efectivoTotalEUR = r2(efectivoBlancoEUR + efectivoNegroEUR);
    const efB = filtros.incluirEfectivo ? efectivoBlancoEUR : 0;
    const efN = filtros.incluirEfectivo ? efectivoNegroEUR : 0;
    const brutoBlanco = r2(brutoPosBlanco + efB);
    const brutoNegro = r2(brutoPosNegro + efN);
    const brutoTotal = r2(brutoBlanco + brutoNegro);

    const realizedFilt = fifo.realized.filter(ev => {
      if (ctaSet && !ctaSet.has(ev.cuentaId)) return false;
      const a = activosMap.get(ev.activoId);
      return a ? matchAssetFilter(a, ev.fiscalidad, filtros) : matchFiscalidad(ev.fiscalidad, filtros);
    });
    const impuestos = computeTaxesFromState(latenteBlanco, latenteNegro, realizedFilt, state.config, filtros, hoy);
    const netoBlanco = r2(brutoBlanco - impuestos.blanco.cuotaIRPF);
    const netoNegro = r2(brutoNegro - impuestos.negro.totalNegro);
    const netoTotal = r2(brutoTotal - impuestos.totalImpuestos);
    const costeBlanco = r2(costePosBlanco + efB);
    const costeNegro = r2(costePosNegro + efN);
    const costeTotal = r2(costePosiciones + (filtros.incluirEfectivo ? efectivoTotalEUR : 0));

    // [K 25-12, #89] Dinero aportado neto en Negro (aportaciones − retiradas en caja).
    // El coste FIFO se mantiene intacto para impuestos y posiciones; solo cambia «Inversión inicial» en Negro
    // (sin subfiltros) y la suma de bloques en Blanco + Negro. Blanco no cambia.
    let aportadoNegro = 0;
    let hayAportadoNegro = false;
    (state.caja || []).forEach(c => {
      if (!c || c.borrado) return;
      if (c.tipo !== 'aportacion' && c.tipo !== 'retirada') return;
      const cta = cuentasMap.get(c.cuentaId);
      if (!cta || cta.fiscalidad !== 'negro') return;
      const fx = Number(c.tipoCambioEUR) > 0 ? Number(c.tipoCambioEUR) : getFxToEur(c.divisa || 'EUR', prices, c.fecha);
      const impEUR = (Number(c.importe) || 0) * fx;
      aportadoNegro += (c.tipo === 'aportacion' ? impEUR : -impEUR);
      hayAportadoNegro = true;
    });
    aportadoNegro = r2(aportadoNegro);

    const subFil = hasPortfolioSubfilters(filtros);
    const incBlanco = filtros.incluirBlanco !== false;
    const incNegro = !!filtros.incluirNegro;
    let inversionInicial = costeTotal;
    let inversionInicialModo = 'fifo';
    if (incNegro) {
      if (!subFil && hayAportadoNegro) {
        if (incBlanco) {
          inversionInicial = r2(costeBlanco + aportadoNegro);
          inversionInicialModo = 'mixto';
        } else {
          inversionInicial = aportadoNegro;
          inversionInicialModo = 'aportado';
        }
      } else if (subFil) {
        inversionInicial = costeTotal;
        inversionInicialModo = 'fifo_filtro';
      }
    }
    const usaAport = inversionInicialModo === 'aportado' || inversionInicialModo === 'mixto';
    const rentabilidadEUR = r2(brutoTotal - (usaAport ? inversionInicial : costeTotal));
    const rentabilidadPct = usaAport
      ? (inversionInicial > 0 ? r2((rentabilidadEUR / inversionInicial) * 100) : 0)
      : (costePosiciones > 0 ? r2(((brutoPosBlanco + brutoPosNegro - costePosiciones) / costePosiciones) * 100) : 0);

    // Reparto de impuesto / ahorro fiscal por posición mediante tipo medio efectivo (t_eff) por bloque
    function allocateBlockTaxes(blockPos, blockTaxTotal) {
      const T = r2(blockTaxTotal);
      const G = blockPos.reduce((s, p) => s + p.plusvaliaEUR, 0);
      if (!(G > 0.005) || !(T > 0.005)) {
        blockPos.forEach(p => {
          p.impuestoEUR = 0;
          p.valorNetoEUR = r2(p.valorEUR);
          p.plusvaliaNetoEUR = r2(p.valorNetoEUR - p.costeEUR);
          p.pctNeto = p.costeEUR > 0 ? r2((p.plusvaliaNetoEUR / p.costeEUR) * 100) : 0;
        });
        return 0;
      }
      const tEff = T / G;
      let sumAlloc = 0;
      let maxAbsIdx = 0;
      blockPos.forEach((p, idx) => {
        p.impuestoEUR = r2(p.plusvaliaEUR * tEff);
        sumAlloc = r2(sumAlloc + p.impuestoEUR);
        if (Math.abs(p.plusvaliaEUR) > Math.abs(blockPos[maxAbsIdx].plusvaliaEUR)) maxAbsIdx = idx;
      });
      const diff = r2(T - sumAlloc);
      if (Math.abs(diff) >= 0.005 && blockPos.length) {
        blockPos[maxAbsIdx].impuestoEUR = r2(blockPos[maxAbsIdx].impuestoEUR + diff);
      }
      blockPos.forEach(p => {
        p.valorNetoEUR = r2(p.valorEUR - p.impuestoEUR);
        p.plusvaliaNetoEUR = r2(p.valorNetoEUR - p.costeEUR);
        p.pctNeto = p.costeEUR > 0 ? r2((p.plusvaliaNetoEUR / p.costeEUR) * 100) : 0;
      });
      return tEff;
    }

    const posBlanco = posiciones.filter(p => p.fiscalidad !== 'negro');
    const posNegro = posiciones.filter(p => p.fiscalidad === 'negro');
    impuestos.blanco.tEff = allocateBlockTaxes(posBlanco, impuestos.blanco.cuotaIRPF);
    impuestos.negro.tEff = allocateBlockTaxes(posNegro, impuestos.negro.totalNegro);

    // Desgloses para gráficas y resumen (Bruto y Neto, con key estable para filtrado interactivo)
    const aggKeyed = (keyFn, lblFn, useNeto = false) => {
      const m = new Map();
      const denom = useNeto ? netoTotal : brutoTotal;
      posiciones.forEach(p => {
        const k = keyFn(p) || 'otros';
        const lbl = lblFn(p) || k;
        const val = useNeto ? p.valorNetoEUR : p.valorEUR;
        const prev = m.get(k);
        m.set(k, { key: k, label: prev ? prev.label : lbl, valorEUR: r2((prev ? prev.valorEUR : 0) + val) });
      });
      return [...m.values()].map(o => ({
        key: o.key, label: o.label, valorEUR: o.valorEUR, pct: denom > 0 ? r2((o.valorEUR / denom) * 100) : 0
      })).sort((a, b) => b.valorEUR - a.valorEUR);
    };
    const agg = (fn, useNeto = false) => aggKeyed(fn, fn, useNeto);
    const desgloseClase = aggKeyed(p => p.activo.clase || 'otros', p => CONST.CLASE_LABELS[p.activo.clase] || 'Otros', false);
    const desgloseClaseNeto = aggKeyed(p => p.activo.clase || 'otros', p => CONST.CLASE_LABELS[p.activo.clase] || 'Otros', true);
    if (filtros.incluirEfectivo && efectivoTotalEUR > 0.01) {
      desgloseClase.push({ key: 'efectivo', label: 'Efectivo', valorEUR: efectivoTotalEUR, pct: brutoTotal > 0 ? r2((efectivoTotalEUR / brutoTotal) * 100) : 0 });
      desgloseClase.sort((a, b) => b.valorEUR - a.valorEUR);
      desgloseClaseNeto.push({ key: 'efectivo', label: 'Efectivo', valorEUR: efectivoTotalEUR, pct: netoTotal > 0 ? r2((efectivoTotalEUR / netoTotal) * 100) : 0 });
      desgloseClaseNeto.sort((a, b) => b.valorEUR - a.valorEUR);
    }

    const activoLabel = p => (p.activo.clase === 'fondo' ? (p.activo.nombre || p.activo.simbolo) : (p.activo.simbolo || p.activo.nombre));
    const desgloseActivo = aggKeyed(p => p.activoId, activoLabel, false);
    const desgloseActivoNeto = aggKeyed(p => p.activoId, activoLabel, true);

    // Subtotal % de cada posición respecto al total filtrado de la cartera (Bruto y Neto)
    posiciones.forEach(p => {
      p.pctCartera = brutoTotal > 0 ? r2((p.valorEUR / brutoTotal) * 100) : 0;
      p.pctCarteraNeto = netoTotal > 0 ? r2((p.valorNetoEUR / netoTotal) * 100) : 0;
    });

    // Desglose por Cuenta / Bróker (posiciones + efectivo si activo; Bruto y Neto, con key = cuentaId)
    const buildDesgloseCuenta = (useNeto) => {
      const ctaMapAgg = new Map();
      const denom = useNeto ? netoTotal : brutoTotal;
      posiciones.forEach(p => {
        const totalQtyPos = p.qty || 1;
        const baseVal = useNeto ? p.valorNetoEUR : p.valorEUR;
        (p.cuentas || []).forEach(bc => {
          const cid = bc.cuentaId || '__sin_asignar__';
          const ctaObj = cuentasMap.get(cid);
          const lbl = ctaObj ? ctaObj.nombre : 'Sin asignar';
          const valParte = baseVal * (bc.qty / totalQtyPos);
          const prev = ctaMapAgg.get(cid);
          ctaMapAgg.set(cid, { key: cid, label: lbl, valorEUR: r2((prev ? prev.valorEUR : 0) + valParte) });
        });
      });
      if (filtros.incluirEfectivo) {
        cajasPorCuenta.forEach(c => {
          if (Math.abs(c.saldoEUR) > 0.005) {
            const prev = ctaMapAgg.get(c.cuentaId);
            ctaMapAgg.set(c.cuentaId, { key: c.cuentaId, label: c.nombre, valorEUR: r2((prev ? prev.valorEUR : 0) + c.saldoEUR) });
          }
        });
      }
      return [...ctaMapAgg.values()]
        .filter(o => Math.abs(o.valorEUR) > 0.005)
        .map(o => ({ key: o.key, label: o.label, valorEUR: o.valorEUR, pct: denom > 0 ? r2((o.valorEUR / denom) * 100) : 0 }))
        .sort((a, b) => b.valorEUR - a.valorEUR);
    };
    const desgloseCuenta = buildDesgloseCuenta(false);
    const desgloseCuentaNeto = buildDesgloseCuenta(true);

    return {
      hoy,
      filtros,
      posiciones,
      cajasPorCuenta,
      efectivoBlancoEUR: r2(efectivoBlancoEUR),
      efectivoNegroEUR: r2(efectivoNegroEUR),
      efectivoTotalEUR,
      brutoBlanco,
      brutoNegro,
      brutoTotal,
      netoBlanco,
      netoNegro,
      netoTotal,
      costeTotal,
      costeBlanco,
      costeNegro,
      costePosBlanco: r2(costePosBlanco),
      costePosNegro: r2(costePosNegro),
      costePosiciones: r2(costePosiciones),
      aportadoNegro,
      hayAportadoNegro,
      inversionInicial,
      inversionInicialModo,
      rentabilidadEUR,
      rentabilidadPct,
      impuestos,
      realized: fifo.realized,
      desgloseClase,
      desgloseClaseNeto,
      desgloseActivo,
      desgloseActivoNeto,
      desgloseSubclase: agg(p => p.activo.subclase || p.activo.simbolo, false),
      desgloseSubclaseNeto: agg(p => p.activo.subclase || p.activo.simbolo, true),
      desgloseCuenta,
      desgloseCuentaNeto,
      desgloseSector: agg(p => p.activo.sector || 'Sin sector', false),
      desgloseMercado: agg(p => p.activo.mercado || 'Sin mercado', false),
      totalAlertasPuente: (state.caja || []).filter(c => c && !c.borrado && c.estadoOrigen && c.estadoOrigen !== 'ok').length
    };
  }

  // ---------- Serie histórica diaria (reconstrucción real desde INV_OP + INV_CAJA + precios diarios) ----------
  function computeHistorySeries(state, prices, rawFiltros, hoyIso) {
    const filtros = Object.assign(defaultFiltros(), rawFiltros || {});
    const hoy = hoyIso || toIso(new Date());
    const cuentas = (state.cuentas || []).filter(c => c && !c.borrado);
    const activos = (state.activos || []).filter(a => a && !a.borrado);
    const cuentasMap = new Map(cuentas.map(c => [c.id, c]));
    const activosMap = new Map(activos.map(a => [a.id, a]));

    const ops = sortOps(state.ops || []);
    const cajas = (state.caja || []).filter(c => c && !c.borrado && c.fecha).slice().sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));

    let minDate = null;
    if (ops.length) minDate = ops[0].fecha;
    if (cajas.length && (!minDate || cajas[0].fecha < minDate)) minDate = cajas[0].fecha;
    if (!minDate || minDate > hoy) {
      return { dates: [], bruto: [], neto: [], aportado: [], inversionInicialModo: 'fifo' };
    }

    const ctaSetH = (filtros.cuentaIds && filtros.cuentaIds.length)
      ? new Set(filtros.cuentaIds)
      : (filtros.cuentaId ? new Set([filtros.cuentaId]) : null);
    const subFilH = hasPortfolioSubfilters(filtros);
    const hayAportNegroH = cajas.some(c => {
      if (c.tipo !== 'aportacion' && c.tipo !== 'retirada') return false;
      const cta = cuentasMap.get(c.cuentaId);
      return !!(cta && cta.fiscalidad === 'negro');
    });
    const incBlancoH = filtros.incluirBlanco !== false;
    const incNegroH = !!filtros.incluirNegro;
    const invModoH = !incNegroH ? 'fifo'
      : (!subFilH && hayAportNegroH ? (incBlancoH ? 'mixto' : 'aportado') : (subFilH ? 'fifo_filtro' : 'fifo'));
    const fifo = createFifoState();
    let oi = 0, ci = 0;
    let aportadoNegroD = 0;
    const dates = [], bruto = [], neto = [], aportado = [];

    // Punteros optimizados O(1) para series de precios diarios
    const pricePtrs = new Map(); // activoId -> { entry, idx }
    const fxSeries = (prices && prices.fx && prices.fx.EURUSD) || [];
    let fxIdx = 0;

    function fxOnDate(div, d) {
      const dv = String(div || 'EUR').toUpperCase();
      if (dv === 'EUR') return 1;
      if (dv === 'USD' || dv === 'USDC' || dv === 'USDT') {
        while (fxIdx + 1 < fxSeries.length && fxSeries[fxIdx + 1][0] <= d) fxIdx++;
        if (fxSeries.length && fxSeries[fxIdx][0] <= d && fxSeries[fxIdx][1] > 0) return 1 / fxSeries[fxIdx][1];
        const latest = prices && prices.fx && prices.fx.latest && prices.fx.latest.EURUSD;
        return latest > 0 ? 1 / latest : 1 / 1.08;
      }
      return getFxToEur(dv, prices, d);
    }

    function priceOnDate(activo, d, fallbackEur) {
      if (activo.fuentePrecio === 'manual') {
        const pm = precioManualEn(activo, d);
        if (pm) return pm.precio * fxOnDate(activo.divisa || 'EUR', d);
      }
      let p = pricePtrs.get(activo.id);
      if (!p) {
        p = { entry: lookupPriceEntry(activo, prices), idx: 0 };
        pricePtrs.set(activo.id, p);
      }
      if (p.entry && Array.isArray(p.entry.series) && p.entry.series.length) {
        const s = p.entry.series;
        while (p.idx + 1 < s.length && s[p.idx + 1][0] <= d) p.idx++;
        if (s[p.idx][0] <= d && Number(s[p.idx][1]) > 0) {
          return Number(s[p.idx][1]) * fxOnDate(p.entry.currency || activo.divisa || 'EUR', d);
        }
      }
      const pm2 = precioManualEn(activo, d);
      if (pm2) return pm2.precio * fxOnDate(activo.divisa || 'EUR', d);
      return fallbackEur || 0;
    }

    let firstNonZero = -1;
    const totalDays = Math.min(4000, Math.max(0, daysBetween(minDate, hoy)));
    for (let step = 0; step <= totalDays; step++) {
      const d = addDaysIso(minDate, step);
      while (oi < ops.length && ops[oi].fecha <= d) applyOpToFifo(fifo, ops[oi++], cuentasMap);
      while (ci < cajas.length && cajas[ci].fecha <= d) {
        const cj = cajas[ci++];
        applyCajaToFifo(fifo, cj, prices);
        if (cj.tipo === 'aportacion' || cj.tipo === 'retirada') {
          const cta = cuentasMap.get(cj.cuentaId);
          if (cta && cta.fiscalidad === 'negro') {
            const fx = Number(cj.tipoCambioEUR) > 0 ? Number(cj.tipoCambioEUR) : getFxToEur(cj.divisa || 'EUR', prices, cj.fecha);
            const impEUR = (Number(cj.importe) || 0) * fx;
            aportadoNegroD += (cj.tipo === 'aportacion' ? impEUR : -impEUR);
          }
        }
      }

      let posB = 0, posN = 0, latB = 0, latN = 0, costPosB = 0, costPosN = 0;
      for (const [poolKey, lots] of fifo.lotsByPool.entries()) {
        if (!lots.length) continue;
        const [activoId, fisc] = poolKey.split('|');
        const activo = activosMap.get(activoId);
        if (!activo || !matchAssetFilter(activo, fisc, filtros)) continue;
        let qty = 0, cost = 0;
        for (let i = 0; i < lots.length; i++) {
          if (ctaSetH && !ctaSetH.has(lots[i].cuentaId)) continue;
          qty += lots[i].qty;
          cost += lots[i].costEUR;
        }
        if (qty <= 1e-8) continue;
        const px = priceOnDate(activo, d, fifo.lastCostPerUnit.get(activoId) || (cost / qty));
        const val = qty * px;
        if (fisc === 'negro') { posN += val; latN += (val - cost); costPosN += cost; }
        else { posB += val; latB += (val - cost); costPosB += cost; }
      }

      let efB = 0, efN = 0;
      if (filtros.incluirEfectivo) {
        for (const [cid, saldo] of fifo.cashByCuenta.entries()) {
          if (ctaSetH && !ctaSetH.has(cid)) continue;
          const c = cuentasMap.get(cid);
          const fisc = (c && c.fiscalidad === 'negro') ? 'negro' : 'blanco';
          if (!matchFiscalidad(fisc, filtros)) continue;
          if (fisc === 'negro') efN += saldo;
          else efB += saldo;
        }
      }
      const ef = efB + efN;

      const bVal = r2(posB + posN + ef);
      const aVal = (invModoH === 'aportado')
        ? r2(aportadoNegroD)
        : (invModoH === 'mixto')
          ? r2(costPosB + efB + aportadoNegroD)
          : r2(costPosB + costPosN + ef);
      if (firstNonZero < 0) {
        if (Math.abs(bVal) > 0.005 || Math.abs(aVal) > 0.005) firstNonZero = step;
        else continue;
      }
      const realizedDay = fifo.realized.filter(ev => {
        if (ctaSetH && !ctaSetH.has(ev.cuentaId)) return false;
        const a = activosMap.get(ev.activoId);
        return a ? matchAssetFilter(a, ev.fiscalidad, filtros) : matchFiscalidad(ev.fiscalidad, filtros);
      });
      const taxes = computeTaxesFromState(latB, latN, realizedDay, state.config, filtros, d);
      const nVal = r2(bVal - taxes.totalImpuestos);

      dates.push(d);
      bruto.push(bVal);
      neto.push(nVal);
      aportado.push(aVal);
    }

    return { dates, bruto, neto, aportado, inversionInicialModo: invModoH };
  }

  // ---------- [K 08-12, F2] Caja única: liquidez de plataforma desde AHO_MOV ----------
  // AHO_MOV inversion/rescate con interlocutorId (o nombre) de una plataforma → apunte de caja virtual (no se guarda).
  // Se toman TODOS (también el histórico anterior al inicio de Ahorros).
  function cajaDesdeAhorros(ahorrosMovs, cuentas) {
    const vivas = (cuentas || []).filter(c => c && !c.borrado);
    const ids = new Set(vivas.map(c => c.id));
    const porNombre = new Map();
    vivas.forEach(c => { porNombre.set(norm(c.nombre), c.id); (c.alias || []).forEach(a => porNombre.set(norm(a), c.id)); });
    const out = [];
    (ahorrosMovs || []).forEach(m => {
      if (!m || m.borrado || !m.id || !m.fecha) return;
      if (m.tipo !== 'inversion' && m.tipo !== 'rescate') return;
      const cid = (m.interlocutorId && ids.has(m.interlocutorId)) ? m.interlocutorId : (porNombre.get(norm(m.entidad || '')) || '');
      out.push({ id: 'ah-' + m.id, ahorrosId: m.id, deAhorros: true, cuentaId: cid, fecha: m.fecha, tipo: m.tipo === 'inversion' ? 'aportacion' : 'retirada',
        importe: r2(Number(m.importe) || 0), divisa: 'EUR', tipoCambioEUR: 1, concepto: m.concepto || '', ts: Number(m.ts) || 0 });
    });
    return out;
  }
  // Vista de caja = AHO_MOV (dinero) + INV_CAJA propio de Inversiones (dividendo/comisión y aportaciones a mano aún no pasadas a Ahorros).
  // El antiguo puente (ahorrosMovId) se ignora: ese dinero ya viene de AHO_MOV.
  function cajaVista(state, ahorrosMovs) {
    const deAh = cajaDesdeAhorros(ahorrosMovs, state.cuentas);
    const enAh = new Set((ahorrosMovs || []).filter(m => m && !m.borrado).map(m => m.id));
    const propios = (state.caja || []).filter(c => c && !c.borrado && !c.ahorrosMovId && !enAh.has('inv-' + c.id));
    return deAh.concat(propios);
  }
  // «⚠ Revisar cuenta»: saldo de cada plataforma día a día; primer día en que queda < 0 (no bloquea).
  function revisarCuentas(state, caja, prices) {
    const cuentasMap = new Map((state.cuentas || []).filter(c => c && !c.borrado).map(c => [c.id, c]));
    const ev = [];
    sortOps(state.ops || []).forEach(op => ev.push({ fecha: op.fecha, op }));
    (caja || []).forEach(c => { if (c && !c.borrado && c.fecha) ev.push({ fecha: c.fecha, c }); });
    ev.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
    const fifo = createFifoState();
    const out = {};
    for (let i = 0; i < ev.length;) {
      const d = ev[i].fecha;
      while (i < ev.length && ev[i].fecha === d) { const e = ev[i++]; if (e.op) applyOpToFifo(fifo, e.op, cuentasMap); else applyCajaToFifo(fifo, e.c, prices); }
      fifo.cashByCuenta.forEach((v, cid) => { if (!out[cid] && v < -0.005) out[cid] = { fecha: d, saldoEUR: r2(v) }; });
    }
    return out;
  }
  // [F9] Dinero disponible hoy por plataforma (sin filtros): lo lee Ahorros para avisar antes de guardar un rescate
  function cajaFinal(state, caja, prices) {
    const cuentasMap = new Map((state.cuentas || []).filter(c => c && !c.borrado).map(c => [c.id, c]));
    const ev = [];
    sortOps(state.ops || []).forEach(op => ev.push({ fecha: op.fecha, op }));
    (caja || []).forEach(c => { if (c && !c.borrado && c.fecha) ev.push({ fecha: c.fecha, c }); });
    ev.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
    const fifo = createFifoState();
    ev.forEach(e => { if (e.op) applyOpToFifo(fifo, e.op, cuentasMap); else applyCajaToFifo(fifo, e.c, prices); });
    const out = {}; fifo.cashByCuenta.forEach((v, cid) => { out[cid] = r2(v); }); return out;
  }

  // ---------- Puente Ahorros.MOV -> INV_CAJA (obsoleto desde F2; se mantiene para leer datos antiguos) ----------
  function reconcileAhorrosBridge(state, ahorrosMovs) {
    const fechaCorte = (state.config && state.config.fechaInicioPuente) || '2026-12-07';
    const cuentas = (state.cuentas || []).filter(c => c && !c.borrado);
    const cuentasByName = new Map(cuentas.map(c => [norm(c.nombre), c.id]));

    const relevantMovs = new Map();
    (ahorrosMovs || []).forEach(m => {
      if (!m || m.borrado || !m.id || !m.fecha) return;
      if (m.tipo !== 'inversion' && m.tipo !== 'rescate') return;
      if (m.fecha < fechaCorte) return;
      relevantMovs.set(m.id, m);
    });

    const caja = (state.caja || []).slice();
    const byAhorrosId = new Map();
    caja.forEach((c, idx) => {
      if (c && !c.borrado && c.ahorrosMovId) byAhorrosId.set(c.ahorrosMovId, idx);
    });

    let added = 0, edited = 0, deleted = 0;
    const ts = Date.now();

    // 1) Altas nuevas o cambios desde Ahorros
    relevantMovs.forEach((m, mid) => {
      const tipoCaja = m.tipo === 'inversion' ? 'aportacion' : 'retirada';
      const cuentaMatch = cuentasByName.get(norm(m.entidad)) || '';
      const snap = { fecha: m.fecha, tipo: m.tipo, importe: r2(m.importe), entidad: m.entidad || '', concepto: m.concepto || '' };

      if (!byAhorrosId.has(mid)) {
        caja.push({
          id: 'cj-ah-' + mid,
          cuentaId: cuentaMatch,
          fecha: m.fecha,
          tipo: tipoCaja,
          importe: r2(m.importe),
          divisa: 'EUR',
          tipoCambioEUR: 1,
          concepto: m.concepto || (m.entidad ? `${tipoCaja === 'aportacion' ? 'Aportación' : 'Retirada'} · ${m.entidad}` : 'Desde Ahorros'),
          ahorrosMovId: mid,
          estadoOrigen: 'ok',
          ahorrosSnap: snap,
          ts
        });
        added++;
      } else {
        const idx = byAhorrosId.get(mid);
        const cur = caja[idx];
        const prev = cur.ahorrosSnap || { fecha: cur.fecha, tipo: cur.tipo === 'aportacion' ? 'inversion' : 'rescate', importe: r2(cur.importe), entidad: '' };
        const diff = prev.fecha !== snap.fecha || prev.tipo !== snap.tipo || Math.abs(prev.importe - snap.importe) > 0.005 || norm(prev.entidad) !== norm(snap.entidad);
        if (diff && cur.estadoOrigen !== 'origen_editado') {
          caja[idx] = Object.assign({}, cur, { estadoOrigen: 'origen_editado', ahorrosNuevo: snap, ts });
          edited++;
        } else if (diff && cur.estadoOrigen === 'origen_editado') {
          caja[idx] = Object.assign({}, cur, { ahorrosNuevo: snap, ts });
        }
      }
    });

    // 2) Borrados o reclasificados en Ahorros (ya no están en relevantMovs)
    byAhorrosId.forEach((idx, mid) => {
      const cur = caja[idx];
      if (!relevantMovs.has(mid) && cur.fecha >= fechaCorte && cur.estadoOrigen !== 'origen_borrado') {
        caja[idx] = Object.assign({}, cur, { estadoOrigen: 'origen_borrado', ts });
        deleted++;
      }
    });

    const linkedIds = caja.filter(c => c && !c.borrado && c.ahorrosMovId).map(c => c.ahorrosMovId);
    return { changed: (added + edited + deleted) > 0, added, edited, deleted, caja, linkedIds };
  }

  // ---------- Importación CSV genérica (RFC-4180, ; o ,) ----------
  function splitCsvLine(line, sep) {
    const out = [];
    let cur = '', inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQ) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') inQ = false;
        else cur += ch;
      } else {
        if (ch === '"') inQ = true;
        else if (ch === sep) { out.push(cur.trim()); cur = ''; }
        else cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function parseGenericOpsCsv(text) {
    const lines = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter(l => l.trim());
    if (lines.length < 2) return { rows: [], errors: ['El CSV necesita cabecera y al menos una fila'] };
    const sep = (lines[0].split(';').length > lines[0].split(',').length) ? ';' : ',';
    const headers = splitCsvLine(lines[0], sep).map(h => norm(h));
    const idx = name => headers.indexOf(norm(name));

    const rows = [], errors = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = splitCsvLine(lines[i], sep);
      const get = (...names) => {
        for (const n of names) { const j = idx(n); if (j >= 0 && cols[j] !== undefined) return cols[j]; }
        return '';
      };
      const fecha = get('fecha', 'date').slice(0, 10);
      const cuenta = get('cuenta', 'broker', 'entidad');
      const simbolo = get('simbolo', 'ticker', 'isin', 'activo');
      const tipoRaw = norm(get('tipo', 'type'));
      const tipo = ['compra', 'buy'].includes(tipoRaw) ? 'compra'
        : ['venta', 'sell'].includes(tipoRaw) ? 'venta'
        : ['traspaso', 'transfer'].includes(tipoRaw) ? 'traspaso'
        : ['dividendo_staking', 'dividendo', 'staking'].includes(tipoRaw) ? 'dividendo_staking' : '';
      const cantidad = parseNum(get('cantidad', 'qty', 'participaciones'));
      const precioUnitario = parseNum(get('preciounitario', 'precio', 'price'));
      const comision = parseNum(get('comision', 'fee'));
      const divisa = (get('divisa', 'currency') || 'EUR').toUpperCase();
      const tipoCambioEUR = parseNum(get('tipocambioeur', 'fx', 'cambio')) || 1;
      const fiscalidadRaw = norm(get('fiscalidad', 'bloque'));
      const fiscalidad = fiscalidadRaw === 'negro' ? 'negro' : fiscalidadRaw === 'blanco' ? 'blanco' : '';
      const claseRaw = norm(get('clase', 'tipoactivo'));
      const clase = CONST.CLASES.includes(claseRaw) ? claseRaw : 'accion';
      const subclase = get('subclase', 'indice');
      const sector = get('sector');
      const mercado = get('mercado');
      const id = get('id') || `csv-${fecha}-${simbolo}-${tipo}-${i}`;

      if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !simbolo || !tipo || !(cantidad > 0 || tipo === 'dividendo_staking')) {
        errors.push(`Fila ${i + 1}: faltan campos válidos (fecha/simbolo/tipo/cantidad)`);
        continue;
      }
      rows.push({
        id, fecha, cuenta, simbolo, nombre: get('nombre') || simbolo, clase, subclase, sector, mercado,
        tipo, cantidad, precioUnitario, comision, divisa, tipoCambioEUR, fiscalidad,
        activoOrigen: get('activoorigen', 'simboloorigen'),
        cantidadOrigen: parseNum(get('cantidadorigen')),
        nota: get('nota', 'concepto')
      });
    }
    return { rows, errors };
  }

  const CSV_TEMPLATE = [
    'fecha;cuenta;simbolo;nombre;clase;subclase;sector;mercado;tipo;cantidad;precioUnitario;comision;divisa;tipoCambioEUR;fiscalidad;nota',
    '2020-01-31;Clicktrade;AAPL;Apple;accion;AAPL;Tecnología;EE.UU.;compra;24;77.15;5;USD;0.901;blanco;Compra inicial ejemplo',
    '2024-03-15;Renta 4;IE0032620787;Vanguard S&P 500;fondo;S&P 500;Indexado;EE.UU.;compra;100;65.20;0;EUR;1;blanco;Aportación fondo'
  ].join('\n');

  // ---------- Cifrado/descifrado precios.json (compatible AES-GCM + PBKDF2 200.000) ----------
  const unb64 = s => Uint8Array.from(atob(s), ch => ch.charCodeAt(0));
  async function decryptPricesEnvelope(file, pass) {
    if (!file || !file.data) throw new Error('Sobre de precios inválido');
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt: unb64(file.salt), iterations: file.iter || 200000 },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(file.iv) }, key, unb64(file.data));
    return JSON.parse(new TextDecoder().decode(plain));
  }

  // ---------- Indicadores técnicos (SMA, Bollinger, BMSB semanal ITC + volumen para 1 único activo) ----------
  function computeSma(dates, values, period) {
    const out = [];
    const p = Math.floor(Number(period) || 0);
    if (!Array.isArray(dates) || !Array.isArray(values) || p < 2 || values.length < p) return out;
    let sum = 0;
    for (let i = 0; i < values.length; i++) {
      sum += Number(values[i]) || 0;
      if (i >= p) sum -= Number(values[i - p]) || 0;
      if (i >= p - 1) out.push({ time: dates[i], value: r2(sum / p) });
    }
    return out;
  }

  function computeBollinger(dates, values, period = 20, mult = 2) {
    const upper = [], mid = [], lower = [], band = [];
    const p = Math.floor(Number(period) || 0);
    const m = Number(mult) || 0;
    if (!Array.isArray(dates) || !Array.isArray(values) || p < 2 || !(m > 0) || values.length < p) {
      return { upper, mid, lower, band };
    }
    for (let i = p - 1; i < values.length; i++) {
      let sum = 0;
      for (let j = i - p + 1; j <= i; j++) sum += Number(values[j]) || 0;
      const mean = sum / p;
      let varSum = 0;
      for (let j = i - p + 1; j <= i; j++) {
        const d = (Number(values[j]) || 0) - mean;
        varSum += d * d;
      }
      const sd = Math.sqrt(varSum / p);
      const u = r2(mean + m * sd);
      const md = r2(mean);
      const lo = r2(mean - m * sd);
      const t = dates[i];
      upper.push({ time: t, value: u });
      mid.push({ time: t, value: md });
      lower.push({ time: t, value: lo });
      band.push({ time: t, idx: i, upper: u, mid: md, lower: lo });
    }
    return { upper, mid, lower, band };
  }

  function isoWeekKey(isoStr) {
    const dt = parseIso(isoStr);
    const dayNum = dt.getUTCDay() || 7; // 1 (Mon) .. 7 (Sun)
    dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((dt - yearStart) / 86400000) + 1) / 7);
    return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
  }

  // Bull Market Support Band (Into The Cryptoverse): 20W SMA + 21W EMA sobre cierres semanales proyectados a serie diaria
  function computeBmsb(dates, values) {
    const sma20w = [], ema21w = [], band = [];
    if (!Array.isArray(dates) || !Array.isArray(values) || dates.length < 140) {
      return { sma20w, ema21w, band, totalWeeks: 0 };
    }
    const weeks = []; // [{ key, close }]
    const dayToWeek = new Array(dates.length);
    for (let i = 0; i < dates.length; i++) {
      const wk = isoWeekKey(dates[i]);
      const v = Number(values[i]) || 0;
      if (!weeks.length || weeks[weeks.length - 1].key !== wk) {
        weeks.push({ key: wk, close: v });
      } else {
        weeks[weeks.length - 1].close = v;
      }
      dayToWeek[i] = weeks.length - 1;
    }
    const nW = weeks.length;
    if (nW < 21) return { sma20w, ema21w, band, totalWeeks: nW };

    const wSma = new Array(nW).fill(null);
    const wEma = new Array(nW).fill(null);
    let sum20 = 0;
    for (let w = 0; w < nW; w++) {
      sum20 += weeks[w].close;
      if (w >= 20) sum20 -= weeks[w - 20].close;
      if (w >= 19) wSma[w] = r2(sum20 / 20);
    }
    let sum21 = 0;
    for (let w = 0; w < 21; w++) sum21 += weeks[w].close;
    let ema = sum21 / 21;
    wEma[20] = r2(ema);
    const k = 2 / (21 + 1);
    for (let w = 21; w < nW; w++) {
      ema = weeks[w].close * k + ema * (1 - k);
      wEma[w] = r2(ema);
    }

    for (let i = 0; i < dates.length; i++) {
      const wIdx = dayToWeek[i];
      if (wSma[wIdx] !== null && wEma[wIdx] !== null) {
        const t = dates[i];
        sma20w.push({ time: t, value: wSma[wIdx] });
        ema21w.push({ time: t, value: wEma[wIdx] });
        band.push({ time: t, idx: i, sma: wSma[wIdx], ema: wEma[wIdx] });
      }
    }
    return { sma20w, ema21w, band, totalWeeks: nW };
  }

  function getSingleAssetVolume(pf, prices) {
    if (!pf || !Array.isArray(pf.posiciones) || pf.posiciones.length !== 1) return [];
    const entry = lookupPriceEntry(pf.posiciones[0].activo, prices);
    if (!entry || !Array.isArray(entry.vol) || !entry.vol.length) return [];
    return entry.vol.map(([d, v]) => ({ time: d, value: Number(v) || 0 })).filter(x => x.value > 0);
  }

  const api = {
    CONST,
    r2, r8, norm, parseIso, toIso, addDaysIso, daysBetween, parseNum,
    irpfAhorro,
    computeLgtYear,
    getFxToEur,
    getAssetPriceEUR,
    defaultFiltros,
    matchFiscalidad,
    matchAssetFilter,
    getOpFiscalidad,
    computePortfolio,
    computeHistorySeries,
    computeSma,
    computeBollinger,
    computeBmsb,
    getSingleAssetVolume,
    lookupPriceEntry,
    reconcileAhorrosBridge,
    cajaDesdeAhorros,
    resumenEjercicio,
    setPreciosManuales,
    precioManualEn,
    cajaVista,
    revisarCuentas, cajaFinal,
    parseGenericOpsCsv,
    CSV_TEMPLATE,
    decryptPricesEnvelope
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.InvEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
