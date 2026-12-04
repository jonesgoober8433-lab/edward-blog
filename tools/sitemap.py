"""產生 sitemap.xml（給 Google 的網站目錄）。新文章上線後跑一次：python3 tools/sitemap.py
只列公開、已上線的文章；草稿、排程中、會員限定不列。
"""
import json, re, time, pathlib, urllib.request, urllib.parse
root = pathlib.Path(__file__).resolve().parent.parent
cfg = (root / "config.js").read_text(encoding="utf-8")
pid = re.search(r'projectId: "([\w-]+)"', cfg).group(1)
key = re.search(r'apiKey: "([\w-]+)"', cfg).group(1)   # Firebase 網頁金鑰本來就公開
base = "https://jonesgoober8433-lab.github.io/edward-blog/"
q = {"structuredQuery": {"from": [{"collectionId": "posts"}], "where": {"fieldFilter": {"field": {"fieldPath": "status"}, "op": "EQUAL", "value": {"stringValue": "published"}}}}}
req = urllib.request.Request(f"https://firestore.googleapis.com/v1/projects/{pid}/databases/(default)/documents:runQuery?key={key}", data=json.dumps(q).encode(), headers={"Content-Type": "application/json"})
rows = json.load(urllib.request.urlopen(req, timeout=30))
urls = [base, base + "about.html", base + "life-plan.html", base + "brief.html"]
n = 0
for r in rows:
    d = r.get("document")
    if not d: continue
    f = d["fields"]
    val = lambda k: next(iter(f.get(k, {}).values()), None)
    when = val("publishedAt")
    if val("visibility") != "public" or (when and float(when) > time.time() * 1000): continue
    urls.append(base + "post.html?id=" + urllib.parse.quote(d["name"].rsplit("/", 1)[1])); n += 1
xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + "".join(f"  <url><loc>{u}</loc></url>\n" for u in urls) + "</urlset>\n"
(root / "sitemap.xml").write_text(xml, encoding="utf-8")
print(f"sitemap.xml：{len(urls)} 個網址（公開文章 {n} 篇）")
