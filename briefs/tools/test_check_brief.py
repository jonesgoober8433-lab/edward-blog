"""python3 -m unittest briefs/tools/test_check_brief.py（不連網）"""
import copy, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import check_brief as k

H = {"費城半導體": {"2026-12-22": (9662.64, -462.98, -4.57), "2026-12-23": (9831.27, 168.63, 1.75)}, "台股加權": {"2026-12-23": (37271.13, -1396.36, -3.61)}}
def brief(value="-4.57%", label="費城半導體指數12/22單日跌幅", facts="央行提撥378.3億元，年增13.28%。", **kw):
    c = dict(id="c1", title="標題", facts=facts, why="", outlook="", number={"value": value, "label": label}, sources=[{"url": "u"}], cons="原本的壞處", **kw)
    return {"date": "2026-12-24", "candidates": [c], "picks": ["c1"]}
PAGE = {"u": ("提撥 378.3 億元，年增 13.28%", "")}
def stop(b, pages=PAGE): return k.check(b, H, pages)["c1"]["stop"]

class T(unittest.TestCase):
    def test_good(self): self.assertEqual(k.check(brief(), H, PAGE)["c1"], {"stop": [], "note": [], "read": 1, "of": 1})
    def test_1224_accident(self): self.assertTrue(stop(brief("+1.75%")))
    def test_sign(self): self.assertTrue(stop(brief("+4.57%")))
    def test_points(self):
        self.assertFalse(stop(brief("-1,396.36點", "台股加權12/23單日跌點")))
        self.assertTrue(stop(brief("-1,296.36點", "台股加權12/23單日跌點")))
    def test_table_must_be_close(self):
        row = {"name": "費城半導體", "date": "12/22", "roc": "2026.12.22", "close": 9662.64}
        self.assertFalse(stop(brief(index=[row]))); self.assertTrue(stop(brief(index=[dict(row, close=9700.0)])))
    def test_key_number_missing(self): self.assertTrue(stop(brief("467億元", "累計金額")))
    def test_unread_source_is_not_error(self):
        r = k.check(brief("467億元", "累計金額"), H, {"u": (None, "HTTPError")})["c1"]
        self.assertFalse(r["stop"]); self.assertTrue(r["note"])
    def test_body_number(self): self.assertIn("379.3億", k.check(brief(facts="提撥379.3億元"), H, PAGE)["c1"]["note"][0])
    def test_advice(self):
        self.assertTrue(stop(brief(facts="可以逢低買進")))
        self.assertFalse(stop(brief(facts="市場出現逢低承接買盤")))
    def test_hold_and_release(self):
        b = brief("+1.75%"); k.apply(b, k.check(b, H, PAGE))
        self.assertEqual(b["picks"], []); self.assertTrue(b["candidates"][0]["cons"].startswith(k.MARK))
        b["candidates"][0]["number"]["value"] = "-4.57%"; k.apply(b, k.check(b, H, PAGE))
        self.assertEqual(b["picks"], ["c1"]); self.assertEqual(b["candidates"][0]["cons"], "原本的壞處")
    def test_md(self):
        d = k.from_md("## A\n### 1. 費半12/22跌1.57%\n內容\n發生日期：x｜出處：[a](https://a.com/x)、[b](https://b.com)\n## 搜到但未採用\n### 不算", "2026-12-24")
        self.assertEqual([len(d["candidates"]), len(d["candidates"][0]["sources"])], [1, 1]); self.assertTrue(k.check(d, H, {})["第1則"]["stop"])

if __name__ == "__main__": unittest.main()
