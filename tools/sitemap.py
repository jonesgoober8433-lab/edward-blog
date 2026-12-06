"""sitemap.xml 已改由 tools/geo.mjs 一起產生（同時產生 AI 用的靜態文章頁與 llms.txt）。
新文章上線後跑一次：node tools/geo.mjs（正式站每天會自動跑，見 .github/workflows/geo.yml）
這個檔案保留是為了舊指令不報錯：python3 tools/sitemap.py 等同於 node tools/geo.mjs
"""
import subprocess, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
subprocess.run(["node", str(root / "tools" / "geo.mjs")], check=True, cwd=root)
