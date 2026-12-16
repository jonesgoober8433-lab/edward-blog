// 資料層：同一套功能，兩種存法
//   示範模式（config.firebase 為 null）→ 存在瀏覽器 localStorage
//   正式模式（有填 Firebase 設定）     → Firebase 登入＋Firestore 資料庫
// 頁面只呼叫這裡的函式，不用管資料實際放哪。
// 正式模式另外把「公開已上線清單」寫進 eb-public-posts-v1（見 postcache.js）。
// 草稿、排程、文章內文不會進那個快取，避免共用裝置把管理員畫面漏給下一個人。

import { fetchPublicPosts, fetchPublicPost, readPublicCache, writePublicCache } from "./postcache.js?v=20261216171841";

const CFG = window.BLOG_CONFIG || {};
export const MODE = CFG.firebase ? "firebase" : "demo";

export function sortPosts(list) {
  return [...list].sort((a, b) =>
    (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) ||
    (a.order ?? 1e9) - (b.order ?? 1e9) ||
    (b.publishedAt || b.createdAt || 0) - (a.publishedAt || a.createdAt || 0));
}

// 已發布、而且發布時間已到（publishedAt 在未來＝排程中）
export const isLive = (p, now = Date.now()) => p.status === "published" && (!p.publishedAt || p.publishedAt <= now);

