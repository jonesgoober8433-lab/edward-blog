"""早報數字核對關卡（2026-12-24）。沒過的新聞從 picks 拿掉，不會上線；原因寫在該則的 cons，後台看得到。

  python3 briefs/tools/check_brief.py --date 2026-12-24            只檢查、印結果（有擋下就 exit 1）
  python3 briefs/tools/check_brief.py --date 2026-12-24 --write    寫回：沒過的拿掉勾選
  加 --offline 不開來源網頁，只做下面 1、2、4
  python3 briefs/tools/check_brief.py --md 早報.md --date 2026-12-24   檢查 Edward 個人早報的新聞區（只檢查、不改檔）

四道檢查：
  1. 指數：文字裡「某指數＋某天」的漲跌幅、點數、收盤，要和歷史收盤一致（briefs/market 的每日收盤）
  2. 方向：大數字和標籤的漲跌方向不能互相矛盾
  3. 出處：每個數字要在至少一個來源網頁裡找得到；來源都讀得到、大數字卻找不到就擋；其他找不到的標「待核對」
  4. 用語：不能有買賣建議
來源網頁打不開不算錯，會如實標「來源讀不到」。它擋不住的：兩檔個股的數字互換、來源本身寫錯、
「1 碼」「10 次」這種到處都有的小數字。（2026-12-24 用 15 天早報故意改錯實測內文：百分比抓到 46/50、100 以上 43/43、小於 100 只有 6/28）
"""
import argparse, concurrent.futures as cf, datetime, glob, hashlib, html, json, os, re, sys, unicodedata, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
UA = {"User-Agent": "Mozilla/5.0", "Accept-Language": "zh-TW,zh;q=0.9,en;q=0.8"}
INDEX = {"台股加權": ("twii", r"台股加權(?:指數)?|加權指數|台股(?!基金|ETF|現貨|個股)"), "S&P 500": ("spx", r"S&P ?500|標普 ?500|標準普爾 ?500"),
         "那斯達克": ("", r"那斯達克(?!100| 100)|那指(?!100)"), "道瓊": ("dji", r"道瓊"), "費城半導體": ("sox", r"費城半導體|費半")}
DOWN, UP = r"跌|挫|貶|減少|年減|下滑|虧損|收黑|翻黑", r"漲|升|揚|增|反彈|收紅|翻紅"
ADVICE = r"(?:建議|可以|不妨|應該|值得|適合)(?:逢低|逢高|分批|現在|趁機)?(?:買進|買入|賣出|加碼|減碼|布局|進場|出場|承接)|停損點|停利點|目標價"
MARK, WARN = "⛔ 數字核對沒過：", "⚠️ 數字待核對："
NUM = r"\d[\d,]*(?:\.\d+)?"


def norm(s):
    s = unicodedata.normalize("NFKC", html.unescape(s or ""))
    return s.replace("−", "-").replace("–", "-").replace("—", "-")


def load(p):
    with open(os.path.join(ROOT, p), encoding="utf8") as f:
        return json.load(f)


# ---------- 1. 指數歷史 ----------
def history():
    """{指數: {日期: (收盤, 漲跌點, 漲跌幅)}}"""
    out = {}
    us, tw = load("briefs/market/us.json"), load("briefs/market/twii.json")
    for name, (key, _) in INDEX.items():
        rows = tw["daily"] if key == "twii" else us.get(key, {}).get("daily", [])   # us.json 的 ndx 是那斯達克 100，不能當那斯達克
        rows = sorted((r[0], float(r[1])) for r in rows if r[1] is not None)
        out[name] = {d: (c, c - p, (c / p - 1) * 100) for (_, p), (d, c) in zip(rows, rows[1:])}
    for p in sorted(glob.glob(os.path.join(ROOT, "briefs", "data", "20??-??-??.json")))[-40:]:   # 那斯達克：用每天早報存下的收盤表
        with open(p, encoding="utf8") as f:
            for x in json.load(f).get("market", []):
                if x.get("name") == "那斯達克" and x.get("pct") is not None and "" < x.get("roc", "").replace(".", "-") < os.path.basename(p)[:10]:   # 日期等於早報當天＝美股還在盤中，不是收盤
                    out["那斯達克"][x["roc"].replace(".", "-")] = (x["close"], x["chg"], x["pct"])
    try:                                       # 核對檔是雙來源，比較可信，有就蓋過去
        for x in load("briefs/data/verified_close.json")["items"]:
            if x.get("verified") and x["name"] in out:
                out[x["name"]][x["date"]] = (x["close"], x["chg"], x["pct"])
    except (OSError, KeyError, ValueError):
        pass
    return out


