#!/usr/bin/env python3
"""
Descarga cierres diarios históricos (desde 2020) + volumen diario (cuando existe) + EUR/USD
y guarda Inversiones/precios.json cifrado con AES-256-GCM (PBKDF2 200.000 iter).
Sin imprimir tickers ni datos personales en logs públicos.
"""
import base64
import datetime as dt
import hashlib
import json
import os
import pathlib
import sys
import time
import urllib.parse
import urllib.request

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
ITER = 200_000
START_TS = int(dt.datetime(2020, 1, 1, tzinfo=dt.timezone.utc).timestamp())


def http_json(url: str, timeout: int = 20) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def fetch_yahoo(symbol: str) -> dict:
    now_ts = int(time.time()) + 86400
    url = (
        f"https://query1.finance.yahoo.com/v8/finance/chart/"
        f"{urllib.parse.quote(symbol)}?period1={START_TS}&period2={now_ts}&interval=1d"
    )
    data = http_json(url)
    res = (data.get("chart") or {}).get("result") or []
    if not res:
        raise ValueError("Sin resultado Yahoo")
    item = res[0]
    meta = item.get("meta") or {}
    timestamps = item.get("timestamp") or []
    quote = ((item.get("indicators") or {}).get("quote") or [{}])[0]
    closes = quote.get("close") or []
    vols = quote.get("volume") or [None] * len(timestamps)

    by_day = {}
    vol_day = {}
    for ts, cl, vl in zip(timestamps, closes, vols):
        if cl is None or cl <= 0:
            continue
        day = dt.datetime.fromtimestamp(ts, tz=dt.timezone.utc).strftime("%Y-%m-%d")
        by_day[day] = round(float(cl), 6)
        if vl is not None and vl > 0:
            vol_day[day] = int(vl)

    series = [[d, by_day[d]] for d in sorted(by_day.keys())]
    vol_series = [[d, vol_day[d]] for d in sorted(vol_day.keys())] if vol_day else []

    latest_px = meta.get("regularMarketPrice")
    if latest_px is None and series:
        latest_px = series[-1][1]
    latest_day = series[-1][0] if series else dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")
    if latest_px is not None and latest_px > 0:
        today = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")
        if not series or series[-1][0] < today:
            series.append([today, round(float(latest_px), 6)])
            latest_day = today
        elif series[-1][0] == today:
            series[-1][1] = round(float(latest_px), 6)

    out = {
        "currency": (meta.get("currency") or "EUR").upper(),
        "price": round(float(latest_px), 6) if latest_px else 0.0,
        "date": latest_day,
        "source": "yahoo",
        "series": series,
    }
    if vol_series:
        out["vol"] = vol_series
    return out


def fetch_coingecko(cg_id: str, vs: str = "usd") -> dict:
    url = f"https://api.coingecko.com/api/v3/coins/{urllib.parse.quote(cg_id)}/market_chart?vs_currency={vs}&days=365&interval=daily"
    data = http_json(url)
    by_day = {}
    for ms, px in data.get("prices") or []:
        if px is None or px <= 0:
            continue
        day = dt.datetime.fromtimestamp(ms / 1000.0, tz=dt.timezone.utc).strftime("%Y-%m-%d")
        by_day[day] = round(float(px), 6)
    series = [[d, by_day[d]] for d in sorted(by_day.keys())]
    if not series:
        raise ValueError("Sin serie CoinGecko")
    return {
        "currency": vs.upper(),
        "price": series[-1][1],
        "date": series[-1][0],
        "source": "coingecko",
        "series": series,
    }


def encrypt_envelope(payload: dict, password: str) -> dict:
    raw = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    salt = os.urandom(16)
    iv = os.urandom(12)
    key = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, ITER, dklen=32)
    ct = AESGCM(key).encrypt(iv, raw, None)
    return {
        "v": 1,
        "iter": ITER,
        "salt": base64.b64encode(salt).decode("ascii"),
        "iv": base64.b64encode(iv).decode("ascii"),
        "data": base64.b64encode(ct).decode("ascii"),
    }


def main() -> int:
    raw_tickers = os.environ.get("INV_TICKERS", "").strip()
    clave = os.environ.get("INV_CLAVE_PRECIOS", "").strip()
    if not raw_tickers or not clave:
        print("Faltan variables de entorno INV_TICKERS o INV_CLAVE_PRECIOS.", file=sys.stderr)
        return 1

    tickers = json.loads(raw_tickers)
    fx_series, fx_latest = [], 1.08
    try:
        fx = fetch_yahoo("EURUSD=X")
        fx_series = fx["series"]
        if fx["price"] > 0:
            fx_latest = fx["price"]
    except Exception:
        pass

    assets = {}
    aliases_map = {}
    ok_count = 0
    fail_count = 0
    for item in tickers:
        key = str(item.get("key") or "").strip()
        src = str(item.get("source") or "yahoo").lower()
        sym = str(item.get("symbol") or key).strip()
        aliases = item.get("aliases") or []
        if not key or not sym:
            continue
        try:
            if src == "coingecko":
                entry = fetch_coingecko(sym, item.get("currency", "usd").lower())
                time.sleep(1.5)
            else:
                entry = fetch_yahoo(sym)
                time.sleep(0.3)
            assets[key] = entry
            for al in aliases:
                if al and str(al) != key:
                    aliases_map[str(al)] = key
            ok_count += 1
        except Exception:
            fail_count += 1

    payload = {
        "generado": dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z"),
        "fx": {"latest": {"EURUSD": fx_latest}, "EURUSD": fx_series},
        "aliases": aliases_map,
        "assets": assets,
    }
    envelope = encrypt_envelope(payload, clave)

    repo_root = pathlib.Path(__file__).resolve().parent.parent
    targets = [repo_root / f / "precios.json" for f in ("Inversiones", "InversionesTest") if (repo_root / f).is_dir()]
    for dst in targets:
        dst.write_text(json.dumps(envelope, separators=(",", ":")), encoding="utf-8")

    print(f"Precios cifrados OK: {ok_count} activos actualizados, {fail_count} omitidos, {len(targets)} destino(s).")
    return 0 if ok_count > 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
