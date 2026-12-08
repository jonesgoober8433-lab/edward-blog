// 對照視窗：把「原文」和「新版」不一樣的地方標出來（Edward 2026-12-08）
// 以畫面上的「一行」為單位比對；chars＝true 時再標出拿掉的標點（紅底）和新換行的位置（↵）

// 最長共同子序列：回傳兩邊「對得起來」的索引配對
function lcs(a, b) {
  const n = a.length, m = b.length, w = m + 1, t = new Uint16Array((n + 1) * w), out = [];
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    t[i * w + j] = a[i] === b[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[i] === b[j]) out.push([i++, j++]);
    else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++; else j++;
  }
  return out;
}

// 把版面拆成一行一行（<br> 也算換行）
function lines(root) {
  const out = [];
  for (const block of root.querySelectorAll("p,li,h1,h2,h3,h4,td,th")) {
    if (block.querySelector("p,li")) continue;
    let nodes = [];
    const push = () => { const text = nodes.map(n => n.textContent).join("").trim(); if (text) out.push({ nodes, text }); nodes = []; };
    for (const n of [...block.childNodes]) n.nodeName === "BR" ? push() : nodes.push(n);
    push();
  }
  return out;
}

function wrap(line, cls) {
  const s = document.createElement("span"); s.className = cls;
  line.nodes[0].before(s); s.append(...line.nodes); line.el = s;
}

// 在一行的第 pos 個字插入記號，或把那個字標成刪除
function markAt(line, pos, type) {
  const walker = document.createTreeWalker(line.el, NodeFilter.SHOW_TEXT);
  let left = pos + (line.el.textContent.length - line.el.textContent.trimStart().length), node;
  while ((node = walker.nextNode())) {
    if (left < node.length) break;
    left -= node.length;
  }
  if (!node) return;
  const at = left ? node.splitText(left) : node;
  const el = document.createElement(type === "br" ? "span" : "mark");
  el.className = "df-" + type;
  if (type === "br") { el.textContent = "↵"; el.title = "斷句版會在這裡換行"; at.before(el); return; }
  at.splitText(1); at.before(el); el.append(at);
}

function markChars(olds, news) {
  const a = olds.map(l => l.text).join("\n"), b = news.map(l => l.text).join("\n");
  if (a.length * b.length > 4e6) return;
  const same = lcs([...a], [...b]), keptA = new Set(same.map(p => p[0]));
  const ops = [];
  let start = 0;
  for (const line of olds) {
    for (let i = 0; i < line.text.length; i++) if (!keptA.has(start + i)) ops.push({ line, pos: i, type: "del" });
    start += line.text.length + 1;
  }
  // 新版有換行、原文沒有的位置：記在原文的下一個保留字前面
  let prevA = -1, prevB = -1;
  for (const [i, j] of same) {
    if (b.slice(prevB + 1, j).includes("\n") && !a.slice(prevA + 1, i).includes("\n")) {
      let s = 0;
      for (const line of olds) { if (i < s + line.text.length) { ops.push({ line, pos: i - s, type: "br" }); break; } s += line.text.length + 1; }
    }
    prevA = i; prevB = j;
  }
  // 從後面標回來，前面的位置才不會跑掉；同一格先標刪除、再插換行記號
  ops.sort((x, y) => y.pos - x.pos || (x.type === "br" ? 1 : -1)).forEach(o => markAt(o.line, o.pos, o.type));
}

export function markDiff(oldRoot, newRoot, { chars = false } = {}) {
  const A = lines(oldRoot), B = lines(newRoot), hunks = [];
  let i = 0, j = 0;
  for (const [x, y] of [...lcs(A.map(l => l.text), B.map(l => l.text)), [A.length, B.length]]) {
    const olds = A.slice(i, x), news = B.slice(j, y);
    if (olds.length || news.length) {
      olds.forEach(l => wrap(l, "df-line df-old")); news.forEach(l => wrap(l, "df-line df-new"));
      if (chars) markChars(olds, news);
      // 某一邊沒有對應的行時，用前一行相同的內容當定位點
      hunks.push({ old: olds[0]?.el || A[x - 1]?.nodes[0]?.parentElement, neu: news[0]?.el || B[y - 1]?.nodes[0]?.parentElement, all: [...olds, ...news].map(l => l.el) });
    }
    i = x + 1; j = y + 1;
  }
  return hunks;
}