export function newId(title = "") {
  const base = title.trim().toLowerCase().replace(/[^a-z0-9一-鿿]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  return (base || "post") + "-" + Date.now().toString(36);
}

const META_KEYS = ["title", "summary", "cover", "category", "tags", "visibility", "status", "pinned", "order", "createdAt", "updatedAt", "publishedAt", "optRev"];
function pick(o, keys) { const r = {}; keys.forEach(k => { if (o[k] !== undefined) r[k] = o[k]; }); return r; }

// ------------------------------------------------------------------
// 示範模式
// ------------------------------------------------------------------
function demoStore() {
  const KEY = "edward-blog-demo-v1";
  const listeners = new Set();
  let db;
  const load = () => { try { db = JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { db = null; } if (!db) db = seed(); };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { alert("瀏覽器無法儲存（可能是無痕模式）"); } };
  load();

  async function hash(s) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("edward-blog:" + s));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  const me = () => { const u = db.users.find(u => u.uid === db.session); return u ? { avatar: u.avatar || "", nickname: u.nickname || "", uid: u.uid, email: u.email, name: u.name, isAdmin: u.role === "admin", joinedAt: u.joinedAt, status: u.role === "admin" ? "approved" : (u.status || "pending"), approved: u.role === "admin" || u.status === "approved", advisor: u.role === "admin" || (u.status === "approved" && !!u.advisor), welcomed: u.welcomed || "", providers: u.google ? ["password", "google.com"] : ["password"], googleEmail: u.googleEmail || "" } : null; };
  const emit = () => listeners.forEach(fn => fn(me()));

  return {
    onAuth(fn) { listeners.add(fn); setTimeout(() => fn(me()), 0); return () => listeners.delete(fn); },
    startFirebase() {},
    afterFirebase(fn) { fn(); },
    async getPublicPost(id) { return this.getPost(id); },
    current: me,
    async signUp(email, password, name) {
      email = email.trim().toLowerCase();
      if (password.length < 6) throw new Error("密碼至少 6 個字");
      if (db.users.some(u => u.email === email)) throw new Error("這個 Email 已經註冊過了");
      const role = db.users.some(u => u.role === "admin") ? "member" : "admin"; // 示範模式：第一個註冊的人是管理員
      db.users.push({ uid: "u" + Date.now().toString(36), email, name: name || email.split("@")[0], role, pw: await hash(password), joinedAt: Date.now(), status: role === "admin" ? "approved" : "pending" });
      db.session = db.users.at(-1).uid; save(); emit(); return me();
    },
    async signIn(email, password) {
      const u = db.users.find(u => u.email === email.trim().toLowerCase());
      if (!u || u.pw !== await hash(password)) throw new Error("Email 或密碼不對");
      db.session = u.uid; save(); emit(); return me();
    },
    async signOut() { db.session = null; save(); emit(); },
    async resetPassword() { throw new Error("示範模式沒有寄信功能；正式模式會寄重設密碼信"); },
    async resendVerification() { },
    async signInGoogle() { throw new Error("示範模式沒有 Google 登入"); },
    async linkGoogle() { throw new Error("示範模式沒有 Google 登入"); },
    async unlinkGoogle() { throw new Error("示範模式沒有 Google 登入"); },
    async getReads() { const u = me(); return (u && db.reads?.[u.uid]) || {}; },
    async markRead(id) {
      const u = me(); if (!u || !id || typeof viewAs === "function" && viewAs()) return;
      db.reads ||= {}; db.reads[u.uid] ||= {};
      if (!db.reads[u.uid][id]) { db.reads[u.uid][id] = Date.now(); save(); }
    },
    async setNickname(nickname) { const u = db.users.find(u => u.uid === db.session); if (u) { u.nickname = nickname; save(); } },
    async setWelcomed(role) { const u = db.users.find(u => u.uid === db.session); if (u) { u.welcomed = role; save(); } },
    async getIdToken() { return ""; },
    async setAvatar(avatar) { const u = db.users.find(u => u.uid === db.session); if (u) { u.avatar = avatar; save(); } },
    async refreshUser() { emit(); return me(); },
    async listPosts({ all = false } = {}) {
      const u = me();
      const now = Date.now();
      return sortPosts(db.posts.filter(p => all && u?.isAdmin ? true : isLive(p, now)).map(p => pick(p, ["id", ...META_KEYS])));
    },
    async getPost(id) {
      const p = db.posts.find(p => p.id === id); if (!p) return null;
      const u = me();
      if (!isLive(p) && !u?.isAdmin) return null;
      const locked = p.visibility === "members" && !(u?.approved || u?.isAdmin);
      return { ...p, body: locked ? null : p.body, locked };
    },
    async searchText(id) { const p = db.posts.find(p => p.id === id); return p && (p.visibility === "public" || me()) ? p.body : ""; },
    async savePost(post) {
      if (!me()?.isAdmin) throw new Error("只有管理員可以發文");
      const i = db.posts.findIndex(p => p.id === post.id);
      if (i >= 0) db.posts[i] = post; else db.posts.push(post);
      save(); return post;
    },
    async deletePost(id) { db.posts = db.posts.filter(p => p.id !== id); save(); },
    async reorder(ids) { ids.forEach((id, i) => { const p = db.posts.find(p => p.id === id); if (p) p.order = i; }); save(); },
    async listTemplates() { return [...db.templates].sort((a, b) => b.updatedAt - a.updatedAt); },
    async saveTemplate(t) { const i = db.templates.findIndex(x => x.id === t.id); if (i >= 0) db.templates[i] = t; else db.templates.push(t); save(); return t; },
    async deleteTemplate(id) { db.templates = db.templates.filter(t => t.id !== id); save(); },
    async exists(id) { return db.posts.some(p => p.id === id); },
    async getSettings() { return db.settings || {}; },
    async getDoc(col, id) { return (db.docs?.[col] || {})[id] || null; },
    async setDoc(col, id, data) { db.docs ||= {}; db.docs[col] ||= {}; db.docs[col][id] = data; save(); },
    async deleteDoc(col, id) { if (db.docs?.[col]) delete db.docs[col][id]; save(); },
    async listDocs(col) { return Object.entries(db.docs?.[col] || {}).map(([id, d]) => ({ id, ...d })); },
    async saveSettings(s) { db.settings = { ...(db.settings || {}), ...s }; save(); },
    async listMembers() { return db.users.filter(u => u.role !== "admin").map(u => ({ uid: u.uid, email: u.email, name: u.name, role: u.role, requestedAt: u.joinedAt, status: u.status || "pending", decidedAt: u.decidedAt, notionSynced: !!u.notionSynced })); },
    async decideMember(uid, status) { const u = db.users.find(x => x.uid === uid); if (u) { u.status = status; if (status !== "approved") u.advisor = false; u.decidedAt = Date.now(); save(); } },
    async resetDemo() { localStorage.removeItem(KEY); try { localStorage.removeItem(KEY + "-media"); } catch (e) { } load(); emit(); },
    // 照片庫（示範模式：存在瀏覽器）
    async listMedia() { return [...(db.media || [])].sort((a, b) => b.createdAt - a.createdAt); },
    async getMediaData(id) { try { return (JSON.parse(localStorage.getItem(KEY + "-media") || "{}"))[id] || null; } catch (e) { return null; } },
    async saveMedia(meta, data) {
      let all = {}; try { all = JSON.parse(localStorage.getItem(KEY + "-media") || "{}"); } catch (e) { }
      all[meta.id] = data;
      try { localStorage.setItem(KEY + "-media", JSON.stringify(all)); } catch (e) { throw new Error("示範模式的瀏覽器空間滿了"); }
      db.media = [...(db.media || []).filter(m => m.id !== meta.id), meta]; save(); return meta;
    },
    async deleteMedia(id) {
      let all = {}; try { all = JSON.parse(localStorage.getItem(KEY + "-media") || "{}"); } catch (e) { }
      delete all[id]; try { localStorage.setItem(KEY + "-media", JSON.stringify(all)); } catch (e) { }
      db.media = (db.media || []).filter(m => m.id !== id); save();
    },
  };
}

