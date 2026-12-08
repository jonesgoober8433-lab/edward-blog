// ============================================================
// Edward 的 Blog：網站設定（只要改這個檔）
// ------------------------------------------------------------
// firebase 留空（null）＝「示範模式」：資料只存在你這台電腦的瀏覽器，
//   適合先試用、看畫面。別人看不到你寫的文章。
// 填入 Firebase 設定＝「正式模式」：文章存在雲端，登入是真的帳號密碼，
//   會員專區由 Firebase 安全規則保護。設定步驟見 README.md。
// 注意：Firebase 網頁設定（apiKey 那串）本來就是公開的，可以放進 GitHub；
//   真正的保護靠 firestore.rules，不靠藏這串字。
// ============================================================
window.BLOG_CONFIG = {
  siteName: "Edward 的 Blog",
  // 預設配色（後台「網站配色」按鈕切換後，以後台設定為準）：navy 海軍藍＋金／burgundy 酒紅＋象牙金／slate 石板灰＋湖水綠／coffee 咖啡棕＋米色
  palette: "coffee",
  // 深色模式風格（讀者手機是深色時看到的樣子；後台可一鍵切換）：oled 純黑／charcoal 石墨灰／midnight 深夜藍
  darkStyle: "oled",
  tagline: "投資理財・退休傳承・社會保險，用白話把錢的事講清楚",
  author: "Edward",
  // 首頁三個入口：每個階段推薦哪幾篇（填文章網址 id= 後面那串；沒上線的會自動略過）
  stages: [
    { icon: "🌱", name: "剛出社會", ids: ["n-f96aa59472a0", "n-ec7cd08d0089", "n-f042c44cfa69", "n-da45a8525d5c", "q4-draft-pub-national-pension"] },
    { icon: "🏠", name: "成家買房", ids: ["q4-draft-pub-medical6", "n-d2949ecaf61e", "n-f042c44cfa69", "q4-2026-12-15-pub-mwlxdjjp", "q4-draft-pub-travel"] },
    { icon: "🌅", name: "退休傳承", ids: ["q4-2026-11-20-pub-mwlxdj5j", "q4-2026-12-22-pub-mwlxdjnq", "q4-2026-11-24-pub-mwlxdj8a", "q4-2026-12-01-pub-mwlxdjd4", "q4-2026-12-11-pub-mwlxdjir"] }
  ],
  authorTitle: "保經事業部負責人｜CFC 財務教練",
  // 每篇文章結尾的固定提醒（可自行修改文字）
  disclaimer: "本文為一般性的財務教育與資訊整理，不構成個別的投資、保險或稅務建議。實際做法請依個人狀況，並以各商品條款與官方公告為準。",
  // Google Analytics 4 評估 ID（本來就會公開在網頁裡）；留空＝不統計
  gaId: "G-JKVLCH8CC8",
  // 預約諮詢按鈕要連到哪裡（LINE、Google 表單等），留空就不顯示
  bookingUrl: "https://jonesgoober8433-lab.github.io/edward-consult/",
  bookingNote: "免費 15-20 分鐘財務現況評估",
  // 每日財經早報：這天（含）以前是「草稿」，要你在後台按發布才上線；之後每天 10:00 自動上線（09:00 產生候選，給 Edward 一小時勾選）
  briefDraftUntil: "2026-11-19",
  briefPublishTime: "10:00",
  // 會員功能開關：false＝先隱藏「會員專區」與註冊（Edward 2026-11-17：之後再想怎麼用）
  membersEnabled: true,
  // Google 登入按鈕：Firebase 主控台開啟 Google 登入後改成 true
  googleLogin: true,
  // 比對 Notion 客戶名單的 Apps Script 網址（部署後貼上）；留空＝只記稱呼、不比對
  notionSync: "https://script.google.com/macros/s/AKfycbwsPJFCZuvkjfO8uaEFGyzL9Ny4iWGPVZ5aW3n6cq_37ZSvtUBdwNMzhaev_Z_XrqXi/exec",
  // VIP 歡迎動畫款式："a" 燙金卡翻面、"b" 金粉飄落、"c" 絲絨幕簾
  vipWelcome: "b",
  // 有人申請會員時，送一份到 Edward 的 Google 表單（表單會寄 Email 通知他）。action 留空＝不通知
  memberNotifyForm: {
    action: "https://docs.google.com/forms/d/e/1FAIpQLScWWbukJRev4C688hqL0YU96qo9Hwg1YDoumC06eF05tdZeFA/formResponse",
    name: "entry.2095127874", email: "emailAddress", time: "entry.1696919882",
  },
  categories: ["投資理財", "保險規劃", "退休傳承", "社會保險", "時事觀點", "讀書心得", "新手入門", "生活財商"],

  firebase: {
    apiKey: "AIzaSyBlJfQlwau4m4kWpMzPiNYG2KYwQyGsUVU",
    authDomain: "edward-blog-a6317.firebaseapp.com",
    projectId: "edward-blog-a6317",
    appId: "1:256094084216:web:272e1c2a340f85398d218d",
  },
  // 正式模式範例（到 Firebase 主控台 → 專案設定 → 你的應用程式 複製）：
  // firebase: {
  //   apiKey: "....",
  //   authDomain: "xxx.firebaseapp.com",
  //   projectId: "xxx",
  //   appId: "...."
  // },
};

