// 登入後的歡迎流程：登記稱呼 → 比對 Notion 客戶名單 → VIP／人脈管理顧問的歡迎視窗（Edward 2026-12-02、12-08）
// 比對與寫入 Notion 由 Edward Google 帳號下的 Apps Script 處理（config.js?v=20261208193558 的 notionSync）；網站裡不放任何金鑰或客戶名單。
const CFG = window.BLOG_CONFIG || {};
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
let busy = false, latest = null, watching = false;
const AWAY = 30 * 60e3; // 離開超過 30 分鐘再回來，算一次新的登入

export async function mountOnboard(store, u, preview = "") {
  latest = u;
  if (/\/(login|preview)(\.html)?$/.test(location.pathname)) return;
  // 管理員用身分預覽看歡迎視窗：第一次切過去看「首次版」，再切一次看「歡迎回來」
  if (u?.isAdmin) {
    try {
      const last = sessionStorage.getItem("eb-welcome-preview") || "";
      if ((preview === "vip" || preview === "advisor") && last !== preview) {
        const seen = (sessionStorage.getItem("eb-welcome-seen") || "").split(",");
        vipWelcome("小明", { role: preview, first: !seen.includes(preview) });
        sessionStorage.setItem("eb-welcome-seen", [...new Set([...seen, preview])].join(","));
      }
      sessionStorage.setItem("eb-welcome-preview", preview);
    } catch (e) { }
    return;
  }
  if (!u) { try { Object.keys(localStorage).filter(k => k.startsWith("eb-seen:")).forEach(k => localStorage.removeItem(k)); } catch (e) { } return; } // 登出後再登入要重新歡迎
  if (busy) return;
  busy = true;
  try {
    const oldKey = "eb-vip-welcomed:" + u.uid; // 舊版看過 VIP 歡迎的人，不再當成第一次
    let nick = "", r = null;
    if (!u.nickname) {
      nick = await askNickname(u);
      if (nick) await store.setNickname(nick);
    }
    if (nick || u.emailVerified) r = await syncNotion(store, u, nick || u.nickname || "", !!nick);
    if (nick || (r && r.ok && r.verified && (r.vip !== u.approved || ("advisor" in r && r.advisor !== u.advisor)))) u = await store.refreshUser() || u;
    latest = u;
    if (!u.approved && u.emailVerified) watch(store);
    if (!u.approved) { set(oldKey, ""); if (u.welcomed) await store.setWelcomed(""); return; } // 之後再升級會重新歡迎一次
    const role = u.advisor ? "advisor" : "vip", seenKey = "eb-seen:" + u.uid;
    const [at, was] = (get(seenKey) || "").split("|");
    set(seenKey, Date.now() + "|" + role);
    if (was === role && Date.now() - Number(at) < AWAY) return; // 同一次逛網站，不重複跳
    const first = u.welcomed !== role && !(role === "vip" && (u.welcomed === "advisor" || get(oldKey)));
    if (u.welcomed !== role) await store.setWelcomed(role);
    vipWelcome(u.nickname || u.name, { role, first });
  } catch (e) { console.warn("歡迎流程：", e); }
  finally { busy = false; }
}

// 一般會員開著網頁時也持續檢查（切回分頁馬上查、停留時每 30 秒查一次，最多 5 分鐘），Edward 升級後不用重新整理
function watch(store) {
  if (watching || !CFG.notionSync) return;
  watching = true;
  let left = 10;
  const check = () => { if (document.visibilityState === "visible" && latest && !latest.approved && !latest.isAdmin) mountOnboard(store, latest); };
  const timer = setInterval(() => { if (document.visibilityState !== "visible") return; if (left-- <= 0) clearInterval(timer); else check(); }, 30000);
  document.addEventListener("visibilitychange", check);
}

// 每次打開網站都跟 Notion 對一次（Edward 在 Notion 改「Blog 身份」就生效）；一般會員隔 20 秒、VIP 隔 10 分鐘才再問
// 連結 Google 不會換 uid，ID token 裡的 Email 仍是原本那個，所以這支比對不用改。
async function syncNotion(store, u, nickname, force) {
  if (!CFG.notionSync) return null;
  const key = "eb-sync:" + u.uid;
  if (!force && Date.now() - Number(get(key) || 0) < (u.approved ? 6e5 : 2e4)) return null;
  const idToken = await store.getIdToken();
  if (!idToken) return null;
  // 用純文字送出，瀏覽器才不會先發 Apps Script 收不了的預檢請求
  const r = await (await fetch(CFG.notionSync, { method: "POST", body: JSON.stringify({ idToken, nickname }) })).json();
  if (r.ok && r.verified) set(key, String(Date.now()));
  return r;
}

