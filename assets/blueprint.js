// 我的藍圖：VIP 文章裡的小問卷。題目寫在文章內文（資料庫上鎖），這個公開檔案只負責把它變成能填的畫面。
// 後台改題目的寫法（一題一段）：
//   🧭 我的藍圖 3                      ← 放在文章開頭，會換成六步地圖
//   ▢ 題目（最多 3 個）：選項／選項      ← 點選；（單選）或不寫＝只能選一個；（可複選）＝不限
//   ▤ 題目（萬）：欄位／欄位            ← 填數字，括號裡是單位
//   ✎ 題目（可不填）：提示文字          ← 打字
// 讀者填的內容只存在自己的瀏覽器，不會上傳
const STEPS = [["定方向", "先知道要去哪，才不會白走"], ["顧家人", "你的每個決定，會影響到誰"], ["抓金流", "看清錢去哪，才知道能存多少"],
  ["看家底", "知道手上有什麼，才知道缺多少"], ["排夢想", "想做的事有時間和價錢，才排得出先後"], ["守得住", "先做好保護，努力才不會一次歸零"]];
const NUM = "①②③④⑤⑥";
const MARK = /^🧭\s*我的藍圖\s*([1-6])$/;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const button = (cls, text) => { const b = el("button", cls, text); b.type = "button"; return b; };
const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const put = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };

