// GEO（讓 ChatGPT、Perplexity、Google AI 等「生成式搜尋」讀得到、引用得到你的文章）
// 用法：node tools/geo.mjs
// 產生：
//   p/<文章id>.html  每篇「公開、已上線」文章的靜態版（內文直接寫在網頁裡，AI 爬蟲不執行 JS 也讀得到）
//   articles.html    全部公開文章的純連結目錄（首頁連到這裡，搜尋引擎才走得到靜態版）
//   sitemap.xml      給搜尋引擎的網站目錄（指向靜態版，含最後更新日）
//   llms.txt         給 AI 看的網站導覽（文章清單＋一句話摘要）
// 安全界線：只處理 visibility=public 且已上線的文章；VIP／草稿／排程中一律不產生。
//   資料用「沒登入」的方式向 Firestore 讀，規則本來就擋掉不該看的。
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { tldrOf, faqOf } from "./geo-parse.mjs";
import { pickRelated } from "./related.mjs";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const marked = require(path.join(root, "assets/vendor/marked.min.js"));

const cfg = fs.readFileSync(path.join(root, "config.js"), "utf8");
const pick = (k, d = "") => (cfg.match(new RegExp(k + ':\\s*"([^"]*)"')) || [, d])[1];
const PID = pick("projectId"), KEY = pick("apiKey");
const DISCLAIMER = pick("disclaimer");
const SITE = pick("siteName", "Edward 的 Blog"), AUTHOR = pick("author", "Edward");
const AUTHOR_TITLE = pick("authorTitle"), TAGLINE = pick("tagline");
const BASE = "https://jonesgoober8433-lab.github.io/edward-blog/";
const OG_DEFAULT = BASE + "assets/brand/og-blog.jpg";
// 樣式檔版本號跟著首頁走，靜態頁看起來才會跟網站一樣
const VER = (fs.readFileSync(path.join(root, "index.html"), "utf8").match(/assets\/style\.css\?v=(\d+)/) || [, ""])[1];

const API = `https://firestore.googleapis.com/v1/projects/${PID}/databases/(default)/documents`;
const val = f => (f ? Object.values(f)[0] : undefined);
const fields = d => Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, Object.values(v)[0]]));

async function getJson(url, opt) {
  const r = await fetch(url, opt);
  if (!r.ok) throw new Error(`${r.status} ${url.replace(KEY, "***")}`);
  return r.json();
}

