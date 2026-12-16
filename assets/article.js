// 文章頁畫面（正式文章頁 post.html 與後台裝置預覽 preview.html 共用）
import { esc, fmtDate, fmtTime, md, readMins, hydrateMedia } from "./ui.js?v=20261216171841";
import { mountMap, markRead, mountWhere } from "./finmap.js?v=20261216171841";
import { mountFillForm } from "./fillform.js?v=20261216171841";
import { mountBlueprint } from "./blueprint.js?v=20261216171841";
import { pickRelated } from "../tools/related.mjs";

const ICON_TOC = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 6h2M4 12h2M4 18h2M9 6h11M9 12h11M9 18h11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/></svg>`;
const ICON_ARROW = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 5l7 7-7 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`;

// 大標題：有「：」或「｜」就拆成主標＋副標（Edward 2026-11-18：標題斷行很醜）
export function titleHtml(t) {
  t = t || "（還沒有標題）";
  const m = t.match(/^(.{2,22}?)\s*[：｜]\s*(.{4,})$/);
  return m ? `<span class="t-main">${esc(m[1])}</span><span class="t-sub">${esc(m[2])}</span>` : esc(t);
}

// 分享與大字（2026-12-08）：只有公開、已發布的文章能分享；大字的選擇記在讀者自己的瀏覽器
const SITE = "https://jonesgoober8433-lab.github.io/edward-blog/";
const SHARE_BTNS = `<a class="rt-line" target="_blank" rel="noopener">分享到 LINE</a><button type="button" class="rt-copy">複製連結</button>`;
const shareable = p => !p.locked && p.visibility !== "members" && (p.status || "published") === "published";

function mountBigText(art) {
  const root = document.documentElement, btn = art.querySelector(".rt-big");
  let on = false; try { on = localStorage.getItem("eb-bigtext") === "1"; } catch (e) { }
  const sync = () => {
    root.classList.toggle("big-text", on);
    if (btn) { btn.textContent = on ? "✓ 大字中" : "🔍 大字"; btn.setAttribute("aria-pressed", String(on)); }
  };
  if (btn) btn.onclick = () => { on = !on; try { localStorage.setItem("eb-bigtext", on ? "1" : "0"); } catch (e) { } sync(); };
  sync();
}

function mountShare(art, id) {
  // 靜態頁有每篇自己的標題與摘要，LINE 預覽卡才會正確；剛發布還沒產生靜態頁時退回互動版網址
  let url = SITE + "post.html?id=" + encodeURIComponent(id);
  const lines = art.querySelectorAll(".rt-line");
  const setUrl = u => { url = u; lines.forEach(a => a.href = "https://social-plugins.line.me/lineit/share?url=" + encodeURIComponent(u)); };
  setUrl(url);
  const still = SITE + "p/" + encodeURIComponent(id) + ".html";
  fetch(still, { method: "HEAD" }).then(r => { if (r.ok) setUrl(still); }).catch(() => { });
  art.querySelectorAll(".rt-copy").forEach(b => b.onclick = async () => {
    try { await navigator.clipboard.writeText(url); b.textContent = "✓ 已複製"; }
    catch (e) { prompt("長按複製這個連結", url); return; }
    setTimeout(() => b.textContent = "複製連結", 1600);
  });
}