function askNickname(u) {
  const skip = "eb-nick-later";
  try { if (sessionStorage.getItem(skip)) return Promise.resolve(""); } catch (e) { }
  return new Promise(done => {
    const d = document.createElement("dialog"); d.className = "pending-dlg nick-dlg";
    d.innerHTML = `<div style="font-size:40px">👋</div><h2>歡迎你</h2>
      <form method="dialog"><label for="nick">希望我怎麼稱呼你？</label>
      <input id="nick" maxlength="20" required autocomplete="nickname" placeholder="例如：小明、王大哥、Amy">
      ${u.emailVerified ? "" : `<p class="msgbox">📧 也請到 <b>${esc(u.email)}</b> 點驗證連結，<br>是客戶的話才能比對開通 VIP。</p>`}
      <p class="stamp">稱呼和 Email 只用於會員服務與聯絡。</p>
      <button class="btn" type="submit">就這樣叫我</button>
      <button class="nick-later" type="button">之後再說</button></form>`;
    const close = v => { d.close(); d.remove(); done(v); };
    d.querySelector("form").addEventListener("submit", e => { e.preventDefault(); const v = d.querySelector("#nick").value.trim(); if (v) close(v); });
    d.querySelector(".nick-later").onclick = () => { try { sessionStorage.setItem(skip, "1"); } catch (e) { } close(""); };
    d.addEventListener("cancel", e => e.preventDefault());
    document.body.append(d); d.showModal();
  });
}

// 歡迎視窗：A 燙金卡翻面、B 金粉飄落、C 絲絨幕簾（config.js?v=20261208193558 的 vipWelcome 選一款）
// role＝"vip" 或 "advisor"；first＝第一次拿到這個資格
export function vipWelcome(name, { role = "vip", first = false, style = CFG.vipWelcome || "a" } = {}) {
  document.querySelector("dialog.vipw")?.remove();
  const adv = role === "advisor";
  const d = document.createElement("dialog"); d.className = `vipw vipw-${style}${adv ? " vipw-adv" : ""}`;
  const dust = Array.from({ length: 36 }, (_, i) => `<i style="--x:${(i * 37) % 100}%;--d:${((i * 53) % 30) / 10}s;--s:${4 + (i * 7) % 7}px;--t:${3 + (i * 11) % 20 / 10}s"></i>`).join("");
  const line = first
    ? (adv ? "謝謝你願意把重要的人<br>介紹給我" : "專屬內容<br>從今天起為你打開")
    : (adv ? "很高興又見到你<br>我的合作夥伴" : "很高興又見到你<br>專屬內容都在這裡");
  d.innerHTML = `<div class="vipw-dust" aria-hidden="true">${dust}</div>
    <div class="vipw-curtain l" aria-hidden="true"></div><div class="vipw-curtain r" aria-hidden="true"></div>
    <div class="vipw-card" tabindex="-1" autofocus><div class="vipw-k">${adv ? "PARTNER ADVISOR" : "VIP MEMBER"}</div><div class="vipw-crown" aria-hidden="true">${adv ? "♛" : "✦"}</div>
      <h2>${first ? "歡迎成為<br>我的合作夥伴" : "歡迎回來"}</h2><p class="vipw-name">${esc(name)}</p>
      <p class="vipw-role"><small>尊榮資格</small><b>${adv ? "人脈管理顧問" : "VIP"}</b></p><p class="vipw-sub">${line}</p>
      <a class="vipw-go" href="${adv ? "advisor.html" : "member.html"}">${adv ? "進入顧問專區" : "進入 VIP 專區"}</a><button type="button" class="vipw-x">先逛逛</button></div>`;
  const close = () => { d.close(); d.remove(); };
  d.querySelector(".vipw-x").onclick = close;
  if (location.pathname.replace(/\.html$/, "").endsWith(adv ? "/advisor" : "/member")) d.querySelector(".vipw-go").onclick = e => { e.preventDefault(); close(); };
  d.addEventListener("close", () => d.remove());
  document.body.append(d); d.showModal();
}
