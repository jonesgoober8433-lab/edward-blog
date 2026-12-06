// 閱讀紀錄（給後台儀表板用）：一次造訪一筆，只記「哪篇、看幾秒、滑到幾 %、從哪來的類別、手機或電腦」。
// 不記姓名、帳號、IP、cookie；管理員自己、預覽、機器人都不計。寫入失敗一律靜默略過，不影響閱讀。
const OK_HOST = "jonesgoober8433-lab.github.io";
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|facebookexternalhit|preview/i;
const AI_HOSTS = [
  ["chatgpt", /(^|\.)(chatgpt\.com|chat\.openai\.com|openai\.com)$/],
  ["perplexity", /(^|\.)perplexity\.ai$/],
  ["gemini", /(^|\.)gemini\.google\.com$/],
  ["claude", /(^|\.)claude\.ai$/],
  ["copilot", /(^|\.)(copilot\.microsoft\.com|bing\.com\/chat)$/],
];
const SEARCH = /(^|\.)(google|bing|yahoo|duckduckgo|baidu|naver|ecosia|yandex)\.[a-z.]+$/;
const SOCIAL = /(^|\.)(facebook\.com|fb\.com|instagram\.com|threads\.net|threads\.com|line\.me|t\.co|x\.com|twitter\.com|youtube\.com|youtu\.be|linkedin\.com|lnkd\.in|reddit\.com)$/;

export function classify(host, utm) {
  host = (host || "").toLowerCase().replace(/^www\./, "");
  utm = (utm || "").toLowerCase();
  for (const [name, re] of AI_HOSTS) if (re.test(host) || utm === name || utm.includes(name)) return { src: "ai", ai: name };
  if (!host && !utm) return { src: "direct" };
  if (host === OK_HOST) return { src: "internal" };
  if (SEARCH.test(host)) return { src: "search" };
  if (SOCIAL.test(host)) return { src: "social" };
  return { src: "other" };
}

const day = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);   // 台灣時間
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");

// opts.art：文章區塊；opts.locked：這次看到的是 VIP 鎖頭畫面；opts.isAdmin()：現在是不是管理員（身分還沒確定回傳 undefined）
export function startPv(id, opts) {
  try {
    if (!id || location.hostname !== OK_HOST || navigator.webdriver || BOT.test(navigator.userAgent)) return;
    const cfg = window.BLOG_CONFIG && window.BLOG_CONFIG.firebase;
    if (!cfg || !cfg.projectId || !cfg.apiKey) return;
    const q = new URLSearchParams(location.search);
    // 來源：靜態頁轉址會用 r=<原來源網域> 帶過來，先用它，用完就從網址拿掉
    const hasR = q.has("r");
    const host = hasR ? q.get("r") : (() => { try { return new URL(document.referrer).host; } catch (e) { return ""; } })();
    if (hasR) { q.delete("r"); history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash); }
    const { src, ai } = classify(host, q.get("utm_source"));
    const dev = matchMedia("(max-width: 760px)").matches || /Mobi|Android|iPhone/i.test(navigator.userAgent) ? "m" : "d";
    const base = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/pv`;
    const vid = rid();
    let sec = 0, pct = 0, created = false, sent = { sec: -1, pct: -1 }, off = false;

    const calcPct = () => {
      const el = opts.art || document.body, r = el.getBoundingClientRect();
      const total = r.height || 1;
      const seen = Math.min(total, Math.max(0, window.innerHeight - r.top));
      pct = Math.max(pct, Math.min(100, Math.round(seen / total * 100)));
    };
    window.addEventListener("scroll", calcPct, { passive: true });
    calcPct();
    setInterval(() => { if (document.visibilityState === "visible" && sec < 1800) sec++; }, 1000);

    const send = () => {
      if (off) return;
      const admin = opts.isAdmin && opts.isAdmin();
      if (admin === undefined || admin === true) return;       // 身分還沒確定或是管理員：不記
      calcPct();
      if (sent.sec === sec && sent.pct === pct) return;
      sent = { sec, pct };
      const int = n => ({ integerValue: String(n) });
      const init = { keepalive: true, headers: { "Content-Type": "application/json" } };
      if (!created) {
        created = true;
        const f = { post: { stringValue: String(id).slice(0, 120) }, day: { stringValue: day() }, sec: int(sec), pct: int(pct), src: { stringValue: src }, dev: { stringValue: dev }, vip: { booleanValue: !!(opts.locked && opts.locked()) } };
        if (ai) f.ai = { stringValue: ai };
        fetch(`${base}?documentId=${vid}&key=${cfg.apiKey}`, { ...init, method: "POST", body: JSON.stringify({ fields: f }) })
          .then(r => { if (!r.ok) off = true; }).catch(() => { off = true; });
      } else {
        fetch(`${base}/${vid}?updateMask.fieldPaths=sec&updateMask.fieldPaths=pct&key=${cfg.apiKey}`, { ...init, method: "PATCH", body: JSON.stringify({ fields: { sec: int(sec), pct: int(pct) } }) }).catch(() => { });
      }
    };
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") send(); });
    addEventListener("pagehide", send);
    setTimeout(send, 10000);                       // 手機常常不會觸發離開事件，所以停留 10 秒先記一筆
    setInterval(send, 30000);                      // 之後每 30 秒補一次（沒變就不送）
  } catch (e) { /* 靜默 */ }
}