def day_of(text, year):
    """文字裡唯一的一個日期（12/22、12月22日）；沒有或超過一個就回 None。"""
    got = {(int(a), int(b)) for a, b in re.findall(r"(?<![\d/])(1[0-2]|0?[1-9])(?:/|月)(3[01]|[12]\d|0?[1-9])(?![\d/%])", norm(text))}
    if len(got) != 1:
        return None
    m, d = got.pop()
    try:
        return datetime.date(year, m, d)
    except ValueError:
        return None


def sign(text):
    d, u = re.search(DOWN, text), re.search(UP, text)
    return 0 if bool(d) == bool(u) else (-1 if d else 1)


def check_index(text, brief_day, hist):
    """一小段文字只談一個指數、一個日期時，核對裡面的漲跌幅、點數與方向。回傳錯誤清單。"""
    bad, names = [], [n for n, (_, p) in INDEX.items() if re.search(p, text)]
    day = day_of(text, brief_day.year)
    if len(names) != 1 or day is None:
        return bad
    if day > brief_day:
        day = day.replace(year=day.year - 1)
    row = hist.get(names[0], {}).get(day.isoformat())
    if not row or re.search(r"單週|本週|上週|全週|累計|以來|低點|高點|從|自|盤中|期貨|開盤|最高|最低|ADR|台積電|輝達|家數|排名", text):
        return bad
    close, chg, pct = row
    said = f"{names[0]} {day:%m/%d}"
    for sg, n in re.findall(rf"([+-]?)({NUM})%", text):
        v = float(n.replace(",", ""))
        if abs(v - abs(pct)) > 0.05:
            bad.append(f"{said} 寫 {sg}{n}%，歷史收盤是 {pct:+.2f}%")
        elif sg and (sg == "-") != (pct < 0):
            bad.append(f"{said} 正負號寫反，應為 {pct:+.2f}%")
    for n in re.findall(rf"({NUM})\s*點", text):
        v = float(n.replace(",", ""))
        near = min(abs(v - abs(chg)), abs(v - close))
        if near > 1.01 and ("." in n or v % 100):      # 「逾千點」「3萬8」這類概數不管
            bad.append(f"{said} 寫 {n} 點，歷史是收 {close:,.2f}、漲跌 {chg:+,.2f}")
    s = sign(text)
    if s and abs(pct) >= 0.05 and (s < 0) != (pct < 0):
        bad.append(f"{said} 漲跌方向寫反，應為 {pct:+.2f}%")
    return bad


# ---------- 2. 方向 ----------
def check_direction(c):
    n = c.get("number") or {}
    v, label = norm(str(n.get("value", ""))), norm(n.get("label", ""))
    m = re.match(r"\s*([+-])\s*\d", v)
    want = sign(label)
    if m and want and (m[1] == "-") != (want < 0):
        return [f"大數字「{v}」和標籤「{label}」方向相反"]
    return []


# ---------- 3. 出處 ----------
UNIT = {"兆": 1e12, "億": 1e8, "萬": 1e4, "千": 1e3, "trillion": 1e12, "billion": 1e9, "million": 1e6, "bn": 1e9, "tn": 1e12, "thousand": 1e3}
ROUGH = r"(?:約|近|逾|超過|破|上看|不到|至少|突破|失守|站上|重返|收復|關卡)\s*(?:NT\$|US\$|\$)?\s*$"
DATES = (r"\d{4}[./年-]\d{1,2}(?:[./月-]\d{1,2}日?)?|\d{1,2}/\d{1,2}(?!\d)|\d{1,2}月(?:\d{1,2}日?)?(?:[至、-]\d{1,2}日)?|"
         r"\d{1,2}(?:[至、-]\d{1,2})?日|\d{2,4}年度?|\d{1,2}:\d{2}|第\d+|\d+年")
NAMES = r"S&P ?500|標普 ?500|標準普爾 ?500|那斯達克 ?100|那指 ?100|(?<!\d)00\d{2,3}[A-Z]?(?!\d)|(?<=[A-Za-z])[ -]?\d[\d.]*|\d+-[A-Z](?![A-Za-z])"


def value(a, u, b, w):
    v = float(a.replace(",", "")) * UNIT.get(u, 1)
    return v + float(b.replace(",", "")) * UNIT.get(w, 1) if u and b else v