export function mountBlueprint(art) {
  const prose = art.querySelector(".prose");
  const mark = prose && [...prose.querySelectorAll("p")].find(p => MARK.test(p.textContent.trim()));
  if (!mark) return;
  const n = +mark.textContent.trim().match(MARK)[1], key = "eb-blueprint:" + n, title = `${NUM[n - 1]} ${STEPS[n - 1][0]}`;

  const map = el("ol", "bp-map");
  STEPS.forEach(([name, why], i) => {
    const li = el("li", i === n - 1 ? "on" : ""), a = el("a"), txt = el("span");
    a.href = `post.html?id=blueprint-${i + 1}`;
    txt.append(el("b", "", name), el("small", "", why));
    a.append(el("i", "", NUM[i]), txt); li.append(a); map.append(li);
  });
  mark.replaceWith(map);

  let saved = {}; try { saved = JSON.parse(get(key)) || {}; } catch (e) { }
  const questions = [];   // { text, read(): 答案字串, state(): 要存的值, reset() }
  let msg;
  const body = () => {
    const lines = questions.map(q => { const v = q.read(); return v ? `${q.text} ${v}` : ""; }).filter(Boolean);
    return lines.length ? [`【我的藍圖 ${title}】`, ...lines].join("\n") : "";
  };
  const save = () => {
    put(key, JSON.stringify(Object.fromEntries(questions.map(q => [q.text, q.state()]))));
    put(key + ":text", body());
  };

  let lastBox = null, firstBox = null;
  [...prose.querySelectorAll("p")].forEach(p => {
    const m = p.textContent.trim().match(/^([▢▤✎])\s*([^：]+)：([\s\S]*)$/);
    if (!m) return;
    const [, kind, head, rest] = m;
    const h = head.trim().match(/^(.*?)(?:（([^（）]*)）)?$/), text = h[1].trim(), hint = h[2] || "";
    const box = el("div", "bp-q"), label = el("b", "", text), old = saved[text] || [];
    if (hint && !(kind === "▤")) label.append(el("small", "", `（${hint}）`));
    box.append(label);
    if (kind === "▢") {
      const max = hint === "可複選" ? 99 : +(hint.match(/最多\s*(\d+)/)?.[1] || 1);
      const row = el("div", "bp-chips");
      const chips = rest.split("／").map(s => s.trim()).filter(Boolean).map(o => {
        const c = button("bp-chip", o); c.setAttribute("aria-pressed", old.includes(o)); row.append(c); return c;
      });
      const on = () => chips.filter(c => c.getAttribute("aria-pressed") === "true");
      chips.forEach(c => c.onclick = () => {
        const was = c.getAttribute("aria-pressed") === "true";
        if (!was && max === 1) chips.forEach(x => x.setAttribute("aria-pressed", "false"));
        else if (!was && on().length >= max) { msg.textContent = `「${text}」最多選 ${max} 個，先點掉一個再選。`; return; }
        c.setAttribute("aria-pressed", !was); msg.textContent = ""; save();
      });
      box.append(row);
      questions.push({ text, read: () => on().map(c => c.textContent).join("、"), state: () => on().map(c => c.textContent), reset: () => chips.forEach(c => c.setAttribute("aria-pressed", "false")) });
    } else {
      let inputs;
      if (kind === "▤") {
        const unit = hint, grid = el("div", "bp-nums");
        inputs = rest.split("／").map(s => s.trim()).filter(Boolean).map((f, i) => {
          const lab = el("label", "", f), wrap = el("span"), input = el("input");
          input.inputMode = "decimal"; input.maxLength = 12; input.dataset.f = f; input.value = old[i] || "";
          wrap.append(input, unit); lab.append(wrap); grid.append(lab); return input;
        });
        box.append(grid);
        questions.push({ text, read: () => inputs.filter(i => i.value.trim()).map(i => `${i.dataset.f} ${i.value.trim()} ${unit}`).join("、"), state: () => inputs.map(i => i.value), reset: () => inputs.forEach(i => i.value = "") });
      } else {
        const t = el("textarea"); t.placeholder = rest.trim(); t.value = old[0] || ""; t.setAttribute("aria-label", text);
        inputs = [t]; box.append(t);
        questions.push({ text, read: () => t.value.trim(), state: () => [t.value], reset: () => t.value = "" });
      }
      inputs.forEach(i => i.addEventListener("input", save));
    }
    p.replaceWith(box);
    firstBox = firstBox || box; lastBox = box;
  });
  if (!lastBox) return;

  const nameBox = el("div", "bp-q"), name = el("input");
  name.maxLength = 20; name.placeholder = "例如：小明"; name.value = get("eb-blueprint:name") || "";
  name.setAttribute("aria-label", "我怎麼稱呼你？");
  name.addEventListener("input", () => put("eb-blueprint:name", name.value));
  nameBox.append(el("b", "", "我怎麼稱呼你？"), name);
  firstBox.before(nameBox);

  const end = el("div", "bp-end"), row = el("div", "bp-row"), out = el("textarea");
  out.readOnly = true; out.hidden = true; out.setAttribute("aria-label", "要傳給 Edward 的文字");
  msg = el("div", "bp-msg"); msg.setAttribute("role", "status");
  const copy = async t => {
    if (!t) { msg.textContent = "還沒填喔，先填一題就可以複製。"; return; }
    if (name.value.trim()) t = `我是 ${name.value.trim()}\n${t}`;
    const done = () => { out.hidden = true; msg.textContent = "已複製！打開 LINE 貼給 Edward 就好。"; };
    try { await navigator.clipboard.writeText(t); done(); }
    catch (e) {
      out.hidden = false; out.value = t; out.select();
      let ok = false; try { ok = document.execCommand("copy"); } catch (e2) { }
      if (ok) done(); else msg.textContent = "自動複製被擋住了，請長按下面的文字自己複製。";
    }
  };
  const one = button("btn", "一鍵複製，傳給 Edward"); one.onclick = () => copy(body());
  row.append(one);
  if (n === STEPS.length) {
    const all = button("btn gold", "六篇一起複製");
    all.onclick = () => copy(STEPS.map((s, i) => get(`eb-blueprint:${i + 1}:text`)).filter(Boolean).join("\n\n"));
    row.append(all);
  }
  const clear = button("btn ghost", "清除我填的");
  let armed = 0;   // 清除要按兩次，避免手滑
  clear.onclick = () => {
    if (!armed) { clear.textContent = "再按一次，確定清除"; armed = setTimeout(() => { armed = 0; clear.textContent = "清除我填的"; }, 4000); return; }
    clearTimeout(armed); armed = 0; clear.textContent = "清除我填的";
    questions.forEach(q => q.reset()); save(); out.hidden = true; msg.textContent = "已清除。";
  };
  row.append(clear);
  end.append(el("p", "bp-note", "你填的內容不會上傳，只暫存在你這台裝置。按「複製」才會帶走。"), row, msg, out);
  if (n < STEPS.length) {
    const next = el("a", "btn ghost bp-next", `下一篇 ${NUM[n]} ${STEPS[n][0]} →`); next.href = `post.html?id=blueprint-${n + 1}`;
    end.append(next);
  }
  lastBox.after(end);
}