// 套用配色（網址加 ?palette=forest 可以臨時預覽別套）
(() => {
  let p = window.BLOG_CONFIG.palette || "navy";
  try { p = localStorage.getItem("eb-site-palette") || p; } catch (e) { }   // 後台切換過的配色（先用快取，避免閃一下）
  try { p = new URLSearchParams(location.search).get("palette") || p; } catch (e) { }
  document.documentElement.dataset.palette = p;
  // 黑暗／日光模式：沒手動選過就「自動跟讀者的手機／電腦設定」；按右上角按鈕選過就以他的選擇為準（只影響這個網站）
  const mq = window.matchMedia ? matchMedia("(prefers-color-scheme: dark)") : null;
  const sys = () => (mq && mq.matches ? "dark" : "light");
  let saved = null; try { saved = localStorage.getItem("eb-theme"); } catch (e) { }
  document.documentElement.dataset.theme = saved || sys();
  // 深色風格（後台可切換；網址 ?theme=dark&dark=oled 可臨時預覽）
  let dk = window.BLOG_CONFIG.darkStyle || "oled";
  try { dk = localStorage.getItem("eb-site-dark") || dk; } catch (e) { }
  try { const q = new URLSearchParams(location.search); dk = q.get("dark") || dk; if (q.get("theme")) document.documentElement.dataset.theme = q.get("theme"); } catch (e) { }
  document.documentElement.dataset.dark = dk;
  // 系統模式改變時（例如晚上自動變深色），沒手動選過的讀者即時跟著換
  mq && mq.addEventListener && mq.addEventListener("change", () => {
    let s = null; try { s = localStorage.getItem("eb-theme"); } catch (e) { }
    if (s) return;
    document.documentElement.dataset.theme = sys();
    window.dispatchEvent(new CustomEvent("eb-theme", { detail: sys() }));
  });
})();

// 預約按鈕點擊紀錄：預約頁跟 Blog 同一個網域，GA4 不會自動算成「外連點擊」，所以自己記。
document.addEventListener("click", e => {
  const a = e.target.closest && e.target.closest('a[href*="/edward-consult"]');
  if (a && window.gtag) gtag("event", "booking_click", { from_page: location.pathname });
}, true);

// 流量統計（GA4）：只在正式網址、讀者看的頁面啟用；後台與預覽頁不算。不傳姓名、Email 給 Google。
(() => {
  const id = window.BLOG_CONFIG.gaId;
  if (!id || location.hostname !== "jonesgoober8433-lab.github.io") return;
  if (/\/(admin|brief-admin|preview|themes|darkthemes)(\.html)?$/.test(location.pathname)) return;
  // gtag.js 一載入就會自己送出瀏覽紀錄，所以要等文章標題出現後才載入它。
  const start = () => {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { dataLayer.push(arguments); };
    gtag("js", new Date());
    gtag("config", id);
    const s = document.createElement("script");
    s.async = true; s.src = "https://www.googletagmanager.com/gtag/js?id=" + id;
    document.head.append(s);
  };
  if (/\/post(\.html)?$/.test(location.pathname)) {
    const first = document.title;
    let n = 0;
    const t = setInterval(() => {
      if (document.title !== first || ++n >= 40) { clearInterval(t); start(); }
    }, 200);
  } else start();
})();
