// VIP 會員卡的照片：點圓圈換照片（不放也可以，維持稱呼的第一個字）（Edward 2026-12-02）
// 圓圈用的小圖存在自己的會員資料；完整照片交給 Edward Google 帳號下的 Apps Script 放進 Notion。
const CFG = window.BLOG_CONFIG || {};
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const letter = u => esc([...(u.nickname || u.name || "V").trim()][0]?.toUpperCase() || "V");
const face = u => u.avatar ? `<img src="${esc(u.avatar)}" alt="">` : letter(u);

export function crestHTML(u) {
  return `<button type="button" class="vx-crest edit" id="crest" aria-label="${u.avatar ? "更換照片" : "放一張照片"}">${face(u)}<span class="vx-pen" aria-hidden="true">✎</span></button>`;
}

export function bindCrest(store, u) {
  document.getElementById("crest")?.addEventListener("click", () => openDialog(store, u));
}

function openDialog(store, u) {
  const d = document.createElement("dialog"); d.className = "pending-dlg ava-dlg";
  d.innerHTML = `<h2>我的照片</h2>
    <div class="ava-view">${face(u)}</div>
    <p class="stamp">${u.isAdmin ? "照片會顯示在你的會員卡<br>和網站右下角。" : "照片會顯示在你的會員卡，<br>也會放進 Edward 的客戶資料。<br>不放也沒關係。"}</p>
    <input type="file" accept="image/*" hidden>
    <button type="button" class="btn ava-pick">${u.avatar ? "換一張" : "選照片"}</button>
    <button type="button" class="btn ava-save" hidden>用這張</button>
    <p class="msg" role="status"></p>
    <div class="ava-links">${u.avatar ? `<button type="button" class="nick-later ava-del">移除照片</button>` : ""}<button type="button" class="nick-later ava-close">關閉</button></div>`;
  const $ = s => d.querySelector(s), say = (t, c = "") => { $(".msg").className = "msg " + c; $(".msg").textContent = t; };
  const close = () => { d.close(); d.remove(); };
  let picked = null, crop = null;
  $(".ava-close").onclick = close;
  d.addEventListener("close", () => d.remove());
  const fileBox = $('input[type="file"]'); // 要指定檔案欄位：裁切後多了縮放滑桿，也是 input
  $(".ava-pick").onclick = () => fileBox.click();
  fileBox.onchange = async e => {
    const file = e.target.files[0]; e.target.value = "";
    if (!file) return;
    say("");
    try {
      picked = await shrink(file);
      crop = await cropper($(".ava-view"), picked.full);
      $(".ava-save").hidden = false; $(".ava-pick").textContent = "重選"; $(".ava-pick").classList.add("ghost");
    } catch (err) { say("這個檔案讀不出來，請換一張 JPG 或 PNG。", "bad"); }
  };
  const apply = async (small, full) => {
    if (store.current()?.isAdmin && !u.isAdmin) return say("身分預覽中，不會真的存照片。", "bad");
    d.querySelectorAll("button").forEach(b => b.disabled = true); say("處理中…");
    try { await store.setAvatar(small); }
    catch (err) { d.querySelectorAll("button").forEach(b => b.disabled = false); return say("沒有存成功，請再試一次。", "bad"); }
    let sent = false;
    try { sent = await sendToNotion(store, u, full); } catch (err) { console.warn("照片同步：", err); }
    await store.refreshUser();
    d.querySelectorAll("button").forEach(b => b.disabled = false);
    if (sent || !CFG.notionSync || u.isAdmin) return close();
    $(".ava-save").hidden = true;
    say(u.emailVerified ? "會員卡已更新；傳給 Edward 沒有成功，晚點再換一次就好。" : "會員卡已更新；Email 驗證後再換一次，Edward 才收得到。", "bad");
  };
  $(".ava-save").onclick = () => crop && apply(crop(), picked.full);
  $(".ava-del")?.addEventListener("click", () => apply("", ""));
  document.body.append(d); d.showModal();
}

