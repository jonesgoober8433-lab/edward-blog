"""防呆：把今天（台灣時間）早報的 market 換成 latest.json 的最新收盤。
GitHub 免費排程常延遲或跳過，雲端早報 09:00 可能讀到舊數字；
早報一推上來就會觸發收盤工作流程，抓完新數字後由這支程式補進今天的早報。"""
import json, os, sys, datetime, subprocess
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
def key(x): return (x.get("name"), x.get("date"), x.get("close"))
items = [x for x in L.get("items", []) if x.get("close") is not None]
if not items:
    print("latest.json 沒有資料，略過"); raise SystemExit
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
            if i.get("name") in n.get("label", "") and i.get("pct") is not None:
                nv = fmt_pct(i["pct"])
                if n["value"] != nv:
                    print(f"同步大數字 {c.get('id')} {i['name']}: {n['value']} → {nv}"); n["value"] = nv; changed = True
                break
if changed:
    json.dump(d, open(p, "w", encoding="utf8"), ensure_ascii=False, indent=1)
else:
    print("文章區塊與大數字都和核對檔一致")
