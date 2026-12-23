"""收盤數字雙來源核對（給 Edward 的個人早報用）。
每個指數抓兩個不同網域，同一個交易日的收盤對得上才標 verified=true。
輸出 briefs/data/verified_close.json；不動網站用的 latest.json。
由 refresh_brief_market.py 呼叫（收盤數字流程每次都會跑到）。
用法：python3 briefs/tools/verify_close.py          （只印出來）
      python3 briefs/tools/verify_close.py --write  （寫檔）
"""
import json, sys, os, datetime, urllib.request, urllib.parse
from zoneinfo import ZoneInfo

UA = {"User-Agent": "Mozilla/5.0", "Accept": "application/json, text/plain, */*"}
TPE, NY = ZoneInfo("Asia/Taipei"), ZoneInfo("America/New_York")

def get(u):
    return json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=30))

def num(s):
    return float(str(s).replace(",", ""))

def done(d, tz, hour, minute):
    """這一天的盤收完了沒（還在盤中的數字不能當收盤）。"""
    now = datetime.datetime.now(tz)
    return d < now.date() or (d == now.date() and (now.hour, now.minute) >= (hour, minute))

# 每個來源都回傳 {日期: 收盤}
def twse():
    out, today = {}, datetime.datetime.now(TPE)
    for d in (today.replace(day=1) - datetime.timedelta(days=1), today):
        j = get(f"https://www.twse.com.tw/rwd/zh/TAIEX/MI_5MINS_HIST?date={d:%Y%m%d}&response=json")
        for r in j.get("data", []) if j.get("stat") == "OK" else []:
            y, m, dd = map(int, r[0].split("/"))
            out[datetime.date(y + 1911, m, dd)] = num(r[4])
    return out

def tpex():
    return {datetime.datetime.strptime(r["Date"], "%Y%m%d").date(): num(r["Close"])
            for r in get("https://www.tpex.org.tw/openapi/v1/tpex_index")}

def mis_otc():
    a = get("https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=otc_o00.tw&json=1")["msgArray"][0]
    d = datetime.datetime.strptime(a["d"], "%Y%m%d").date()
    out = {}
    if a.get("t", "") >= "13:30" and a.get("z", "-") != "-":
        out[d] = num(a["z"])
    out["prev"] = (d, num(a["y"]))   # y＝d 的前一個交易日收盤
    return out

