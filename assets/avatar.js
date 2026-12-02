// VIP 會員卡的照片：點圓圈換照片（不放也可以，維持稱呼的第一個字）（Edward 2026-12-02）
// 圓圈用的小圖存在自己的會員資料；完整照片交給 Edward Google 帳號下的 Apps Script 放進 Notion。
const CFG = window.BLOG_CONFIG || {};
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const letter = u => esc([...(u.nickname || u.name || "V").trim()][0]?.toUpperCase() || "V");
const face = u => u.avatar ? `<img src="${esc(u.avatar)}" alt="">` : letter(u);

export function crestHTML(u) {
  if (u.isAdmin) return `<div class="vx-crest" aria-hidden="true">${letter(u)}</div>`;
  return `<button type="button" class="vx-crest edit" id="crest" aria-label="${u.avatar ? "更換照片" : "放一張照片"}">${face(u)}<span class="vx-pen" aria-hidden="true">✎</span></button>`;
}

export function bindCrest(store, u) {
  document.getElementById("crest")?.addEventListener("click", () => openDialog(store, u));
}

function openDialog(store, u) {
  const d = document.createElement("dialog"); d.className = "pending-dlg ava-dlg";
  d.innerHTML = `<h2>我的照片</h2>
    <div class="ava-view">${face(u)}</div>
    <p class="stamp">照片會顯示在你的會員卡，<br>也會放進 Edward 的客戶資料。<br>不放也沒關係。</p>
    <input type="file" accept="image/*" hidden>
    <button type="button" class="btn ava-pick">${u.avatar ? "換一張" : "選照片"}</button>
    <button type="button" class="btn ava-save" hidden>用這張</button>
    <p class="msg" role="status"></p>
    <div class="ava-links">${u.avatar ? `<button type="button" class="nick-later ava-del">移除照片</button>` : ""}<button type="button" class="nick-later ava-close">關閉</button></div>`;
  const $ = s => d.querySelector(s), say = (t, c = "") => { $(".msg").className = "msg " + c; $(".msg").textContent = t; };
  const close = () => { d.close(); d.remove(); };
  let picked = null;
  $(".ava-close").onclick = close;
  d.addEventListener("close", () => d.remove());
  $(".ava-pick").onclick = () => $("input").click();
  $("input").onchange = async e => {
    const file = e.target.files[0]; e.target.value = "";
    if (!file) return;
    say("");
    try {
      picked = await shrink(file);
      $(".ava-view").innerHTML = `<img src="${picked.small}" alt="預覽">`;
      $(".ava-save").hidden = false; $(".ava-pick").textContent = "重選"; $(".ava-pick").classList.add("ghost");
    } catch (err) { say("這個檔案讀不出來，請換一張 JPG 或 PNG。", "bad"); }
  };
  const apply = async (small, full) => {
    if (store.current()?.isAdmin) return say("身分預覽中，不會真的存照片。", "bad");
    d.querySelectorAll("button").forEach(b => b.disabled = true); say("處理中…");
    try { await store.setAvatar(small); }
    catch (err) { d.querySelectorAll("button").forEach(b => b.disabled = false); return say("沒有存成功，請再試一次。", "bad"); }
    let sent = false;
    try { sent = await sendToNotion(store, u, full); } catch (err) { console.warn("照片同步：", err); }
    await store.refreshUser();
    d.querySelectorAll("button").forEach(b => b.disabled = false);
    if (sent || !CFG.notionSync) return close();
    $(".ava-save").hidden = true;
    say(u.emailVerified ? "會員卡已更新；傳給 Edward 沒有成功，晚點再換一次就好。" : "會員卡已更新；Email 驗證後再換一次，Edward 才收得到。", "bad");
  };
  $(".ava-save").onclick = () => picked && apply(picked.small, picked.full);
  $(".ava-del")?.addEventListener("click", () => apply("", ""));
  document.body.append(d); d.showModal();
}

async function sendToNotion(store, u, full) {
  if (!CFG.notionSync || !u.emailVerified) return false;
  const idToken = await store.getIdToken();
  if (!idToken) return false;
  const body = full ? { idToken, action: "photo", image: full.split(",")[1] } : { idToken, action: "removePhoto" };
  const r = await (await fetch(CFG.notionSync, { method: "POST", body: JSON.stringify(body) })).json();
  return !!(r.ok && r.photo);
}

// 在瀏覽器裡先縮小：full 保留原比例（給 Notion），small 裁成正方形（給圓圈）
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight;
    const draw = (sx, sy, sw, sh, dw, dh, q) => {
      const c = document.createElement("canvas"); c.width = dw; c.height = dh;
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, dw, dh); g.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
      return c.toDataURL("image/jpeg", q);
    };
    const k = Math.min(1, 1200 / Math.max(w, h)), side = Math.min(w, h);
    return {
      full: draw(0, 0, w, h, Math.round(w * k), Math.round(h * k), .85),
      small: draw((w - side) / 2, (h - side) / 4, side, side, 320, 320, .82), // 直式照片往上取一點，比較不會切到頭
    };
  } finally { URL.revokeObjectURL(url); }
}
