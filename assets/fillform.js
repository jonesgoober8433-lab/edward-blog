// 可填寫表單：文章裡單獨一行寫「📋 可填寫表單」就啟用
//  1. 內文的「＿＿」與表格裡要填的空白格，變成可以打字的欄位
//  2. 那一行換成「健檢總表」：即時把填好的數字和打勾清單畫成格線表，可一鍵複製圖片或存檔
// 填的內容只存在讀者自己的瀏覽器（localStorage），圖片也在瀏覽器裡產生，不會傳到任何地方
const MARK = "📋 可填寫表單";
const BLANK = /＿{2,}|_{4,}/;
const clean = s => String(s || "").replace(/\s+/g, " ").trim();

export function mountFillForm(art, postId, { site = "", heading = "健檢總表" } = {}) {
  const prose = art.querySelector(".prose");
  if (!prose) return;
  const mark = [...prose.querySelectorAll("p")].find(p => p.textContent.trim() === MARK);
  if (!mark) return;

  const key = "eb-form:" + postId;
  let saved = {}; try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { }
  const save = () => { try { localStorage.setItem(key, JSON.stringify(saved)); } catch (e) { } };
  const inputs = [], used = {};
  let timer = 0, refresh = () => { };
  const later = () => { clearTimeout(timer); timer = setTimeout(() => refresh(), 250); };
  const makeInput = (name, label, { wide = false, numeric = false } = {}) => {
    used[name] = (used[name] || 0) + 1;
    const id = name + "#" + used[name];
    const el = document.createElement("input");
    el.type = "text"; el.className = "fill" + (wide ? " wide" : ""); el.autocomplete = "off";
    el.setAttribute("aria-label", label || "填寫欄位");
    if (numeric) el.inputMode = "decimal";
    const fit = () => { if (!wide) el.style.width = Math.min(14, Math.max(4.5, [...el.value].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 1.1 : 0.65), 1.8))) + "em"; };
    el.value = saved[id] || ""; fit();
    el.addEventListener("input", () => { if (el.value) saved[id] = el.value; else delete saved[id]; fit(); save(); later(); });
    inputs.push({ el, id, fit });
    return el;
  };
  // 把一段內容裡的每個「＿＿」換成輸入欄
  const fillBlanks = (root, name, label) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = []; while (walker.nextNode()) if (BLANK.test(walker.currentNode.nodeValue)) nodes.push(walker.currentNode);
    nodes.forEach(node => {
      const parts = node.nodeValue.split(/＿{2,}|_{4,}/);
      const frag = document.createDocumentFragment();
      parts.forEach((t, i) => {
        if (i) frag.append(makeInput(name, label, { numeric: /^\s*(元|個月|%|％|年|月|日)/.test(t) }));
        if (t) frag.append(t);
      });
      node.replaceWith(frag);
    });
  };

  // 表格：只處理本來就有「＿＿」的表；同一張表裡第二欄以後的空白格也可以填
  prose.querySelectorAll("table").forEach(table => {
    if (!BLANK.test(table.textContent)) return;
    table.classList.add("fill-table");
    const heads = [...table.querySelectorAll("thead th")].map(th => clean(th.textContent));
    table.querySelectorAll("tbody tr").forEach((tr, r) => {
      const cells = [...tr.children];
      const row = clean(cells[0]?.textContent);
      cells.forEach((td, c) => {
        const name = `t|${heads.join("/")}|${r}|${row}|${c}`, label = `${row} ${heads[c] || ""}`;
        if (c && !td.textContent.trim() && !td.children.length) td.append(makeInput(name, label, { wide: true }));
        else fillBlanks(td, name, label);
      });
    });
  });
  // 一般段落
  [...prose.querySelectorAll("p, li")].forEach(el => {
    if (el.closest("table") || !BLANK.test(el.textContent)) return;
    const hint = clean(el.textContent.replace(/＿{2,}|_{4,}/g, ""));
    fillBlanks(el, "p|" + hint, hint);
  });

  // 總表區：畫面上看到的總表就是複製出去的那張圖
  const box = document.createElement("div"); box.className = "fill-box";
  box.innerHTML = `<div class="fill-head"><b class="fill-title">${heading}</b>
      <div class="fill-btns"><button type="button" class="fill-copy">📋 一鍵複製圖片</button><button type="button" class="fill-file">💾 儲存成檔案</button></div></div>
    <div class="fill-msg" aria-live="polite"></div>
    <img class="fill-sheet" alt="${heading}">
    <p>只列出有填的欄位與打勾清單。「一鍵複製圖片」複製後可直接貼到 LINE，傳給自己或財務顧問；「儲存成檔案」會下載成 PNG。<br>填的內容只存在你這台裝置，網站不會收到。</p>
    <button type="button" class="fill-clear">清除全部填寫</button>`;
  mark.replaceWith(box);
  const $ = s => box.querySelector(s);
  const msg = t => { $(".fill-msg").textContent = t; };
  let canvas;
  refresh = () => { canvas = drawSheet(collect(prose), { heading: "資產配置" + heading, site }); $(".fill-sheet").src = canvas.toDataURL("image/png"); };
  refresh();
  // 網路字型是用到哪些字才下載：載好就重畫，總表的字才不會粗細不一
  const fontsDone = () => { if (box.isConnected) later(); else document.fonts.removeEventListener("loadingdone", fontsDone); };
  if (document.fonts) {
    document.fonts.addEventListener("loadingdone", fontsDone);
    const need = heading + site + prose.textContent;
    Promise.all([600, 700].map(w => document.fonts.load(`${w} 24px "Noto Serif TC"`, need))).then(() => refresh(), () => { });
  }
  prose.addEventListener("change", later);
  prose.addEventListener("click", e => { if (e.target.closest(".ck-reset")) later(); });

  $(".fill-copy").onclick = async () => {
    refresh();
    try {
      // Safari 規定要在點擊當下就建立 ClipboardItem，圖片內容可以稍後給
      const c = canvas, blob = new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("no blob")), "image/png"));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      msg("✓ 已複製！到 LINE 或訊息裡貼上就可以傳送");
    } catch (e) {
      msg("這個瀏覽器不能直接複製。手機可長按下面的總表儲存，或按「儲存成檔案」");
    }
  };
  $(".fill-file").onclick = () => {
    refresh();
    canvas.toBlob(b => {
      if (!b) return msg("儲存沒有成功，請長按下面的總表儲存");
      const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `${heading}.png`;
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      msg("✓ 已存成檔案");
    }, "image/png");
  };
  // 清除要按兩次，避免手滑
  let armed = 0;
  $(".fill-clear").onclick = () => {
    const b = $(".fill-clear");
    if (!armed) { b.textContent = "再按一次，確定清除"; armed = setTimeout(() => { armed = 0; b.textContent = "清除全部填寫"; }, 4000); return; }
    clearTimeout(armed); armed = 0; b.textContent = "清除全部填寫";
    inputs.forEach(i => { i.el.value = ""; delete saved[i.id]; i.fit(); }); save();
    prose.querySelectorAll(".ck-reset").forEach(r => r.click());
    refresh(); msg("已清除");
  };
}