def numbers(text):
    """[(原樣, 數值, 是否概數, 是不是百分比)]；日期、年份、時間、名稱裡的數字不算。"""
    t = re.sub(NAMES, " ", re.sub(DATES, " ", norm(text)))
    out = []
    for m in re.finditer(rf"({NUM})\s*(兆|億|萬|千(?!分))?(?:(\d[\d,]*)\s*(億|萬|千)?)?", t):
        v = value(*m.groups())
        after = t[m.end():]
        if v < 10 and "." not in m[1] and not m[2] and not re.match(r"\s*(?:%|碼|元|點)", after):
            continue                            # 「3大指數」「4檔」這種小整數沒有核對價值
        rough = bool(re.search(ROUGH, t[:m.start()]) or re.match(r"\s*(?:多|餘|左右|上下|出頭)", after))
        pct = bool(re.match(r"\s*(?:%|個?百分點|percent)", after) or re.match(r"\s*[-~至到]\s*\d[\d.]*\s*%", after))
        out.append((m[0].strip(), v, rough, pct))
    return out


def page_values(text):
    """網頁裡的數字，記成 (數值, 是不是百分比)；百分比只能跟百分比比。"""
    vals, text = set(), norm(text)
    for m in re.finditer(rf"({NUM})\s*(兆|億|萬|千|trillion|billion|million|thousand|bn|tn)?(?:\s*(\d[\d,]*)\s*(億|萬|千))?", text, re.I):
        u = (m[2] or "").lower()
        after = text[m.end():m.end() + 14]
        pct = bool(re.match(r"\s*(?:%|個?百分點|percent|per cent|pc\b)", after) or re.match(r"\s*[-~至到]\s*\d[\d.]*\s*%", after))
        vals.add((float(m[1].replace(",", "")), pct))
        if u:
            vals.add((value(m[1], u, None, None), False))
            if m[3]:
                vals.add((value(m[1], u, m[3], m[4]), False))
    return vals


def has(v, vals, rough, pct):
    tol = 0.06 * abs(v) if rough else max(0.0006 * abs(v), 1e-9)
    return any(p == pct and abs(x - v) <= tol for x, p in vals)


def fetch(url):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=12) as r:
            t = r.read(3_000_000).decode(r.headers.get_content_charset() or "utf-8", "replace")
    except Exception as e:                       # 網站各種擋法都算「讀不到」，不能讓早報停擺
        return None, type(e).__name__
    ld = " ".join(re.findall(r'"(?:articleBody|description|headline)"\s*:\s*"((?:[^"\\]|\\.)*)"', t))
    body = re.sub(r"<[^>]+>", " ", re.sub(r"(?is)<(script|style|noscript|svg)\b.*?</\1>", " ", t))
    return (body + " " + ld, "") if len(re.sub(r"\s+", "", body)) > 400 else (None, "內容太少")


def check_sources(c, pages, hist, day):
    """回傳 (大數字沒出處, 內文沒出處, 讀到幾個來源)。"""
    read = [p for p in (pages.get(s.get("url")) for s in c.get("sources", [])) if p and p[0]]
    if not read:
        return [], [], 0
    vals = set().union(*(page_values(p[0]) for p in read))
    for i in c.get("index", []):
        vals |= {(abs(float(i[k])), k == "pct") for k in ("open", "high", "low", "close", "prevClose", "chg", "pct") if i.get(k) is not None}
    words = c.get("title", "") + c.get("facts", "") + str(c.get("number") or "")
    for name, (_, pat) in INDEX.items():         # 文中提到的指數：最近幾天的收盤也算出處
        if re.search(pat, words):
            for d in [x for x in sorted(hist.get(name, {})) if x <= day][-4:]:
                close, chg, pct = hist[name][d]
                vals |= {(round(close, 2), False), (round(abs(chg), 2), False), (round(abs(pct), 2), True)}
    key = [r for r, v, rough, pct in numbers(str((c.get("number") or {}).get("value", ""))) if not has(v, vals, rough, pct)]
    text = [r for r, v, rough, pct in numbers(c.get("title", "") + "。" + c.get("facts", "")) if not has(v, vals, rough, pct)]
    return key, sorted(set(text) - set(key)), len(read)