export function renderArticle(art, p, { CFG, next = null, loginNext = "", user = null, authPending = false, all = [] } = {}) {
  const related = pickRelated(p, all);
  art.innerHTML = `
    <a href="index.html" class="stamp">← 回文章列表</a>
    <div style="margin-top:14px"><span class="tag">${esc(p.category || "")}</span>
      ${p.status && p.status !== "published" ? `<span class="badge draft">草稿（只有你看得到）</span>` : ""}
      ${p.visibility === "members" ? `<span class="badge lock">VIP</span>` : ""}</div>
    <h1>${titleHtml(p.title)}</h1>
    <div class="dates">
      <span>✍️ ${esc(CFG.author)}</span>
      <span>發布：${fmtDate(p.publishedAt || p.createdAt || Date.now())}</span>
      <span title="${fmtTime(p.updatedAt)}">最後更新：${fmtDate(p.updatedAt || Date.now())}</span>
      ${p.body ? `<span>約 ${readMins(p.body)} 分鐘讀完</span>` : ""}
    </div>
    ${p.locked ? "" : `<div class="read-tools"><button type="button" class="rt-big" aria-pressed="false">🔍 大字</button>${shareable(p) ? SHARE_BTNS : ""}</div>`}
    ${p.cover && !(p.body || "").includes(p.cover) ? `<img src="${esc(p.cover)}" alt="" loading="lazy" decoding="async" style="width:100%;border-radius:14px;margin-bottom:20px">` : ""}
    ${p.locked
      ? `<p class="prose">${esc(p.summary || "")}</p>
         <div class="paywall">${authPending
           ? `<h3>🔒 這篇是 VIP 文章</h3><p>正在確認你的登入狀態…</p>`
           : user && (user.approved || user.isAdmin)
           ? `<h3>這篇暫時打不開</h3><p>你已經是 VIP，但這篇的內容沒有讀到（網路不穩時偶爾會發生）。<br>請重新整理一次；還是不行，請跟 Edward 說一聲。</p>
           <a class="btn" href="${esc(location.href)}">重新整理</a>`
           : user && !user.approved
           ? `<h3>🔒 這篇是 VIP 文章</h3><p>你目前是一般會員。<br>Edward 的客戶開通 VIP 後就能看。</p>
           <a class="btn" href="member.html">查看開通方式</a>`
           : `<h3>🔒 這篇是 VIP 文章</h3><p>Edward 客戶的專屬內容。<br>客戶免費註冊後，由 Edward 開通。</p>
         <a class="btn" href="login.html?next=${encodeURIComponent(loginNext)}&apply=1">免費註冊</a>　<a class="btn ghost" href="login.html?next=${encodeURIComponent(loginNext)}">會員登入</a>`}</div>`
      : `<div class="prose" id="prose">${md(p.body)}</div>`}
    ${shareable(p) ? `<div class="share-end"><b>覺得有幫助？傳給需要的人</b><div class="read-tools">${SHARE_BTNS}</div></div>` : ""}
    ${(p.tags || []).length ? `<p class="stamp" style="margin-top:28px">標籤：${p.tags.map(t => `<a href="index.html?q=${encodeURIComponent(t)}">#${esc(t)}</a>`).join("　")}</p>` : ""}
    ${related.length ? `<section class="related"><h2>延伸閱讀</h2><ul>${related.map(r => `<li><a href="post.html?id=${encodeURIComponent(r.id)}"><b>${esc(r.title)}</b>${r.summary ? `<span>${esc(r.summary)}</span>` : ""}</a></li>`).join("")}</ul></section>` : ""}
    <aside class="author-box"><img src="images/about/edward-avatar.jpg" alt="${esc(CFG.author)}" width="64" height="64" loading="lazy"><div><b>${esc(CFG.author)}</b><span>${esc(CFG.authorTitle || "")}</span><p>${esc(CFG.tagline || "")}　<a href="about.html">認識 ${esc(CFG.author)} →</a></p>${CFG.disclaimer ? `<small>${esc(CFG.disclaimer)}</small>` : ""}</div></aside>
    ${CFG.bookingUrl ? `<div class="cta"><div><b>想知道自己的情況怎麼規劃？</b><br><span style="opacity:.85">跟錢有關的問題，都可以找我！${esc(CFG.bookingNote || "")}。</span></div><a class="btn" href="${esc(CFG.bookingUrl)}" target="_blank" rel="noopener">預約諮詢</a></div>` : ""}
    ${next ? `<a class="nextpost" href="post.html?id=${encodeURIComponent(next.id)}">
        <span class="np-txt"><small>下一篇文章</small><b>${esc(next.title)}</b></span>
        <span class="np-ico">${ICON_ARROW}</span></a>` : ""}`;
  hydrateMedia(art);
  mountBigText(art);
  if (shareable(p)) mountShare(art, p.id);
  // 理財地圖：內文有「🗺️ 理財地圖」這一行就換成自動地圖；看過的文章記下來（地圖上打勾）
  if (!p.locked) { mountMap(art); markRead(p.id); }
  if ((p.status || "published") === "published") mountWhere(art, p.id);
  // 文章裡連到別的網站的連結一律另開分頁（Edward 2026-11-18：點連結不要直接導走）
  art.querySelectorAll(".prose a[href]").forEach(a => {
    try { const u = new URL(a.getAttribute("href"), location.href); if (u.origin !== location.origin) { a.target = "_blank"; a.rel = "noopener"; } } catch (e) { }
  });
  // 程式碼框（例如給 AI 的指令）右上角加「複製」按鈕
  art.querySelectorAll(".prose pre").forEach(pre => {
    const b = document.createElement("button"); b.type = "button"; b.className = "btn sm pre-copy"; b.textContent = "📋 複製";
    b.onclick = async () => {
      const t = pre.innerText.replace(/📋 複製|✓ 已複製$/, "").trim();
      try { await navigator.clipboard.writeText(t); } catch (e) { const r = document.createRange(); r.selectNodeContents(pre.querySelector("code") || pre); getSelection().removeAllRanges(); getSelection().addRange(r); document.execCommand("copy"); }
      b.textContent = "✓ 已複製"; setTimeout(() => b.textContent = "📋 複製", 1600);
    };
    pre.classList.add("has-copy"); pre.append(b);
  });
  // 只有一行的短指令（例如網址）：複製鈕放在整段最右邊、上下置中；一行放不下才回到右上角（Edward 2026-12-16）
  const fitCopy = () => art.querySelectorAll(".prose pre.has-copy").forEach(pre => {
    const code = pre.querySelector("code") || pre, txt = code.textContent.replace(/\n+$/, "");
    pre.classList.remove("pre-one");
    if (txt.includes("\n")) return;
    pre.classList.add("pre-one");
    const lh = parseFloat(getComputedStyle(pre).lineHeight) || 26;
    if (code.getBoundingClientRect().height > lh * 1.5) pre.classList.remove("pre-one");
  });
  fitCopy(); let fitT; addEventListener("resize", () => { clearTimeout(fitT); fitT = setTimeout(fitCopy, 150); });
  document.fonts?.ready.then(fitCopy);
  art.querySelectorAll(".prose img").forEach(img => !img.closest(".bookmark") && img.addEventListener("click", () => {
    const box = document.createElement("div"); box.className = "lightbox";
    box.innerHTML = `<img src="${img.src}" alt=""><p>${esc(img.alt || "")}　點一下關閉</p>`;
    box.onclick = () => box.remove(); document.body.append(box);
  }));
  mountChecklists(art, p.id);
  mountFillForm(art, p.id, { site: CFG.siteName });
  mountBlueprint(art);
  mountWho(art);
  mountCards(art);
  buildToc(art);
}

