"""防呆（2026-12-17）：檢查 latest.json 裡美股四個指數是不是同一天的收盤。
起因：12/17 早上 09:16 那次抓收盤時，Yahoo 和 CNBC 的 S&P 500 都還停在前一天，
道瓊、那斯達克、費半卻已經是新的一天；之後 GitHub 又跳過 09:23、10:53 兩次排程，
早報的 S&P 500 就一直停在舊數字（一個寫跌、新聞卡寫漲）。
用法：python3 us_fresh.py [latest.json 路徑]
四個指數日期一致 → exit 0；有指數落後 → 印出是哪個、exit 1（收盤流程會等 5 分鐘再抓）。"""
import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "briefs", "market", "latest.json")
US = ("S&P 500", "那斯達克", "道瓊", "費城半導體")
items = json.load(open(path, encoding="utf8")).get("items", [])
dates = {x["name"]: x.get("date") for x in items if x and x.get("name") in US and x.get("date")}
if not dates:
    print("美股收盤都沒抓到，不用等，交給後面的流程處理"); raise SystemExit(0)
newest = max(dates.values())  # 格式 MM/DD；跨年時 01/xx 會比 12/xx 小，下面另外處理
if any(d.startswith("01/") for d in dates.values()) and any(d.startswith("12/") for d in dates.values()):
    newest = max(d for d in dates.values() if d.startswith("01/"))
behind = {n: d for n, d in dates.items() if d != newest}
if behind:
    print("美股收盤還沒到齊，最新是", newest, "；落後：", "、".join(f"{n} {d}" for n, d in behind.items()))
    raise SystemExit(1)
print("美股四個指數都是", newest, "的收盤")