# ---------- 整合 ----------
def check(d, hist, pages):
    day, res = datetime.date.fromisoformat(d["date"]), {}
    for c in d.get("candidates", []):
        stop, note, read = [], [], None
        n = c.get("number") or {}
        texts = [f"{n.get('label', '')} {n.get('value', '')}"] + re.split(r"[。；;\n]", c.get("title", "") + "。" + c.get("facts", ""))
        for t in texts:
            stop += check_index(norm(t), day, hist)
        stop += check_direction(c)
        for i in c.get("index", []):               # 文章裡的行情表：不能是盤中的半路數字
            h = hist.get(i.get("name"), {}).get(str(i.get("roc", "")).replace(".", "-"))
            if h and i.get("close") is not None and abs(i["close"] - h[0]) > 0.0003 * h[0]:
                stop.append(f"行情表 {i['name']} {i.get('date')} 存 {i['close']:,.2f}，正式收盤是 {h[0]:,.2f}")
        for k in ("title", "facts", "why", "outlook"):
            m = re.search(ADVICE, c.get(k, ""))
            if m:
                stop.append(f"出現買賣建議用語「{m[0]}」")
        if pages is not None:
            key, text, read = check_sources(c, pages, hist, d["date"])
            if key:                             # 來源全都讀得到卻沒有才擋；只讀到一部分，可能寫在沒讀到的那篇
                (stop if read == len(c.get("sources", [])) else note).append("大數字在讀得到的來源裡找不到：" + "、".join(key))
            if text:
                note.append("內文這些數字在來源裡找不到：" + "、".join(text))
            if not read:
                note.append("來源網頁都讀不到，出處沒有核對" if c.get("sources") else "沒有附文章網址（只有網站首頁），出處沒有核對")
        res[c["id"]] = {"stop": list(dict.fromkeys(stop)), "note": note, "read": read, "of": len(c.get("sources", []))}
    return res


def apply(d, res):
    """把結果寫進資料：沒過的拿掉勾選；修好之後會自動放回。"""
    before = json.dumps(d, ensure_ascii=False)
    order = [c["id"] for c in d.get("candidates", [])]
    for c in d.get("candidates", []):
        r = res[c["id"]]
        base = re.sub(rf"^(?:{MARK}|{WARN}).*?｜", "", c.get("cons", ""))
        head = MARK + "；".join(r["stop"]) + "｜" if r["stop"] else WARN + "；".join(r["note"]) + "｜" if r["note"] else ""
        c["cons"] = head + base
    held = {i for i, r in res.items() if r["stop"]}
    want = set(d.get("picks", [])) | set(d.get("check", {}).get("held", []))
    d["picks"] = [i for i in order if i in want and i not in held]
    body = [[c.get(k) for k in ("id", "title", "facts", "number", "why", "outlook")] for c in d.get("candidates", [])]
    d["check"] = {"held": [i for i in order if i in want and i in held],
                  "hash": hashlib.sha256(json.dumps(body, ensure_ascii=False).encode()).hexdigest()[:16]}
    return json.dumps(d, ensure_ascii=False) != before


def get_pages(d):
    urls = sorted({s["url"] for c in d.get("candidates", []) for s in c.get("sources", []) if str(s.get("url", "")).startswith("http")})
    with cf.ThreadPoolExecutor(8) as ex:
        return dict(zip(urls, ex.map(fetch, urls)))


def from_md(text, date):
    """個人早報的 Markdown 新聞區 → 跟網站早報一樣的格式。只有首頁網址的出處不拿來比對。"""
    out = []
    for n, part in enumerate(re.split(r"(?m)^### ", re.split(r"(?m)^## 搜到但未採用", text)[0])[1:], 1):
        title, _, body = part.partition("\n")
        facts = re.split(r"(?m)^(?:發生日期|出處|為什麼重要)", body)[0]
        urls = [u for u in re.findall(r"\]\((https?://[^)\s]+)\)", body) if re.sub(r"^https?://[^/]+/?", "", u)]
        out.append({"id": f"第{n}則", "title": title.strip(), "facts": facts.strip(), "why": body, "sources": [{"url": u} for u in urls]})
    return {"date": date, "candidates": out}


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--date", default=(datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=8)).strftime("%Y-%m-%d"))
    a.add_argument("--write", action="store_true")
    a.add_argument("--offline", action="store_true")
    a.add_argument("--md")
    o = a.parse_args()
    path = o.md or os.path.join(ROOT, "briefs", "data", f"{o.date}.json")
    if not os.path.exists(path):
        print("沒有這天的早報，略過", o.date)
        return 0
    with open(path, encoding="utf8") as f:
        d = from_md(f.read(), o.date) if o.md else json.load(f)
    res = check(d, history(), None if o.offline else get_pages(d))
    for c in d.get("candidates", []):
        r = res[c["id"]]
        print("⛔" if r["stop"] else "⚠️" if r["note"] else "✅", c["id"], c["title"], "" if r["read"] is None else f"（來源讀到 {r['read']}/{r['of']}）")
        for x in r["stop"] + r["note"]:
            print("     ", x)
    if o.write and not o.md and apply(d, res):
        with open(path, "w", encoding="utf8") as f:
            json.dump(d, f, ensure_ascii=False, indent=1)
        print("已寫回；上線的新聞：", "、".join(d["picks"]) or "（全部擋下，只剩行情）")
    return 1 if any(r["stop"] for r in res.values()) else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:                       # 1 是「有擋下」，程式自己壞掉要分開
        print("核對程式錯誤：", type(e).__name__, e)
        sys.exit(2)
