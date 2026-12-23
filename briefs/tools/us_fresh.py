"""防呆：檢查 latest.json 裡美股四個指數是不是「同一天」而且是「最新一天」的收盤。
2026-12-17 起因：S&P 500 晚到，其他三個已是新的一天 → 檢查四個日期是否一致。
2026-12-23 起因：四個一起停在前一天，日期一致所以沒抓到 → 再跟 CNBC 的最新交易日比對。
用法：python3 us_fresh.py [latest.json 路徑]
沒問題 → exit 0；有指數落後 → 印出是哪個、exit 1（收盤流程會等 5 分鐘再抓）。"""
import json, os, sys

US = ("S&P 500", "那斯達克", "道瓊", "費城半導體")

def cnbc_latest():
    """CNBC 最新「已收盤」的交易日（YYYY.MM.DD）；查不到或還在盤中就回傳空字串，不擋流程。"""
    try:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import verify_close as v
        d = max(v.cnbc(".SPX"))
        return d.strftime("%Y.%m.%d") if v.done(d, v.NY, 16, 30) else ""
    except Exception as e:
        print("查不到 CNBC 最新交易日，只比對四個日期是否一致：", str(e)[:80])
        return ""

def behind(items, outside=""):
    dates = {x["name"]: x["roc"] for x in items if x and x.get("name") in US and x.get("roc")}
    if not dates: return None, {}
    newest = max([*dates.values(), outside])
    return newest, {n: d for n, d in dates.items() if d != newest}

if __name__ == "__main__":
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(root, "briefs", "market", "latest.json")
    newest, late = behind(json.load(open(path, encoding="utf8")).get("items", []), cnbc_latest())
    if newest is None:
        print("美股收盤都沒抓到，不用等，交給後面的流程處理")
    elif late:
        print("美股收盤還沒到齊，最新是", newest, "；落後：", "、".join(f"{n} {d}" for n, d in late.items()))
        raise SystemExit(1)
    else:
        print("美股四個指數都是", newest, "的收盤")
