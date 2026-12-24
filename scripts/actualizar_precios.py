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


def http_json(url: str, data: dict | None = None, timeout: int = 20) -> dict:
    headers = {"User-Agent": UA, "Accept": "application/json"}
    body = None
    if data is not None:
        headers["Content-Type"] = "application/json"
        body = json.dumps(data).encode("utf-8")
    req = urllib.request.Request(url, data=body, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


# ---------- Staking on-chain (direcciones privadas solo en secreto GitHub INV_STAKING) ----------
EVERSTAKE_ACCT_DEFAULT = "0x7a7f0b3c23C23a31cFcb0c44709be70d4D545c6e"
ETH_RPCS = [
    "https://ethereum-rpc.publicnode.com",
    "https://eth.llamarpc.com",
    "https://1rpc.io/eth",
]
SOL_RPCS = [
    "https://api.mainnet-beta.solana.com",
    "https://solana-rpc.publicnode.com",
]
SOL_STAKE_PROGRAM = "Stake11111111111111111111111111111111111111"


def eth_rpc_call(method: str, params: list) -> str:
    last_err = None
    for rpc in ETH_RPCS:
        try:
            r = http_json(rpc, data={"jsonrpc": "2.0", "id": 1, "method": method, "params": params}, timeout=15)
            if "result" in r and r["result"] is not None:
                return str(r["result"])
        except Exception as e:
            last_err = e
    raise RuntimeError(f"ETH RPC failed: {last_err}")


def fetch_eth_everstake(cfg: dict, today: str) -> dict:
    addr = str(cfg.get("address") or "").strip()
    if not addr or not addr.startswith("0x") or len(addr) != 42:
        raise ValueError("ETH address invalida")
    acct = str(cfg.get("accounting") or EVERSTAKE_ACCT_DEFAULT).strip()
    pad = addr[2:].lower().rjust(64, "0")

    native = int(eth_rpc_call("eth_getBalance", [addr, "latest"]), 16) / 1e18

    def call_u256(sel: str) -> float:
        res = eth_rpc_call("eth_call", [{"to": acct, "data": sel + pad}, "latest"])
        return (int(res, 16) / 1e18) if (res and res != "0x") else 0.0

    # Selectores Keccak-256 verificados en contrato Everstake Accounting
    deposited = call_u256("0x68b48254")       # depositedBalanceOf(address)
    pending_dep = call_u256("0x59b8c763")     # pendingBalanceOf(address)
    restaked_rew = call_u256("0x0c98929a")    # restakedRewardOf(address)
    pending_rew = call_u256("0x376d1884")     # pendingRestakedRewardOf(address)

    rewards_total = round(restaked_rew + pending_rew, 8)
    staked = round(deposited + pending_dep + rewards_total, 8)
    total = round(native + staked, 8)
    return {
        "id": "eth_everstake",
        "symbol": str(cfg.get("symbol") or "ETH").upper(),
        "platform": str(cfg.get("platform") or "Trezor"),
        "source": "everstake-rpc",
        "date": today,
        "native": round(native, 8),
        "deposited": round(deposited + pending_dep, 8),
        "staked": staked,
        "rewardsTotal": rewards_total,
        "total": total,
    }


def fetch_ada_koios(cfg: dict, today: str) -> dict:
    stake_addr = str(cfg.get("stake_address") or "").strip()
    if not stake_addr or not stake_addr.startswith("stake1"):
        raise ValueError("ADA stake_address invalida")
    res = http_json(
        "https://api.koios.rest/api/v1/account_info",
        data={"_stake_addresses": [stake_addr]},
        timeout=20,
    )
    if not isinstance(res, list) or not res:
        raise ValueError("Sin resultado Koios")
    info = res[0]
    total_bal = round(int(info.get("total_balance") or 0) / 1e6, 6)
    utxo = round(int(info.get("utxo") or 0) / 1e6, 6)
    rewards_cum = round(int(info.get("rewards") or 0) / 1e6, 6)
    rewards_avail = round(int(info.get("rewards_available") or 0) / 1e6, 6)
    return {
        "id": "ada_koios",
        "symbol": str(cfg.get("symbol") or "ADA").upper(),
        "platform": str(cfg.get("platform") or "Trezor"),
        "source": "koios",
        "date": today,
        "native": utxo,
        "staked": total_bal,
        "rewardsTotal": rewards_cum,
        "rewardsAvailable": rewards_avail,
        "total": total_bal,
    }


def sol_rpc_call(method: str, params: list) -> dict:
    last_err = None
    for rpc in SOL_RPCS:
        try:
            r = http_json(rpc, data={"jsonrpc": "2.0", "id": 1, "method": method, "params": params}, timeout=20)
            if "result" in r and not r.get("error"):
                return r["result"]
        except Exception as e:
            last_err = e
    raise RuntimeError(f"SOL RPC failed: {last_err}")


def fetch_sol_rpc(cfg: dict, today: str) -> dict:
    addr = str(cfg.get("address") or "").strip()
    if not addr:
        raise ValueError("SOL address invalida")
    bal_res = sol_rpc_call("getBalance", [addr])
    native = round(int((bal_res or {}).get("value") or 0) / 1e9, 8)

    seen_stake = {}
    for off in (12, 44):  # authorized staker (12) y withdrawer (44)
        try:
            accts = sol_rpc_call(
                "getProgramAccounts",
                [SOL_STAKE_PROGRAM, {"encoding": "jsonParsed", "filters": [{"memcmp": {"offset": off, "bytes": addr}}]}],
            )
            if isinstance(accts, list):
                for a in accts:
                    pk = a.get("pubkey")
                    lam = int(((a.get("account") or {}).get("lamports")) or 0)
                    if pk:
                        seen_stake[pk] = lam
        except Exception:
            pass

    explicit = cfg.get("stake_accounts") or []
    if explicit:
        try:
            multi = sol_rpc_call("getMultipleAccounts", [list(explicit), {"encoding": "jsonParsed"}])
            vals = (multi or {}).get("value") or []
            for pk, acc in zip(explicit, vals):
                if acc:
                    seen_stake[pk] = int(acc.get("lamports") or 0)
        except Exception:
            pass

    staked = round(sum(seen_stake.values()) / 1e9, 8)
    total = round(native + staked, 8)
    return {
        "id": "sol_rpc",
        "symbol": str(cfg.get("symbol") or "SOL").upper(),
        "platform": str(cfg.get("platform") or "Trezor"),
        "source": "solana-rpc",
        "date": today,
        "native": native,
        "staked": staked,
        "rewardsTotal": 0.0,
        "stakeAccounts": len(seen_stake),
        "total": total,
    }


def fetch_all_staking(raw_staking: str) -> tuple[dict, int, int]:
    if not raw_staking:
        return {}, 0, 0
    cfg = json.loads(raw_staking)
    today = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")
    handlers = {
        "eth_everstake": fetch_eth_everstake,
        "ada_koios": fetch_ada_koios,
        "sol_rpc": fetch_sol_rpc,
    }
    out = {}
    ok_n = 0
    tot_n = 0
    for key, fn in handlers.items():
        if key not in cfg or not isinstance(cfg[key], dict):
            continue
        tot_n += 1
        try:
            out[key] = fn(cfg[key], today)
            ok_n += 1
        except Exception:
            pass
    return out, ok_n, tot_n


def fetch_divvydiary(isin: str) -> list:
    """Descarga historial de dividendos con exDate y payDate exactos desde DivvyDiary (gratuito por ISIN)."""
    url = f"https://api.divvydiary.com/symbols/{urllib.parse.quote(isin)}"
    data = http_json(url, timeout=15)
    raw_divs = data.get("dividends") or []
    country = str(data.get("country") or isin[:2]).upper()
    out = []
    for ev in raw_divs:
        if not isinstance(ev, dict) or ev.get("forecast"):
            continue
        ex = str(ev.get("exDate") or "")[:10]
        pay = str(ev.get("payDate") or ex)[:10]
        amt = ev.get("amount")
        if not ex or ex < "2025-01-01" or amt is None or float(amt) <= 0:
            continue
        out.append({
            "ex": ex,
            "pay": pay or ex,
            "amt": round(float(amt), 6),
            "cur": str(ev.get("currency") or data.get("currency") or "USD").upper(),
            "country": country,
        })
    out.sort(key=lambda x: x["ex"])
    return out


def fetch_yahoo(symbol: str) -> dict:
    now_ts = int(time.time()) + 86400
    url = (
        f"https://query1.finance.yahoo.com/v8/finance/chart/"
        f"{urllib.parse.quote(symbol)}?period1={START_TS}&period2={now_ts}&interval=1d&events=div"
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
    raw_divs = ((item.get("events") or {}).get("dividends")) or {}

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
    if raw_divs:
        div_list = []
        for k in sorted(raw_divs.keys(), key=lambda x: int(x) if str(x).isdigit() else 0):
            ev = raw_divs.get(k) or {}
            ts_d = ev.get("date")
            amt_d = ev.get("amount")
            if ts_d is None or amt_d is None or float(amt_d) <= 0:
                continue
            d_iso = dt.datetime.fromtimestamp(int(ts_d), tz=dt.timezone.utc).strftime("%Y-%m-%d")
            if d_iso >= "2025-01-01":
                div_list.append({"ex": d_iso, "pay": d_iso, "amt": round(float(amt_d), 6), "cur": out["currency"]})
        if div_list:
            out["dividends"] = div_list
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
                isin = str(item.get("isin") or "").strip().upper()
                if not isin:
                    for al in [key] + list(aliases):
                        s_al = str(al or "").strip().upper()
                        if len(s_al) == 12 and s_al[:2].isalpha() and s_al[2:].isalnum():
                            isin = s_al
                            break
                if isin:
                    try:
                        dd = fetch_divvydiary(isin)
                        if dd:
                            entry["dividends"] = dd
                    except Exception:
                        pass
                time.sleep(0.3)
            assets[key] = entry
            for al in aliases:
                if al and str(al) != key:
                    aliases_map[str(al)] = key
            ok_count += 1
        except Exception:
            fail_count += 1

    staking_map, stk_ok, stk_tot = {}, 0, 0
    raw_staking = os.environ.get("INV_STAKING", "").strip()
    if raw_staking:
        try:
            staking_map, stk_ok, stk_tot = fetch_all_staking(raw_staking)
        except Exception:
            staking_map, stk_ok, stk_tot = {}, 0, 0

    payload = {
        "generado": dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z"),
        "fx": {"latest": {"EURUSD": fx_latest}, "EURUSD": fx_series},
        "aliases": aliases_map,
        "assets": assets,
    }
    if staking_map:
        payload["staking"] = staking_map
    envelope = encrypt_envelope(payload, clave)

    repo_root = pathlib.Path(__file__).resolve().parent.parent
    targets = [repo_root / f / "precios.json" for f in ("Inversiones", "InversionesTest") if (repo_root / f).is_dir()]
    for dst in targets:
        dst.write_text(json.dumps(envelope, separators=(",", ":")), encoding="utf-8")

    stk_msg = f", staking {stk_ok}/{stk_tot} OK" if stk_tot else ""
    print(f"Precios cifrados OK: {ok_count} activos actualizados, {fail_count} omitidos{stk_msg}, {len(targets)} destino(s).")
    return 0 if ok_count > 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
