"""防呆：把今天（台灣時間）早報的 market 換成 latest.json 的最新收盤。
GitHub 免費排程常延遲或跳過，雲端早報 09:00 可能讀到舊數字；
早報一推上來就會觸發收盤工作流程，抓完新數字後由這支程式補進今天的早報。"""
import json, os, re, sys, datetime, subprocess
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# 指數收盤雙來源核對（Edward 個人早報用）；失敗只印訊息，不影響下面的補數字
try:
    subprocess.run([sys.executable, os.path.join(ROOT, "briefs", "tools", "verify_close.py"), "--write"], timeout=240, check=True)
except Exception as e:
    print("雙來源核對失敗：", e)
sys.stdout.flush()
tw = datetime.datetime.utcnow() + datetime.timedelta(hours=8)
day = tw.strftime("%Y-%m-%d")
p = os.path.join(ROOT, "briefs", "data", f"{day}.json")
L = json.load(open(os.path.join(ROOT, "briefs", "market", "latest.json"), encoding="utf8"))
if not os.path.exists(p):
    print("今天的早報還沒產生，略過", day); raise SystemExit
d = json.load(open(p, encoding="utf8"))
def label_day(c):
    """大數字的標籤寫明是哪一天（例如「費城半導體12/22單日跌幅」）就回 "12/22"，沒寫回空字串。"""
    m = re.search(r"(?<![\d/])(\d{1,2})/(\d{1,2})(?![\d/])", (c.get("number") or {}).get("label", ""))
    return f"{int(m[1]):02d}/{int(m[2]):02d}" if m else ""
def key(x): return (x.get("name"), x.get("date"), x.get("close"))
items = [x for x in L.get("items", []) if x.get("close") is not None]
if not items:
    print("latest.json 沒有資料，略過"); raise SystemExit
# 2026-12-23 補：四個美股指數「一起」停在前一天時，日期彼此一致，看不出落後。
# 雙來源核對檔若已有更新的一天，就直接用核對過的收盤（開高低沒有核對，留空）。
US = ("S&P 500", "那斯達克", "道瓊", "費城半導體")
# 2026-12-24 保險：美股當天的盤要到台灣隔天清晨才收，所以「跟早報同一天」的美股一定是盤中數字，不能放進來
if any(x["name"] in US and x.get("roc", "").replace(".", "-") >= day for x in items):
    keep = {x["name"]: x for x in d.get("market", []) if x["name"] in US and x.get("roc", "").replace(".", "-") < day}
    print("美股還沒收盤，保留早報原本的收盤數字")
    items = [keep.get(x["name"]) if x["name"] in US else x for x in items]
    items = [x for x in items if x]
try:
    newer = {x["name"]: x for x in json.load(open(os.path.join(ROOT, "briefs", "data", "verified_close.json"), encoding="utf8"))["items"]
             if x.get("verified") and x["name"] in US}
except Exception:
    newer = {}
for n, x in enumerate(items):
    v = newer.get(x["name"])
    if v and v["date"].replace("-", ".") > x.get("roc", ""):
        print(f"收盤落後，改用核對檔 {x['name']}: {x.get('date')} → {v['date']}")
        items[n] = {"name": x["name"], "open": None, "openChg": None, "high": None, "low": None, "close": v["close"],
                    "prevClose": round(v["close"] - v["chg"], 2), "chg": v["chg"], "pct": v["pct"],
                    "date": v["date"][5:].replace("-", "/"), "roc": v["date"].replace("-", ".")}
twd = next((x["date"] for x in items if x["name"] == "台股加權"), "")
usd = next((x["date"] for x in items if x["name"] == "S&P 500"), "")
new = [dict(x, asOf=f"台股 {twd}、美股 {usd}") for x in items]
changed = False
if [key(x) for x in d.get("market", [])] == [key(x) for x in new]:
    print("今天早報的收盤數字已是最新")
else:
    d["market"] = new
    changed = True
    print("已更新今天早報的收盤數字：台股", twd, "美股", usd)

# 2026-12-12 補：文章裡的 index 區塊與大數字（number）也要跟雙來源核對檔一致。
# 事故：12/12 費半大數字 +4.61%、道瓊漲跌方向都寫錯，只有收盤表被更新。
# 規則：只動「已雙來源核對（verified）且日期相同」的指數；其他一律不碰。
def fmt_pct(v): return ("+" if v > 0 else "") + f"{v}%"
try:
    V = {x["name"]: x for x in json.load(open(os.path.join(ROOT, "briefs", "data", "verified_close.json"), encoding="utf8"))["items"] if x.get("verified")}
except Exception as e:
    V = {}; print("讀不到核對檔，略過文章區塊同步：", e)
# 美股文章的指數表若比最上面的行情舊，就換成同一天（台股下午會換成當天收盤，跟早上的文章不同天，不能動）
fresh = {x["name"]: x for x in items if x["name"] in US}
for c in d.get("candidates", []):
    for n, i in enumerate(c.get("index", [])):
        f = fresh.get(i.get("name"))
        if f and f.get("roc", "") > i.get("roc", "") and label_day(c) != i.get("date"):   # 文章寫明講那一天，就保留那一天的表
            print(f"同步文章指數表 {c.get('id')} {i['name']}: {i.get('date')} → {f['date']}")
            c["index"][n] = dict(f); changed = True
for c in d.get("candidates", []):
    for i in c.get("index", []):
        v = V.get(i.get("name"))
        md = v["date"][5:].replace("-", "/") if v else ""
        if v and md == i.get("date"):
            for k in ("close", "chg", "pct"):
                if i.get(k) != v[k]:
                    print(f"同步文章區塊 {c.get('id')} {i['name']}.{k}: {i.get(k)} → {v[k]}"); i[k] = v[k]; changed = True
    n = c.get("number")
    if n and str(n.get("value", "")).endswith("%"):
        for i in c.get("index", []):
            # 2026-12-24 補：標籤寫明日期時，只能用同一天的數字。
            # 事故：12/24 費半「12/22 跌幅 -4.57%」被換成 12/23 的 +1.75%；12/19 那斯達克也是。
            if i.get("name") in n.get("label", "") and i.get("pct") is not None and label_day(c) in ("", i.get("date")):
                nv = fmt_pct(i["pct"])
                if n["value"] != nv:
                    print(f"同步大數字 {c.get('id')} {i['name']}: {n['value']} → {nv}"); n["value"] = nv; changed = True
                break
if changed:
    json.dump(d, open(p, "w", encoding="utf8"), ensure_ascii=False, indent=1)
else:
    print("文章區塊與大數字都和核對檔一致")

# 2026-12-24 補：數字核對關卡，一定放最後（上面改過數字也要重核）。沒過的新聞會拿掉勾選、不上線。
sys.stdout.flush()
r = subprocess.run([sys.executable, os.path.join(ROOT, "briefs", "tools", "check_brief.py"), "--date", day, "--write"], timeout=300)
if r.returncode not in (0, 1):
    print("::error::數字核對程式自己壞了，今天的早報沒有核對")