def yahoo(sym):
    r = get(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range=1mo&interval=1d")["chart"]["result"][0]
    m = r["meta"]
    tz = datetime.timezone(datetime.timedelta(seconds=m.get("gmtoffset", 0)))
    out = {datetime.datetime.fromtimestamp(t, tz).date(): c
           for t, c in zip(r["timestamp"], r["indicators"]["quote"][0]["close"]) if c is not None}
    # 2026-12-23：最新一天的收盤偶爾是空的，用同一份資料的正式成交價補（還沒收盤的，後面 done() 會濾掉）
    if m.get("regularMarketPrice") and m.get("regularMarketTime"):
        out.setdefault(datetime.datetime.fromtimestamp(m["regularMarketTime"], tz).date(), m["regularMarketPrice"])
    return out

_cnbc = None
def cnbc(sym):
    global _cnbc
    if _cnbc is None:
        j = get("https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=.SPX%7C.DJI%7C.IXIC%7C.SOX&requestMethod=itv&noform=1&output=json")
        _cnbc = {q["symbol"]: q for q in j["FormattedQuoteResult"]["FormattedQuote"]}
    q = _cnbc[sym]
    return {datetime.date.fromisoformat(q["last_time"][:10]): num(q["last"])}

def nasdaq(sym):
    t = datetime.date.today()
    j = get(f"https://api.nasdaq.com/api/quote/{sym}/historical?assetclass=index&fromdate={t - datetime.timedelta(days=14)}&todate={t}&limit=14")
    return {datetime.datetime.strptime(r["date"], "%m/%d/%Y").date(): num(r["close"]) for r in j["data"]["tradesTable"]["rows"]}

# 名稱、收盤時間、主要來源、核對來源（依序試）
PLAN = [
    ("台股加權", (TPE, 14, 0), ("證交所", "twse.com.tw", twse), [("Yahoo Finance", "finance.yahoo.com", lambda: yahoo("^TWII"))]),
    ("櫃買指數", (TPE, 14, 0), ("櫃買中心", "tpex.org.tw", tpex), [("證交所即時行情", "mis.twse.com.tw", mis_otc)]),
    ("道瓊", (NY, 16, 30), ("Yahoo Finance", "finance.yahoo.com", lambda: yahoo("^DJI")), [("CNBC", "cnbc.com", lambda: cnbc(".DJI"))]),
    ("S&P 500", (NY, 16, 30), ("Yahoo Finance", "finance.yahoo.com", lambda: yahoo("^GSPC")), [("CNBC", "cnbc.com", lambda: cnbc(".SPX"))]),
    ("那斯達克", (NY, 16, 30), ("Yahoo Finance", "finance.yahoo.com", lambda: yahoo("^IXIC")), [("CNBC", "cnbc.com", lambda: cnbc(".IXIC")), ("Nasdaq", "nasdaq.com", lambda: nasdaq("COMP"))]),
    ("費城半導體", (NY, 16, 30), ("Yahoo Finance", "finance.yahoo.com", lambda: yahoo("^SOX")), [("CNBC", "cnbc.com", lambda: cnbc(".SOX")), ("Nasdaq", "nasdaq.com", lambda: nasdaq("SOX"))]),
]

def check(name, close_at, primary, others):
    item = {"name": name, "verified": False, "sources": [], "errors": []}
    try:
        hist = primary[2]()
        days = sorted(d for d in hist if done(d, *close_at))
        d, prev = days[-1], days[-2]
    except Exception as e:
        item["errors"].append(f"{primary[0]}：{str(e)[:80]}")
        return item
    c, p = round(hist[d], 2), round(hist[prev], 2)
    item.update(date=d.isoformat(), close=c, chg=round(c - p, 2), pct=round((c - p) / p * 100, 2))
    item["sources"].append({"name": primary[0], "site": primary[1], "close": c})
    for label, site, fn in others:
        try:
            h = fn()
            v = h.get(d)
            if v is None and "prev" in h:      # 對方已經換到下一個交易日：用它的「昨收」
                nd, y = h["prev"]
                if nd > d and not any(d < x < nd for x in hist):
                    v = y
            if v is None:
                item["errors"].append(f"{label}：沒有 {d} 的數字")
                continue
            v = round(v, 2)
            if abs(v - c) <= max(0.02, c * 0.0001):
                item["sources"].append({"name": label, "site": site, "close": v})
                item["verified"] = True
                break
            item["errors"].append(f"{label}：數字不同（{v}）")
        except Exception as e:
            item["errors"].append(f"{label}：{str(e)[:80]}")
    return item

if __name__ == "__main__":
    items = [check(*row) for row in PLAN]
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "verified_close.json")
    try:   # 同一個交易日之前核對成功過，就不要被這次的暫時失敗蓋掉
        old = {x["name"]: x for x in json.load(open(path, encoding="utf-8"))["items"]}
    except Exception:
        old = {}
    for i, x in enumerate(items):
        o = old.get(x["name"])
        if not x["verified"] and o and o.get("verified") and o.get("date", "") >= x.get("date", ""):
            items[i] = o
    out = {"updatedAt": datetime.datetime.now(TPE).isoformat(timespec="minutes"), "items": items}
    if "--write" in sys.argv and items != list(old.values()):   # 內容沒變就不重寫，免得機器人空提交
        json.dump(out, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    for x in items:
        print("✅" if x["verified"] else "❌", x["name"], x.get("date"), x.get("close"), x.get("chg"), "｜".join(s["name"] for s in x["sources"]), "；".join(x["errors"]))