function seed() {
  const now = Date.now(), day = 864e5;
  return {
    session: null, users: [],
    posts: [
      { id: "welcome", title: "歡迎來到 Edward 的 Blog", summary: "這裡會用白話整理投資理財、退休傳承和社會保險的觀念。這是一篇示範文章，登入後台就能修改或刪除。", cover: "", category: "生活財商", tags: ["公告"], visibility: "public", status: "published", pinned: true, order: 0, createdAt: now - 3 * day, updatedAt: now - day, publishedAt: now - 3 * day,
        body: "## 為什麼要寫這個 Blog？\n\n錢的事情，常常不是不懂，是**沒人用白話講**。\n\n這裡會分三區：\n\n1. **防禦區**：保險、現金流，先把底盤穩住\n2. **系統區**：指數化投資、資產配置，讓錢自己長大\n3. **攻擊區**：進階策略，給想再往前一步的人\n\n> 有問題，歡迎預約諮詢。" },
      { id: "labor-insurance-101", title: "勞保年金到底領不領得到？三個數字先看懂", summary: "勞保會不會倒？其實先看懂投保薪資、年資、請領年齡這三個數字，就知道自己大概能領多少。（示範文章）", cover: "", category: "社會保險", tags: ["勞保", "退休"], visibility: "public", status: "published", pinned: false, order: 1, createdAt: now - 2 * day, updatedAt: now - 2 * day, publishedAt: now - 2 * day,
        body: "## 先講結論\n\n勞保年金看三件事：**平均投保薪資 × 年資 × 1.55%**。\n\n（示範內容，數字以勞保局最新公告為準）" },
      { id: "members-only-demo", title: "【會員限定】一張表檢查你家的保單有沒有漏洞", summary: "會員專屬的保單健檢表。登入會員就能看到全文。（示範文章）", cover: "", category: "保險規劃", tags: ["保單健檢", "會員限定"], visibility: "members", status: "published", pinned: false, order: 2, createdAt: now - day, updatedAt: now - day, publishedAt: now - day,
        body: "## 保單健檢三步驟\n\n1. 列出全家所有保單\n2. 對照「死亡、失能、醫療、長照」四格\n3. 空格就是漏洞\n\n（示範內容）" },
    ],
    templates: [],
  };
}