async function loadPublic() {
  const q = { structuredQuery: { from: [{ collectionId: "posts" }], where: { fieldFilter: { field: { fieldPath: "status" }, op: "EQUAL", value: { stringValue: "published" } } } } };
  const rows = await getJson(`${API}:runQuery?key=${KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(q) });
  const now = Date.now(), out = [];
  for (const r of rows) {
    if (!r.document) continue;
    const f = fields(r.document), id = r.document.name.split("/").pop();
    const when = Number(f.publishedAt) || 0;
    if (f.visibility !== "public" || (when && when > now)) continue;   // VIP、排程中不處理
    // 內文的欄位也確認一次：規則不讓你讀（VIP）就會 403，直接略過
    let body;
    try { body = fields(await getJson(`${API}/bodies/${encodeURIComponent(id)}?key=${KEY}`)); } catch (e) { console.warn("略過（讀不到內文）", id, String(e.message).slice(0, 40)); continue; }
    if (body.visibility !== "public") continue;
    const tags = (r.document.fields.tags?.arrayValue?.values || []).map(v => v.stringValue).filter(Boolean);
    out.push({ id, title: f.title || "", summary: f.summary || "", cover: f.cover || "", category: f.category || "", tags,
      publishedAt: when || Number(f.createdAt) || now, updatedAt: Number(f.updatedAt) || when || now, order: Number(f.order), pinned: f.pinned === true, body: body.body || "" });
  }
  out.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (a.order || 1e9) - (b.order || 1e9) || b.publishedAt - a.publishedAt);
  return out;
}

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ymd = ms => new Date(ms + 8 * 3600e3).toISOString().slice(0, 10);   // 台灣時間的日期
const abs = u => (!u ? "" : /^https?:\/\//.test(u) ? u : BASE + u.replace(/^\.?\//, ""));

// 把網站自訂的 Markdown 語法轉成 AI 讀得懂的一般文字（卡片、「誰說的」提示、站內圖片代號）
function toHtml(md) {
  let t = (md || "")
    .replace(/^:::cards[ \t]*\r?\n([\s\S]*?)\r?\n:::[ \t]*$/gm, (m, inner) => "\n\n" + inner.replace(/^===\s*/gm, "### ") + "\n\n")
    .replace(/\[\[([^\[\]|]+)\|[^\[\]]+\]\]/g, "$1");
  let html = marked.parse(t, { breaks: true });
  html = html
    .replace(/<img[^>]*src="media\/[^"]*"[^>]*>/g, "")                          // 照片庫圖片代號：靜態版不放
    .replace(/<(script|style|iframe|object|embed)[\s\S]*?<\/\1>/gi, "")
    .replace(/<(script|iframe|object|embed|link|meta)[^>]*>/gi, "")
    .replace(/\son\w+="[^"]*"/gi, "").replace(/\son\w+='[^']*'/gi, "")
    .replace(/(href|src)="\s*javascript:[^"]*"/gi, '$1="#"')
    .replace(/(src|href)="(?!https?:|\/|#|mailto:|tel:|data:)([^"]+)"/g, (m, a, u) => `${a}="${BASE}${u.replace(/^\.?\//, "")}"`);
  return html;
}
const plain = html => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();

function page(p, all = []) {
  const url = `${BASE}p/${encodeURIComponent(p.id)}.html`;
  const html = toHtml(p.body);
  const text = plain(html);
  const tldr = tldrOf(p.body), faq = faqOf(p.body);
  const desc = (tldr || p.summary || text).replace(/\s+/g, " ").slice(0, 150);
  // 分享預覽圖：有設封面用封面；沒有就用「第一個小標之前」的那張圖（版頭圖），都沒有才用招牌圖
  const head = (html.split(/<h2/)[0].match(/<img[^>]*\ssrc="(https?:\/\/[^"]+)"/) || [])[1];
  const img = abs(p.cover) || (head ? head.replace(/&amp;/g, "&") : "") || OG_DEFAULT;
  const ld = [{
    "@context": "https://schema.org", "@type": "Article",
    headline: p.title, description: desc, inLanguage: "zh-Hant", mainEntityOfPage: url, url, image: [img],
    datePublished: new Date(p.publishedAt).toISOString(), dateModified: new Date(p.updatedAt).toISOString(),
    articleSection: p.category || undefined, keywords: p.tags.length ? p.tags.join(", ") : undefined,
    wordCount: text.length,
    author: { "@type": "Person", name: AUTHOR, jobTitle: AUTHOR_TITLE, url: BASE + "about.html" },
    publisher: { "@type": "Person", name: AUTHOR, url: BASE },
    isPartOf: { "@type": "Blog", name: SITE, url: BASE },
  }, ...(faq.length ? [{
    "@context": "https://schema.org", "@type": "FAQPage",
    mainEntity: faq.map(f => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  }] : []), {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [{ "@type": "ListItem", position: 1, name: SITE, item: BASE }, ...(p.category ? [{ "@type": "ListItem", position: 2, name: p.category, item: BASE + "?cat=" + encodeURIComponent(p.category) }] : []), { "@type": "ListItem", position: p.category ? 3 : 2, name: p.title, item: url }],
  }];
  const app = `../post.html?id=${encodeURIComponent(p.id)}`;
  return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.title)}｜${esc(SITE)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="${esc(SITE)}">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(img)}">
<meta property="article:published_time" content="${new Date(p.publishedAt).toISOString()}">
<meta property="article:modified_time" content="${new Date(p.updatedAt).toISOString()}">
<meta property="article:author" content="${esc(AUTHOR)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" sizes="32x32" href="../assets/brand/favicon-32.png">
<link rel="stylesheet" href="../assets/style.css${VER ? "?v=" + VER : ""}">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
<script>
// 真人用互動版（登入、勾選清單、預約按鈕都在那邊）；爬蟲與關掉 JS 的人留在這份純文字版。網址加 ?static 可停留在這頁。
if (!/bot|crawl|spider|slurp|facebookexternalhit|preview|google-inspectiontool|googleother/i.test(navigator.userAgent) && !/[?&]static/.test(location.search)) location.replace(${JSON.stringify(app)} + "&r=" + encodeURIComponent(document.referrer.split("/")[2] || "") + location.hash);
</script>
</head>
<body>
<main><article class="wrap narrow article">
<p class="stamp"><a href="../index.html">← ${esc(SITE)}</a>　|　<a href="${app}">開啟互動版</a></p>
<div style="margin-top:14px">${p.category ? `<span class="tag">${esc(p.category)}</span>` : ""}</div>
<h1>${esc(p.title)}</h1>
<div class="dates"><span>✍️ ${esc(AUTHOR)}（${esc(AUTHOR_TITLE)}）</span><span>發布：<time datetime="${ymd(p.publishedAt)}">${ymd(p.publishedAt)}</time></span><span>最後更新：<time datetime="${ymd(p.updatedAt)}">${ymd(p.updatedAt)}</time></span></div>
${tldr ? `<p class="prose"><strong>一句話答案：</strong>${esc(tldr)}</p>` : p.summary ? `<p class="prose"><strong>${esc(p.summary)}</strong></p>` : ""}
<div class="prose">${html}</div>
${p.tags.length ? `<p class="stamp" style="margin-top:28px">標籤：${p.tags.map(t => "#" + esc(t)).join("　")}</p>` : ""}
${pickRelated(p, all).length ? `<section class="related"><h2>延伸閱讀</h2><ul>${pickRelated(p, all).map(r => `<li><a href="${encodeURIComponent(r.id)}.html"><b>${esc(r.title)}</b>${r.summary ? `<span>${esc(r.summary)}</span>` : ""}</a></li>`).join("")}</ul></section>` : ""}
<aside class="author-box"><div><b>${esc(AUTHOR)}</b><span>${esc(AUTHOR_TITLE)}</span><p>${esc(TAGLINE)}　<a href="../about.html">認識 ${esc(AUTHOR)} →</a></p>${DISCLAIMER ? `<small>${esc(DISCLAIMER)}</small>` : ""}</div></aside>
</article></main>
</body>
</html>
`;
}

function articlesPage(posts) {
  const by = new Map();
  for (const p of posts) { const k = p.category || "其他"; if (!by.has(k)) by.set(k, []); by.get(k).push(p); }
  const desc = `${SITE}全部公開文章目錄：投資理財、保險規劃、社會保險與退休傳承。`;
  return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>全部文章目錄｜${esc(SITE)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${BASE}articles.html">
<link rel="icon" type="image/png" sizes="32x32" href="assets/brand/favicon-32.png">
<link rel="stylesheet" href="assets/style.css${VER ? "?v=" + VER : ""}">
<style>.prose li{text-wrap:pretty}</style>
<script src="config.js${VER ? "?v=" + VER : ""}"></script>
</head>
<body>
<main><article class="wrap narrow article">
<p class="stamp"><a href="index.html">← ${esc(SITE)}</a></p>
<h1>全部文章目錄</h1>
<div class="prose">
${[...by].map(([k, list]) => `<h2>${esc(k)}</h2>\n<ul>\n${list.map(p => `<li><a href="p/${encodeURIComponent(p.id)}.html">${esc(p.title)}</a></li>`).join("\n")}\n</ul>`).join("\n")}
</div>
</article></main>
</body>
</html>
`;
}

function llmsTxt(posts) {
  const by = new Map();
  for (const p of posts) { const k = p.category || "其他"; if (!by.has(k)) by.set(k, []); by.get(k).push(p); }
  const line = p => `- [${p.title}](${BASE}p/${encodeURIComponent(p.id)}.html)（${ymd(p.publishedAt)}）：${(tldrOf(p.body) || p.summary || "").replace(/\s+/g, " ").slice(0, 120)}`;
  return `# ${SITE}

> ${TAGLINE}

${AUTHOR}（${AUTHOR_TITLE}）用白話整理投資理財、退休傳承與社會保險。文章為一般性財務教育，不構成個別投資建議；數字與制度以官方公告為準。引用時請標明作者與文章網址。

## 關於作者
- [認識 ${AUTHOR}](${BASE}about.html)：作者介紹與服務
- [人生目標試算](${BASE}life-plan.html)：買房、買車、退休每個月要存多少
- [我家的保障缺口](${BASE}cover-map.html)：點一點，看六大保障還缺哪幾個

## 文章
${[...by].map(([k, list]) => `### ${k}\n${list.map(line).join("\n")}`).join("\n\n")}

## 每日財經早報
- [每日財經早報](${BASE}brief.html)：每天整理重要財經消息
`;
}

function sitemap(posts) {
  const top = ["", "articles.html", "about.html", "life-plan.html", "cover-map.html", "brief.html"].map(u => `  <url><loc>${BASE}${u}</loc></url>`);
  const rows = posts.map(p => `  <url><loc>${BASE}p/${encodeURIComponent(p.id)}.html</loc><lastmod>${ymd(p.updatedAt)}</lastmod></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...top, ...rows].join("\n")}\n</urlset>\n`;
}

const posts = await loadPublic();
if (posts.length < 5) throw new Error(`只抓到 ${posts.length} 篇公開文章，可能是讀取失敗，不覆蓋現有檔案`);
const dir = path.join(root, "p");
fs.mkdirSync(dir, { recursive: true });
const keep = new Set(posts.map(p => p.id + ".html"));
for (const f of fs.readdirSync(dir)) if (f.endsWith(".html") && !keep.has(decodeURIComponent(f))) fs.rmSync(path.join(dir, f));   // 下架、改成 VIP 的文章，靜態版也跟著拿掉
for (const p of posts) fs.writeFileSync(path.join(dir, p.id + ".html"), page(p, posts));
fs.writeFileSync(path.join(root, "articles.html"), articlesPage(posts));
fs.writeFileSync(path.join(root, "sitemap.xml"), sitemap(posts));
fs.writeFileSync(path.join(root, "llms.txt"), llmsTxt(posts));
console.log(`GEO：靜態文章頁 ${posts.length} 篇、目錄頁、sitemap.xml、llms.txt`);