// 打勾清單：內文的「- [ ] 項目」變成整列可以點的清單。勾選只記在讀者自己的瀏覽器，不會傳出去
// （只在文章畫面加工，不改 md()，後台視覺編輯器轉回 Markdown 才不會跑掉）
function mountChecklists(art, postId) {
  const boxOf = li => li.querySelector(":scope > input[type=checkbox], :scope > p:first-child > input[type=checkbox]:first-child");
  const lists = [...art.querySelectorAll(".prose ul")].filter(ul => ul.children.length && [...ul.children].every(boxOf));
  const key = "eb-check:" + postId;
  let saved = {}; try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { }
  const save = () => { try { localStorage.setItem(key, JSON.stringify(saved)); } catch (e) { } };
  lists.forEach((ul, n) => {
    ul.classList.add("checklist");
    const foot = document.createElement("div"); foot.className = "ck-foot";
    foot.innerHTML = `<span class="ck-count" aria-live="polite"></span><button type="button" class="ck-reset">清除重勾</button>`;
    const rows = [...ul.children].map(li => {
      const box = boxOf(li); box.remove();
      const id = n + "|" + li.textContent.replace(/\s+/g, "");
      const label = document.createElement("label"), txt = document.createElement("span");
      txt.className = "ck-txt"; txt.append(...li.childNodes);
      box.disabled = false; box.checked = !!saved[id];
      label.append(box, txt); li.append(label);
      box.addEventListener("change", () => { if (box.checked) saved[id] = 1; else delete saved[id]; save(); sync(); });
      return { box, id };
    });
    const sync = () => {
      const done = rows.filter(r => r.box.checked).length;
      foot.querySelector(".ck-count").textContent = done === rows.length ? `✓ ${rows.length} 項全部完成` : `已勾 ${done}／${rows.length}`;
      foot.classList.toggle("done", done === rows.length);
      foot.querySelector(".ck-reset").hidden = !done;
    };
    foot.querySelector(".ck-reset").onclick = () => { rows.forEach(r => { r.box.checked = false; delete saved[r.id]; }); save(); sync(); };
    ul.after(foot); sync();
  });
}

// 左右滑動卡片：箭頭、第幾張／共幾張、滑到頭時箭頭變淡（寫法見 ui.js 的 md()）
function mountCards(art) {
  art.querySelectorAll(".cards").forEach(box => {
    const track = box.querySelector(".cards-track"), slides = [...track.children];
    const prev = box.querySelector(".cards-prev"), next = box.querySelector(".cards-next"), count = box.querySelector(".cards-count");
    const step = () => slides[0].getBoundingClientRect().width + parseFloat(getComputedStyle(track).columnGap || 12);
    const cur = () => Math.min(slides.length - 1, Math.round(track.scrollLeft / step()));
    const sync = () => {
      const i = cur();
      count.textContent = `${i + 1} / ${slides.length}`;
      prev.disabled = track.scrollLeft < 4;
      next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
    };
    prev.onclick = () => track.scrollBy({ left: -step(), behavior: "smooth" });
    next.onclick = () => track.scrollBy({ left: step(), behavior: "smooth" });
    track.addEventListener("scroll", sync, { passive: true });
    track.tabIndex = 0;
    track.addEventListener("keydown", e => { if (e.key === "ArrowRight") { e.preventDefault(); next.click(); } if (e.key === "ArrowLeft") { e.preventDefault(); prev.click(); } });
    sync();
  });
}