// ------------------------------------------------------------------
// 正式模式（Firebase）
// ------------------------------------------------------------------
async function firebaseStore() {
  const V = "10.12.2";
  // 三個套件一起抓。以前是一個等一個，手機上文章清單會多等好幾秒。
  const [appM, authM, fs] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`),
  ]);
  const app = appM.initializeApp(CFG.firebase);
  const auth = authM.getAuth(app);
  auth.languageCode = "zh-TW";   // Firebase 寄的驗證信、重設密碼信用中文
  const db = fs.getFirestore(app);
  let user = null;
  const listeners = new Set();
  let ready;
  const readyP = new Promise(r => (ready = r));

  async function toUser(u) {
    if (!u) return null;
    let isAdmin = false, m = null;
    try { const r = await fs.getDoc(fs.doc(db, "roles", u.uid)); isAdmin = !!(r.exists() && r.data().admin); } catch (e) { }
    if (!isAdmin) try {
      const ref = fs.doc(db, "members", u.uid), r = await fs.getDoc(ref);
      m = r.exists() ? r.data() : null;
      // Google 登入有時視窗回不來，帳號建了、會員資料沒建：後台看不到、VIP 也比對不到。下次打開網站就補建。
      // 只補 Google 帳號；Email 註冊由 signUp 自己建（那邊才有填的全名）
      const ids = (u.providerData || []).map(p => p.providerId);
      if (!m && ids.includes("google.com") && !ids.includes("password")) {
        const data = { email: u.email, name: u.displayName || "", requestedAt: Date.now(), status: "pending", approved: false, emailVerified: false, via: "google" };
        await fs.setDoc(ref, data); m = data;
      }
    } catch (e) { }
    // 管理員沒有會員資料，頭貼另外放在 settings（放進 members 會混進後台會員名單）
    else try { const r = await fs.getDoc(fs.doc(db, "settings", "avatar-" + u.uid)); m = r.exists() ? r.data() : null; } catch (e) { }
    // 客戶點過驗證信後，下次登入時把「已驗證」記到會員資料（Edward 後台看得到）
    if (!isAdmin && m && !m.emailVerified) {
      try { await u.reload(); } catch (e) { }
      if (u.emailVerified) { try { await fs.updateDoc(fs.doc(db, "members", u.uid), { emailVerified: true }); m.emailVerified = true; } catch (e) { } }
    }
    const status = isAdmin ? "approved" : (m?.status || "pending");
    const providers = (u.providerData || []).map(p => p.providerId);
    const google = (u.providerData || []).find(p => p.providerId === "google.com");
    return { uid: u.uid, email: u.email, nickname: m?.nickname || "", avatar: String(m?.avatar || "").startsWith("data:image/jpeg;base64,") ? m.avatar : "", avatarAt: m?.avatarAt || 0, name: m?.name || u.displayName || (u.email || "").split("@")[0], isAdmin, status, approved: isAdmin || status === "approved", advisor: isAdmin || (status === "approved" && m?.advisor === true), welcomed: m?.welcomed || "", emailVerified: isAdmin || !!u.emailVerified, providers, googleEmail: google?.email || "" };
  }
  // 登入狀態確定後只通知一次。以前 ready() 跟 forEach 各叫一次，文章頁會把同一篇抓兩遍。
  let authGen = 0, authSettled = false, lastAuthKey;
  const authKey = u => u ? [u.uid, u.isAdmin ? 1 : 0, u.approved ? 1 : 0, u.advisor ? 1 : 0, u.status || "", u.emailVerified ? 1 : 0, u.nickname || "", u.avatarAt || 0, (u.providers || []).join(","), u.googleEmail || ""].join("|") : "";
  function emitAuth() {
    const key = authKey(user);
    if (authSettled && key === lastAuthKey) return;
    authSettled = true;
    lastAuthKey = key;
    listeners.forEach(fn => fn(user));
  }
  authM.onAuthStateChanged(auth, async raw => {
    const my = ++authGen;
    const next = await toUser(raw);
    if (my !== authGen) return;
    user = next;
    ready();
    emitAuth();
  });

  const err = e => {
    const m = { "auth/popup-closed-by-user": "Google 登入視窗關掉了，再按一次就可以", "auth/cancelled-popup-request": "Google 登入視窗關掉了，再按一次就可以", "auth/popup-blocked": "瀏覽器擋住了登入視窗，請允許彈出視窗後再按一次", "auth/operation-not-allowed": "Google 登入還沒開啟，請先用 Email 登入", "auth/unauthorized-domain": "Google 登入還沒設定好，請先用 Email 登入", "auth/invalid-credential": "Email 或密碼不對", "auth/wrong-password": "Email 或密碼不對", "auth/user-not-found": "Email 或密碼不對", "auth/email-already-in-use": "這個 Email 已經註冊過了", "auth/account-exists-with-different-credential": "這個 Email 已經用密碼註冊過了。請先用 Email 登入，再到會員頁按「連結 Google 帳號」，兩個方式會進入同一個帳號。", "auth/credential-already-in-use": "這個 Google 帳號已經屬於另一位會員，不能再連結。", "auth/weak-password": "密碼至少 6 個字", "auth/invalid-email": "Email 格式不對", "auth/too-many-requests": "嘗試太多次，請稍後再試", "permission-denied": "沒有權限" };
    return new Error(m[e.code] || e.message);
  };

  return {
    onAuth(fn) {
      listeners.add(fn);
      if (authSettled) fn(user); // 已經知道是誰才立刻回；否則等上面那一次 emitAuth
      return () => listeners.delete(fn);
    },
    current: () => user,
    async signUp(email, password, name) {
      try {
        const c = await authM.createUserWithEmailAndPassword(auth, email.trim(), password);
        if (name) await authM.updateProfile(c.user, { displayName: name });
        // 會員申請：狀態「等候授權」，只有 Edward（管理員）能改成核准
        await fs.setDoc(fs.doc(db, "members", c.user.uid), { email: c.user.email, name: name || "", requestedAt: Date.now(), status: "pending", approved: false, emailVerified: false });
        // 寄「驗證 Email」信：確認信箱是真的、而且是他本人的
        try { await authM.sendEmailVerification(c.user, { url: location.origin + location.pathname.replace(/[^/]*$/, "") + "member.html" }); } catch (e) { }
        user = await toUser(c.user); emitAuth(); return user;
      } catch (e) { throw err(e); }
    },
    async signIn(email, password) {
      try { const c = await authM.signInWithEmailAndPassword(auth, email.trim(), password); user = await toUser(c.user); return user; } catch (e) { throw err(e); }
    },
    async signOut() { await authM.signOut(auth); },
    // Google 登入＝註冊：第一次進來幫他建一筆會員資料（一般會員），是不是 VIP 之後由比對或後台決定
    async signInGoogle() {
      try {
        const provider = new authM.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: "select_account" });
        const c = await authM.signInWithPopup(auth, provider);
        const isNew = !!authM.getAdditionalUserInfo(c)?.isNewUser;
        const first = await toUser(c.user);
        if (!first.isAdmin) {
          const ref = fs.doc(db, "members", c.user.uid);
          if (!(await fs.getDoc(ref)).exists()) await fs.setDoc(ref, { email: c.user.email, name: c.user.displayName || "", requestedAt: Date.now(), status: "pending", approved: false, emailVerified: false, via: "google" });
        }
        user = await toUser(c.user); emitAuth(); return { ...user, isNew };
      } catch (e) { throw err(e); }
    },
    // 已用 Email 註冊的人，把 Google 接到同一個 uid。會員資料、VIP、Notion 比對都還是這個人。
    async linkGoogle() {
      const raw = auth.currentUser; if (!raw) throw new Error("請先登入");
      if ((raw.providerData || []).some(p => p.providerId === "google.com")) throw new Error("已經連結過 Google 了");
      const provider = new authM.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      try {
        const c = await authM.linkWithPopup(raw, provider);
        user = await toUser(c.user); emitAuth(); return user;
      } catch (e) { throw err(e); }
    },
    async unlinkGoogle() {
      const raw = auth.currentUser; if (!raw) throw new Error("請先登入");
      const ids = (raw.providerData || []).map(p => p.providerId);
      if (!ids.includes("google.com")) return user;
      if (ids.length < 2) throw new Error("至少要留一種登入方式，不能解除最後一個");
      try { await authM.unlink(raw, "google.com"); user = await toUser(auth.currentUser); emitAuth(); return user; }
      catch (e) { throw err(e); }
    },
    async getReads() {
      const raw = auth.currentUser; if (!raw) return {};
      try {
        const s = await fs.getDoc(fs.doc(db, "reads", raw.uid));
        const posts = s.exists() ? s.data().posts : null;
        return posts && typeof posts === "object" ? posts : {};
      } catch (e) { return {}; }
    },
    async markRead(id) {
      const raw = auth.currentUser; if (!raw || !id || /[./]/.test(id) || viewAs()) return;
      const ref = fs.doc(db, "reads", raw.uid), ts = Date.now();
      try { await fs.updateDoc(ref, { [`posts.${id}`]: ts }); }
      catch (e) {
        if (e.code !== "not-found") return;
        try { await fs.setDoc(ref, { posts: { [id]: ts } }); } catch (e2) { }
      }
    },
    async setNickname(nickname) {
      const raw = auth.currentUser; if (!raw) return;
      const ref = fs.doc(db, "members", raw.uid);
      try {
        if ((await fs.getDoc(ref)).exists()) await fs.updateDoc(ref, { nickname });
        else await fs.setDoc(ref, { email: raw.email, name: raw.displayName || "", nickname, requestedAt: Date.now(), status: "pending", approved: false, emailVerified: false });
      } catch (e) { throw err(e); }
    },
    // 記住歡迎過哪一種資格（換裝置也不會又當成第一次）
    async setWelcomed(role) {
      const raw = auth.currentUser; if (!raw) return;
      try { await fs.updateDoc(fs.doc(db, "members", raw.uid), { welcomed: role }); if (user) user.welcomed = role; } catch (e) { }
    },
    async getIdToken() { return auth.currentUser ? auth.currentUser.getIdToken(true) : ""; },
    async setAvatar(avatar) {
      const raw = auth.currentUser; if (!raw) return;
      const data = { avatar, avatarAt: Date.now() };
      try {
        if (user?.isAdmin) await fs.setDoc(fs.doc(db, "settings", "avatar-" + raw.uid), data);
        else await fs.updateDoc(fs.doc(db, "members", raw.uid), data);
      } catch (e) { throw err(e); }
    },
    async refreshUser() { user = await toUser(auth.currentUser); emitAuth(); return user; },
    async resetPassword(email) { try { await authM.sendPasswordResetEmail(auth, email.trim()); } catch (e) { throw err(e); } },
    async resendVerification() { if (auth.currentUser) await authM.sendEmailVerification(auth.currentUser); },
    async listPosts({ all = false } = {}) {
      // 公開清單不等角色文件（roles／members）。只有後台 all 才要先確認是管理員。
      if (all) await readyP;
      const col = fs.collection(db, "posts");
      const asAdmin = all && !!user?.isAdmin;
      const q = asAdmin ? col : fs.query(col, fs.where("status", "==", "published"));
      const snap = await fs.getDocs(q), now = Date.now();
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      // 快取只留公開已上線的；管理員這次就算把草稿一起抓回來，也不會寫進公開快取。
      const live = writePublicCache(list, now);
      return asAdmin ? sortPosts(list) : live;
    },
    async getPost(id) {
      await readyP;
      let meta;
      try { const m = await fs.getDoc(fs.doc(db, "posts", id)); if (!m.exists()) return null; meta = { id, ...m.data() }; } catch (e) { return null; }
      if (!isLive(meta) && !user?.isAdmin) return null;
      try { const b = await fs.getDoc(fs.doc(db, "bodies", id)); return { ...meta, body: b.exists() ? b.data().body : "", locked: false }; }
      catch (e) { return { ...meta, body: null, locked: true }; }
    },
    async searchText() { return ""; }, // 正式模式只搜標題、摘要、分類、標籤（省流量）
    async savePost(post) {
      try {
        const batch = fs.writeBatch(db);
        batch.set(fs.doc(db, "posts", post.id), pick(post, META_KEYS));
        batch.set(fs.doc(db, "bodies", post.id), { body: post.body || "", visibility: post.visibility, status: post.status, publishedAt: post.publishedAt || 0 });
        await batch.commit();
        // 用整篇（含內文）更新公開快取也沒關係：writePublicCache 會拿掉 body，草稿也不會留下。
        syncPublicCache(cached => [...cached.filter(p => p.id !== post.id), post]);
        return post;
      } catch (e) { throw err(e); }
    },
    async deletePost(id) {
      const b = fs.writeBatch(db); b.delete(fs.doc(db, "posts", id)); b.delete(fs.doc(db, "bodies", id)); await b.commit();
      syncPublicCache(cached => cached.filter(p => p.id !== id));
    },
    async reorder(ids) {
      const b = fs.writeBatch(db); ids.forEach((id, i) => b.update(fs.doc(db, "posts", id), { order: i })); await b.commit();
      const rank = new Map(ids.map((id, i) => [id, i]));
      syncPublicCache(cached => cached.map(p => rank.has(p.id) ? { ...p, order: rank.get(p.id) } : p));
    },
    async listTemplates() { const s = await fs.getDocs(fs.collection(db, "templates")); return s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.updatedAt - a.updatedAt); },
    async saveTemplate(t) { const { id, ...rest } = t; await fs.setDoc(fs.doc(db, "templates", id), rest); return t; },
    async deleteTemplate(id) { await fs.deleteDoc(fs.doc(db, "templates", id)); },
    async exists(id) { try { return (await fs.getDoc(fs.doc(db, "posts", id))).exists(); } catch (e) { return false; } },
    async getDoc(col, id) { try { const s = await fs.getDoc(fs.doc(db, col, id)); return s.exists() ? s.data() : null; } catch (e) { return null; } },
    async setDoc(col, id, data) { try { await fs.setDoc(fs.doc(db, col, id), data); } catch (e) { throw err(e); } },
    async deleteDoc(col, id) { await fs.deleteDoc(fs.doc(db, col, id)); },
    async listDocs(col) { const s = await fs.getDocs(fs.collection(db, col)); return s.docs.map(d => ({ id: d.id, ...d.data() })); },
    async getSettings() { try { const s = await fs.getDoc(fs.doc(db, "settings", "site")); return s.exists() ? s.data() : {}; } catch (e) { return {}; } },
    async saveSettings(s) { try { await fs.setDoc(fs.doc(db, "settings", "site"), s, { merge: true }); } catch (e) { throw err(e); } },
    async listMembers() { const s = await fs.getDocs(fs.collection(db, "members")); return s.docs.map(d => ({ uid: d.id, role: "member", ...d.data() })).sort((a, b) => (b.requestedAt || 0) - (a.requestedAt || 0)); },
    async decideMember(uid, status) { try { await fs.updateDoc(fs.doc(db, "members", uid), { status, approved: status === "approved", decidedAt: Date.now(), ...(status === "approved" ? {} : { advisor: false }) }); } catch (e) { throw err(e); } },
    async resetDemo() { },
    // 照片庫（正式模式）：media＝縮圖與資訊（列表用）、mediaData＝壓縮後的原圖
    async listMedia() { const s = await fs.getDocs(fs.collection(db, "media")); return s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.createdAt - a.createdAt); },
    async getMediaData(id) { try { const s = await fs.getDoc(fs.doc(db, "mediaData", id)); return s.exists() ? s.data().data : null; } catch (e) { return null; } },
    async saveMedia(meta, data) {
      try { const { id, ...rest } = meta; const b = fs.writeBatch(db); b.set(fs.doc(db, "media", id), rest); b.set(fs.doc(db, "mediaData", id), { data }); await b.commit(); return meta; }
      catch (e) { throw err(e); }
    },
    async deleteMedia(id) { const b = fs.writeBatch(db); b.delete(fs.doc(db, "media", id)); b.delete(fs.doc(db, "mediaData", id)); await b.commit(); },
  };
}

// 還沒有公開清單快取時不要用單篇去蓋（否則首頁會暫時只剩這一篇）。
function syncPublicCache(mutator) {
  const cached = readPublicCache();
  if (!cached) return;
  writePublicCache(mutator(cached));
}

// 不要用頂層 await：否則首頁整個模組（連同快取先畫）都要等 Firebase SDK 下載完。
// 文章頁、早報頁會設 __ebDeferFirebase：先把公開內容的請求送出，再下載 SDK，避免手機頻寬被 SDK 佔滿。
let _fbReal = null, _fbErr = null, _fbBoot = null;
const deferFirebase = MODE === "firebase" && typeof window !== "undefined" && !!window.__ebDeferFirebase;
const afterFirebaseCbs = [];
function bootFirebase() {
  if (!_fbBoot) _fbBoot = firebaseStore().then(s => { _fbReal = s; }, e => { _fbErr = e; });
  return _fbBoot;
}
async function fbReady() {
  await bootFirebase();
  if (_fbErr) throw _fbErr;
  return _fbReal;
}
if (MODE === "firebase" && !deferFirebase) bootFirebase();
const FB_METHODS = ["signInGoogle", "linkGoogle", "unlinkGoogle", "getReads", "markRead", "setNickname", "setAvatar", "setWelcomed", "getIdToken", "refreshUser", "signUp", "signIn", "signOut", "resetPassword", "resendVerification", "getPost", "searchText", "savePost", "deletePost", "reorder", "listTemplates", "saveTemplate", "deleteTemplate", "exists", "getDoc", "setDoc", "deleteDoc", "listDocs", "getSettings", "saveSettings", "listMembers", "decideMember", "resetDemo", "listMedia", "getMediaData", "saveMedia", "deleteMedia"];
function firebaseFacade() {
  const queued = [];
  const call = name => async (...args) => (await fbReady())[name](...args);
  function armAuth(fn, alive) {
    let off = () => {};
    const run = () => { if (alive() && _fbReal) off = _fbReal.onAuth(fn); };
    if (_fbReal) run();
    else bootFirebase().then(() => { if (_fbErr) return; run(); });
    return () => { off(); };
  }
  const api = {
    onAuth(fn) {
      let dead = false;
      const alive = () => !dead;
      let cancel = () => {};
      const queueOrArm = () => { cancel = armAuth(fn, alive); };
      if (_fbBoot || !deferFirebase) queueOrArm();
      else queued.push(queueOrArm);
      return () => { dead = true; cancel(); const i = queued.indexOf(queueOrArm); if (i >= 0) queued.splice(i, 1); };
    },
    // 文章頁／早報頁在公開請求送出後才呼叫，登入狀態與配色這時才開始抓。
    startFirebase() {
      const p = bootFirebase();
      queued.splice(0).forEach(fn => fn());
      afterFirebaseCbs.splice(0).forEach(fn => fn());
      return p;
    },
    afterFirebase(fn) { if (_fbBoot) fn(); else afterFirebaseCbs.push(fn); },
    current() { return _fbReal ? _fbReal.current() : null; },
    // 不帶登入、不等 SDK。失敗就丟回去，讓頁面決定要不要改走登入後的 getPost。
    async getPublicPost(id) { return fetchPublicPost(id, CFG); },
    // 首頁、文章頁、會員頁的公開清單：不走 SDK、也不等登入。REST 失敗才退回 SDK。
    async listPosts(opts = {}) {
      if (opts && opts.all) return (await fbReady()).listPosts(opts);
      try { return writePublicCache(await fetchPublicPosts(CFG)); }
      catch (e) { return (await fbReady()).listPosts({}); }
    },
  };
  for (const name of FB_METHODS) api[name] = call(name);
  return api;
}
export const store = MODE === "firebase" ? firebaseFacade() : demoStore();
// ------------------------------------------------------------------
// 身分預覽（只給管理員）：換成 VIP／一般會員／訪客看讀者畫面。
// 只換畫面，實際登入的帳號和資料庫權限都不變；只記在這個分頁，關掉就恢復。
// ------------------------------------------------------------------
const VIEW_KEY = "eb-view-as";
export const VIEWS = [["", "管理員（原本）"], ["advisor", "人脈管理顧問"], ["vip", "VIP 客戶"], ["member", "一般會員"], ["guest", "訪客（沒登入）"]];
// 後台類頁面永遠用真的身分，才不會把自己鎖在外面
export const isBackstage = typeof location !== "undefined" && /\/(admin|brief-admin|notify|preview)(\.html)?$/.test(location.pathname);
export function viewAs() {
  if (isBackstage) return "";
  try { const v = sessionStorage.getItem(VIEW_KEY) || ""; return VIEWS.some(([k]) => k === v) ? v : ""; } catch (e) { return ""; }
}
export function setViewAs(v) { try { v ? sessionStorage.setItem(VIEW_KEY, v) : sessionStorage.removeItem(VIEW_KEY); } catch (e) { } }
function asViewer(u) {
  const v = viewAs();
  if (!v || !u?.isAdmin) return u;
  if (v === "guest") return null;
  const vip = v === "vip" || v === "advisor";
  return { ...u, nickname: "小明", name: "王小明", email: "client@example.com", isAdmin: false, approved: vip, advisor: v === "advisor", status: vip ? "approved" : "pending", emailVerified: vip };
}
const _onAuth = store.onAuth.bind(store);
store.onRealAuth = _onAuth;                       // 右下身分選單用：要知道真正登入的是誰
store.onAuth = fn => _onAuth(u => fn(asViewer(u)));
const _getPost = store.getPost.bind(store);
store.getPost = async id => {
  const p = await _getPost(id), v = viewAs();
  if (!p || !v || !store.current()?.isAdmin) return p;
  if (!isLive(p)) return null;
  return p.visibility === "members" && v !== "vip" && v !== "advisor" ? { ...p, body: null, locked: true } : p;
};

// 內建模板（從 Edward 既有文章歸納，放在 templates/builtin.json，不能刪）
const _listT = store.listTemplates.bind(store);
store.listTemplates = async () => {
  let builtin = [];
  try { builtin = (await (await fetch("templates/builtin.json", { cache: "no-store" })).json()).map(t => ({ ...t, builtin: true })); } catch (e) { }
  return [...builtin, ...(await _listT())];
};