// 從畫面上整理出總表內容：依大標題分區，每區有「填寫欄」與「打勾清單」
function collect(prose) {
  const text = node => {
    let s = "";
    node.childNodes.forEach(n => {
      if (n.nodeType === 3) s += n.nodeValue.replace(/\s*\n\s*/g, "");
      else if (n.nodeName === "BR") s += "\n";
      else if (n.nodeName === "INPUT") { if (n.type === "text") s += n.value.trim() ? ` ${n.value.trim()} ` : "＿＿"; }
      else s += text(n);
    });
    return s;
  };
  const line = node => text(node).replace(/[ \t]+/g, " ").trim();
  const filled = node => [...node.querySelectorAll("input.fill")].some(i => i.value.trim());
  const sections = []; let h2 = "", cur = null;
  const section = () => {
    if (!cur || cur.raw !== h2) { cur = { raw: h2, name: h2.replace(/^[^\p{L}\p{N}]+/u, "").replace(/[（(].*$/, "").replace("：", " ").trim() || "清單", rows: [], checks: [], fields: false }; sections.push(cur); }
    return cur;
  };
  prose.querySelectorAll("h2, table.fill-table, p, ul.checklist").forEach(el => {
    if (el.closest(".fill-box") || (el.nodeName === "P" && el.closest("li, table"))) return;
    if (el.nodeName === "H2") h2 = el.textContent.trim();
    else if (el.nodeName === "TABLE") {
      const s = section(); s.fields = true;
      const heads = [...el.querySelectorAll("thead th")].map(th => th.textContent.trim());
      el.querySelectorAll("tbody tr").forEach(tr => {
        const cells = [...tr.children];
        if (!filled(tr)) return;
        if (heads.length > 3) {   // 欄位很多的紀錄表：一列一格，只列有填的欄位
          const v = cells.slice(1).map((td, i) => filled(td) ? `${heads[i + 1]}：${line(td)}` : "").filter(Boolean).join("\n");
          s.rows.push([line(cells[0]), v || "—"]);
        } else s.rows.push([line(cells[0]), cells.slice(1).filter(td => td.querySelector("input")).map(line).join("　")]);
      });
    } else if (el.nodeName === "UL") {
      const s = section();
      [...el.children].forEach(li => s.checks.push({ on: li.querySelector("input[type=checkbox]").checked, text: line(li.querySelector(".ck-txt")).replace(/\n/g, "，") }));
    } else if (filled(el)) {
      const s = section(); s.fields = true;
      const [first, ...rest] = line(el).split("\n");
      s.rows.push(rest.length ? [first, rest.join(" ")] : ["填寫", first]);
    } else if (el.querySelector("input.fill")) section().fields = true;
  });
  return sections;
}

// 把總表畫成格線表（樣式比照 Edward 楓之谷模擬器的「配點總表」）
function drawSheet(sections, { heading, site }) {
  const W = 900, PAD = 28, INNER = W - PAD * 2, S = 2;
  const C = { bg: "#FEFAF0", cell: "#FFFFFF", band: "#F3E7D3", ink: "#2E2118", mu: "#8A7A6B", line: "#4A4038", gold: "#A8602A" };
  const FONT = '"Noto Serif TC", "Songti TC", "Noto Sans TC", "PingFang TC", serif';
  const probe = document.createElement("canvas").getContext("2d");
  const font = (size, bold) => `${bold ? 700 : 600} ${size}px ${FONT}`;
  const wrap = (str, size, bold, width) => {
    probe.font = font(size, bold);
    const lines = [];
    String(str).split("\n").forEach(part => {
      let cur = "";
      (part.match(/[A-Za-z0-9.,%]+|\s+|./gu) || []).forEach(tok => {
        if (cur && probe.measureText(cur + tok).width > width) { lines.push(cur.trimEnd()); cur = tok.trim() ? tok : ""; }
        else cur += tok;
      });
      lines.push(cur);
    });
    return lines;
  };
  const ops = []; let y = PAD;
  // 畫一列格子：cells = [{ t, w, bold, align, bg, color, check }]
  const row = (cells, size = 24) => {
    const LH = size * 1.5;
    const laid = cells.map(c => ({ ...c, lines: wrap(c.t, size, c.bold, c.w - 24 - (c.check === undefined ? 0 : 38)) }));
    const h = Math.max(...laid.map(c => c.lines.length)) * LH + 20, top = y;
    let x = PAD;
    laid.forEach(c => {
      const left = x; x += c.w;
      ops.push(g => {
        g.fillStyle = c.bg || C.cell; g.fillRect(left, top, c.w, h);
        g.strokeStyle = C.line; g.lineWidth = 1.5; g.strokeRect(left, top, c.w, h);
        let tx = left + 12;
        if (c.check !== undefined) {
          const by = top + 10 + (LH - 24) / 2;
          if (c.check) { g.fillStyle = C.gold; g.fillRect(tx, by, 24, 24); g.strokeStyle = "#fff"; g.lineWidth = 4; g.beginPath(); g.moveTo(tx + 5, by + 12); g.lineTo(tx + 10, by + 18); g.lineTo(tx + 19, by + 6); g.stroke(); }
          else { g.strokeStyle = C.mu; g.lineWidth = 2; g.strokeRect(tx + 1, by + 1, 22, 22); }
          tx += 38;
        }
        g.font = font(size, c.bold); g.fillStyle = c.color || C.ink; g.textBaseline = "middle";
        g.textAlign = c.align || "left";
        const offset = (h - c.lines.length * LH) / 2;
        c.lines.forEach((l, i) => g.fillText(l, c.align === "center" ? left + c.w / 2 : tx, top + offset + LH * i + LH / 2));
        g.textAlign = "left";
      });
    });
    y += h;
  };

  ops.push(g => { g.font = font(36, true); g.fillStyle = C.ink; g.textBaseline = "middle"; g.fillText(heading, PAD, PAD + 22); });
  y += 62;
  const d = new Date();
  row([{ t: `填寫日期：${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`, w: INNER, bold: true, align: "center" }]);
  const lists = sections.filter(s => s.checks.length);
  if (lists.length) {   // 各區打勾進度
    const w = INNER / lists.length;
    row(lists.map(s => ({ t: s.name, w, bold: true, align: "center" })), 21);
    row(lists.map(s => ({ t: `已勾 ${s.checks.filter(c => c.on).length}／${s.checks.length}`, w, bold: true, align: "center" })), 22);
  }
  sections.forEach(s => {
    y += 18;
    row([{ t: s.name, w: INNER, bold: true, bg: C.band }], 26);
    s.rows.forEach(([k, v]) => row([{ t: k, w: 330 }, { t: v, w: INNER - 330, bold: true }]));
    if (s.fields && !s.rows.length) row([{ t: "— 還沒填數字", w: INNER, color: C.mu }]);
    s.checks.forEach(c => row([{ t: c.text, w: INNER, check: c.on, color: c.on ? C.ink : C.mu }], 22));
  });
  y += 30;
  const foot = y;
  ops.push(g => { g.font = font(19, false); g.fillStyle = C.mu; g.textBaseline = "middle"; g.fillText(`${site}｜本表供自我檢查與討論使用，不是投資建議`, PAD, foot); });
  y += PAD;

  const canvas = document.createElement("canvas");
  canvas.width = W * S; canvas.height = Math.ceil(y) * S;
  const g = canvas.getContext("2d");
  g.scale(S, S);
  g.fillStyle = C.bg; g.fillRect(0, 0, W, y);
  ops.forEach(op => op(g));
  return canvas;
}