// 「是誰說的」小提示：滑鼠移上去、鍵盤聚焦、手機點一下，都會跳出簡介（寫法見 ui.js 的 md()）
let whoTip = null, whoOn = null;
function hideWho() { if (whoTip) whoTip.hidden = true; whoOn = null; }
function showWho(el) {
  if (!whoTip) {
    whoTip = document.createElement("div"); whoTip.className = "who-tip"; whoTip.setAttribute("role", "tooltip"); whoTip.hidden = true; document.body.append(whoTip);
    document.addEventListener("click", e => { if (!e.target.closest || !e.target.closest(".who")) hideWho(); });
    window.addEventListener("scroll", hideWho, { passive: true });
    document.addEventListener("keydown", e => { if (e.key === "Escape") hideWho(); });
  }
  whoOn = el;
  whoTip.replaceChildren(...(el.dataset.tip || "").split("§").map(t => { const p = document.createElement("p"); p.textContent = t.trim(); return p; }));
  whoTip.hidden = false;
  const r = el.getBoundingClientRect(), w = whoTip.offsetWidth, h = whoTip.offsetHeight, pad = 12;
  let left = Math.min(Math.max(pad, r.left + r.width / 2 - w / 2), innerWidth - w - pad);
  let top = r.top - h - 10; if (top < pad) top = r.bottom + 10;
  whoTip.style.left = left + "px"; whoTip.style.top = top + "px";
}
function mountWho(art) {
  // 手機（沒有滑鼠移上去）只靠「點一下顯示、再點一下收起」；電腦用滑鼠移上去或鍵盤聚焦
  const touch = () => matchMedia("(hover: none)").matches;
  art.querySelectorAll(".who").forEach(el => {
    el.addEventListener("mouseenter", () => { if (!touch()) showWho(el); });
    el.addEventListener("mouseleave", () => { if (!touch() && whoOn === el) hideWho(); });
    el.addEventListener("focus", () => { if (!touch()) showWho(el); });
    el.addEventListener("blur", () => { if (!touch() && whoOn === el) hideWho(); });
    el.addEventListener("click", () => { touch() && whoOn === el && !whoTip.hidden ? hideWho() : showWho(el); });
  });
}

// 右下角「大綱」按鈕：列出文章的大標、小標，點了直接跳過去
function buildToc(art) {
  document.querySelectorAll(".toc-fab, .toc-panel").forEach(e => e.remove());
  const hs = [...art.querySelectorAll(".prose h2, .prose h3")].filter(h => h.textContent.trim());
  if (hs.length < 2) return;
  hs.forEach((h, i) => { h.id = h.id || "sec-" + (i + 1); });
  const fab = document.createElement("button");
  fab.className = "toc-fab"; fab.type = "button"; fab.setAttribute("aria-label", "文章大綱"); fab.setAttribute("aria-expanded", "false");
  fab.innerHTML = `${ICON_TOC}<span class="toc-tip">文章大綱</span>`; fab.title = "文章大綱";
  const panel = document.createElement("nav");
  panel.className = "toc-panel"; panel.hidden = true; panel.setAttribute("aria-label", "文章大綱");
  panel.innerHTML = `<div class="toc-head"><b>文章大綱</b><button type="button" class="toc-x" aria-label="關閉">✕</button></div>
    <ol>${hs.map(h => `<li class="${h.tagName === "H3" ? "lv3" : ""}"><a href="#${h.id}">${esc(h.textContent.trim())}</a></li>`).join("")}</ol>`;
  document.body.append(panel, fab);
  const toggle = show => { panel.hidden = !show; fab.setAttribute("aria-expanded", String(show)); fab.classList.toggle("on", show); };
  fab.onclick = () => toggle(panel.hidden);
  panel.querySelector(".toc-x").onclick = () => toggle(false);
  panel.addEventListener("click", e => {
    const a = e.target.closest("a"); if (!a) return;
    e.preventDefault(); toggle(false);
    const t = document.getElementById(a.getAttribute("href").slice(1));
    window.scrollTo({ top: t.getBoundingClientRect().top + scrollY - 84, behavior: "smooth" });
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") toggle(false); });
  // 目前讀到哪一段，大綱裡就標亮
  const links = [...panel.querySelectorAll("a")];
  const io = new IntersectionObserver(es => es.forEach(en => {
    if (en.isIntersecting) links.forEach(l => l.classList.toggle("cur", l.getAttribute("href") === "#" + en.target.id));
  }), { rootMargin: "-80px 0px -70% 0px" });
  hs.forEach(h => io.observe(h));
  // 讀到最上面時先不顯示按鈕，往下捲才出現
  const vis = () => fab.classList.toggle("show", scrollY > 240);
  addEventListener("scroll", vis, { passive: true }); vis();
}
