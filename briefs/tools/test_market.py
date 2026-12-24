"""python3 -m unittest briefs/tools/test_market.py（不連網）"""
import datetime as D, os, unittest
SRC = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "market.py"), encoding="utf8").read()
M = {}; exec(SRC[:SRC.index("latest = []")], M)       # 只載入函式，不執行抓資料
day, at = D.date(2026, 12, 10), lambda h, m, d=10: D.datetime(2026, 12, d, h, m)

class T(unittest.TestCase):
    def test_us(self):
        self.assertFalse(M["closed"](day, "^DJI", at(11, 0)))      # 盤中（12/10 事故）
        self.assertFalse(M["closed"](day, "^DJI", at(16, 29)))
        self.assertTrue(M["closed"](day, "^DJI", at(16, 30)))
        self.assertTrue(M["closed"](day, "^DJI", at(9, 40, 11)))
    def test_tw(self):
        self.assertFalse(M["closed"](day, "^TWII", at(12, 0))); self.assertTrue(M["closed"](day, "^TWII", at(13, 45)))
    def test_fx(self): self.assertTrue(M["closed"](day, "TWD=X", at(10, 0)))

if __name__ == "__main__": unittest.main()
