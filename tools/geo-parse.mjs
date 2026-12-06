// 從文章 Markdown 取出「一句話答案」與「常見問題」，給 geo.mjs 產生 AI 讀得到的摘要與 FAQPage 結構化資料。
// 文章寫法（後台套用「斷句」後每行一個意思，所以這裡把換行接回去）：
//   > **一句話答案**
//   > 一句話結論……
//   ## 常見問題
//   ### 問題？
//   答案……
const join = lines => {
  // 空行＝一句話結束（斷句後行尾的句號會被拿掉，所以用空行當句子邊界）；同一段裡的換行＝句子中間的逗號
  const sents = []; let cur = [];
  const end = () => { if (cur.length) { sents.push(cur); cur = []; } };
  for (const raw of lines) { const t = raw.trim(); if (!t) end(); else cur.push(t); }
  end();
  return sents.map(ls => {
    let s = "";
    for (const t of ls) s += (s && !/[：，、？！；（「]$/.test(s) ? "，" : "") + t;
    s = s.replace(/\*\*/g, "");
    return /[。！？]$/.test(s) ? s : s + "。";
  }).join("");
};

export function tldrOf(md) {
  const lines = (md || "").split(/\r?\n/);
  const i = lines.findIndex(l => /^>\s*\*\*一句話答案\*\*\s*$/.test(l));
  if (i < 0) return "";
  const body = [];
  for (let k = i + 1; k < lines.length && lines[k].startsWith(">"); k++) body.push(lines[k].replace(/^>\s?/, ""));
  return join(body);
}

export function faqOf(md) {
  const lines = (md || "").split(/\r?\n/);
  const i = lines.findIndex(l => /^##\s*常見問題\s*$/.test(l));
  if (i < 0) return [];
  const out = []; let q = null, a = [];
  const flush = () => { if (q && a.length) out.push({ q, a: join(a) }); };
  for (let k = i + 1; k < lines.length; k++) {
    if (/^##\s/.test(lines[k]) && !/^###/.test(lines[k])) break;
    const m = lines[k].match(/^###\s+(.+?)\s*$/);
    if (m) { flush(); q = m[1].replace(/\*\*/g, ""); a = []; } else if (q) a.push(lines[k]);
  }
  flush();
  return out;
}