async function sendToNotion(store, u, full) {
  if (!CFG.notionSync || !u.emailVerified || u.isAdmin) return false; // 管理員自己的照片不用進客戶資料
  const idToken = await store.getIdToken();
  if (!idToken) return false;
  const body = full ? { idToken, action: "photo", image: full.split(",")[1] } : { idToken, action: "removePhoto" };
  const r = await (await fetch(CFG.notionSync, { method: "POST", body: JSON.stringify(body) })).json();
  return !!(r.ok && r.photo);
}

// 裁切框：拖曳移動、滑桿／雙指／滾輪縮放，圓框裡看到的就是會員卡上的樣子。回傳一個「取出裁好的小圖」的函式
async function cropper(view, src) {
  const img = new Image(); img.src = src; await img.decode();
  const w = img.naturalWidth, h = img.naturalHeight, max = Math.max(1, Math.min(4, Math.min(w, h) / 160));
  img.alt = "預覽"; img.draggable = false;
  view.className = "ava-view cropping"; view.tabIndex = 0; view.setAttribute("aria-label", "拖曳或用方向鍵移動照片");
  view.replaceChildren(img);
  let tools = view.parentNode.querySelector(".ava-tools");
  if (!tools) {
    tools = document.createElement("div"); tools.className = "ava-tools";
    tools.innerHTML = `<label>縮放 <input type="range" min="1" step="0.01"></label><p class="stamp">拖曳照片調整位置</p>`;
    view.after(tools);
  }
  const slider = tools.querySelector("input"); slider.max = max; slider.value = 1; slider.disabled = max === 1;
  const V = view.clientWidth, base = V / Math.min(w, h);
  let z = 1, x = (V - w * base) / 2, y = (V - h * base) / 4; // 直式照片預設往上取一點，比較不會切到頭
  const paint = () => {
    const s = base * z;
    x = Math.min(0, Math.max(V - w * s, x)); y = Math.min(0, Math.max(V - h * s, y)); // 不讓圓框裡露出空白
    img.style.width = w * s + "px"; img.style.transform = `translate(${x}px, ${y}px)`;
  };
  const zoom = (next, cx = V / 2, cy = V / 2) => {
    next = Math.min(max, Math.max(1, next));
    x = cx - (cx - x) * next / z; y = cy - (cy - y) * next / z; z = next; slider.value = z; paint();
  };
  const pts = new Map();
  const middle = () => { const [a, b] = [...pts.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) }; };
  const at = e => { const r = view.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  view.onpointerdown = e => { e.preventDefault(); try { view.setPointerCapture(e.pointerId); } catch (err) { } pts.set(e.pointerId, at(e)); };
  view.onpointermove = e => {
    const old = pts.get(e.pointerId); if (!old) return;
    if (pts.size === 1) { const p = at(e); x += p.x - old.x; y += p.y - old.y; pts.set(e.pointerId, p); paint(); return; }
    const a = middle(); pts.set(e.pointerId, at(e)); const b = middle();
    x += b.x - a.x; y += b.y - a.y; zoom(z * (a.d ? b.d / a.d : 1), b.x, b.y);
  };
  view.onpointerup = view.onpointercancel = e => pts.delete(e.pointerId);
  view.onwheel = e => { e.preventDefault(); const p = at(e); zoom(z * Math.exp(-e.deltaY / 300), p.x, p.y); };
  view.onkeydown = e => {
    const step = { ArrowLeft: [10, 0], ArrowRight: [-10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[e.key];
    if (step) { e.preventDefault(); x += step[0]; y += step[1]; paint(); }
  };
  slider.oninput = () => zoom(Number(slider.value));
  paint();
  return () => {
    const s = base * z, c = document.createElement("canvas"); c.width = c.height = 320;
    c.getContext("2d").drawImage(img, -x / s, -y / s, V / s, V / s, 0, 0, 320, 320);
    return c.toDataURL("image/jpeg", .85);
  };
}

// 在瀏覽器裡先縮小成最長邊 1200（保留原比例，給 Notion；圓圈的小圖由裁切框取出）
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return { full: c.toDataURL("image/jpeg", .85) };
  } finally { URL.revokeObjectURL(url); }
}
