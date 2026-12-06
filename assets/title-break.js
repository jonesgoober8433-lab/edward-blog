// 智慧斷行（標題用）：在「語意處」斷，不拆詞、不拆引號詞組、不留標點開頭。
// 規則來源：Edward 2026-11-27 親手調的 7 條偏好（feedback_blog-title-breaks.md）。
// 用法：autoBreak("標題", { cap: 15.7, measure })  → ["第一行", "第二行", ...]
// cap ＝一行放得下幾個「全形字寬」；measure 預設用粗估，瀏覽器可傳真實量法（canvas）。

export const TAG_LABELS = ["讀書心得", "投資心法"];            // 標籤式標題：標點拿掉，靠換行分段（偏好 5）
export const SHRINK = { "ChatGPT": "GPT" };                    // 放不下才縮字（偏好 6）
const QUESTION_END = /(怎麼[^，？！：]{0,6}|差多少|賠不賠|多少|值不值得|嗎|什麼|為什麼[^，？！：]{0,12})$/;
const PUNCT = "：？！，；。";

export const roughMeasure = s => [...s].reduce((w, c) => w + (/[A-Za-z0-9%＋+.]/.test(c) ? 0.58 : c === " " ? 0.3 : 1), 0);

const seg = (typeof Intl !== "undefined" && Intl.Segmenter) ? new Intl.Segmenter("zh-TW", { granularity: "word" }) : null;

// 把標題切成「子句」：標點留在前一句尾端；「」【】內不切
function clauses(t) {
  const out = []; let cur = "", depth = 0;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if ("「【（(".includes(c)) depth++;
    if ("」】）)".includes(c)) depth = Math.max(0, depth - 1);
    cur += c;
    if (depth === 0 && PUNCT.includes(c)) { out.push(cur); cur = ""; }
    else if (depth === 0 && c === "—" && t[i + 1] === "—") { cur += "—"; i++; out.push(cur); cur = ""; }
  }
  if (cur.trim()) out.push(cur);
  return out;
}

// 太長的子句：在「語意邊界」切成幾段（每段不超過 cap，盡量均衡；詞組、引號不拆）
const STARTERS = /^(也|就|才|都|還|而|並|且|但|卻|如何|為什麼|怎麼|是否|讓|使|把|被|以及|與|和|或|還是|能|可以|不被)/;
function atomsOf(c, parse) {
  const raw = parse ? parse(c) : (seg ? [...seg.segment(c)].map(s => s.segment) : [...c]);
  const atoms = []; let q = 0;
  for (const w of raw) {
    const prev = atoms[atoms.length - 1];
    const glue = q > 0 || (prev && /[A-Za-z0-9%.]$/.test(prev) && /^[A-Za-z0-9%.]/.test(w)) || (prev && /[0-9]$/.test(prev) && /^[歲年月日元億萬%％倍]/.test(w)) || /^[」】）)》，。？！：、]/.test(w) || (prev && /[A-Za-z]$/.test(prev) && /^ ?[A-Za-z]/.test(w));
    if (prev !== undefined && glue) atoms[atoms.length - 1] += w; else atoms.push(w);
    q += (w.match(/[「【（(《]/g) || []).length - (w.match(/[」】）)》]/g) || []).length;
  }
  return atoms;
}
function splitLong(c, cap, measure, parse, firstCap) {
  const atoms = atomsOf(c, parse), m = atoms.length;
  const pre = [0]; atoms.forEach(a => pre.push(pre[pre.length - 1] + measure(a)));
  const w = (i, j) => measure(atoms.slice(i, j).join("").replace(/[，、；]$/, ""));
  const total = pre[m];
  let best = null;
  for (let k = Math.max(2, Math.ceil((total + (cap - (firstCap ?? cap))) / cap)); k <= Math.max(2, Math.ceil(total / cap)) + 1; k++) {
    const target = (total + (cap - (firstCap ?? cap))) / k;
    const dp = Array.from({ length: k + 1 }, () => Array(m + 1).fill(Infinity)), from = Array.from({ length: k + 1 }, () => Array(m + 1).fill(-1));
    dp[0][0] = 0;
    for (let l = 1; l <= k; l++) for (let j = 1; j <= m; j++) for (let i = 0; i < j; i++) {
      if (dp[l - 1][i] === Infinity) continue;
      const lim = l === 1 ? (firstCap ?? cap) : cap, wd = w(i, j);
      if (wd > lim + 0.001) continue;
      const tgt = l === 1 ? Math.min(target, lim) : target;
      let cost = dp[l - 1][i] + (wd - tgt) ** 2 * 0.3;
      if (i > 0 && j > i) { if (STARTERS.test(atoms[i])) cost -= 14; if (/、$/.test(atoms[i - 1])) cost -= 4; }
      if (wd < 4) cost += 25;                         // 不留孤字
      if (cost < dp[l][j]) { dp[l][j] = cost; from[l][j] = i; }
    }
    if (dp[k][m] < Infinity && (!best || dp[k][m] + k * 6 < best.cost)) {
      const cuts = []; let j = m; for (let l = k; l >= 1; l--) { const i = from[l][j]; cuts.unshift([i, j]); j = i; }
      best = { cost: dp[k][m] + k * 6, lines: cuts.map(([i, j]) => atoms.slice(i, j).join("")) };
    }
  }
  return best ? best.lines : [c];
}

function applyTagRule(title) {
  const m = title.match(/^【([^】]+)】\s*(.*)$/);
  if (m && TAG_LABELS.includes(m[1])) return { tag: m[1], rest: m[2] };
  const k = title.match(/^([^：:]+)[：:]\s*(.*)$/);
  if (k && TAG_LABELS.includes(k[1])) return { tag: k[1], rest: k[2] };
  return null;
}

function finishLine(line, isLast) {
  if (isLast) return line.trim();
  let l = line.trim();
  if (/[，、；]$/.test(l)) {                       // 行尾「，」一律刪；問句改「？」收行（偏好 3、4）
    const body = l.slice(0, -1);
    const last = body.split(/[：？！，；]/).pop();
    return QUESTION_END.test(last) && l.endsWith("，") ? body + "？" : body;
  }
  return l;
}

export function autoBreak(title, { cap = 15.7, measure = roughMeasure, parse = null } = {}) {
  let t = title.replace(/\s+/g, " ").trim();
  if (!/[？！。」）)]$/.test(t) && QUESTION_END.test(t)) t += "？";   // 結尾是問句卻沒標點 → 補「？」
  const br = t.match(/^(【[^】]+】)\s*(.+)$/);
  if (br && !applyTagRule(t)) { const rest = autoBreak(br[2], { cap, measure, parse }); return [br[1], ...rest]; }
  const tag = applyTagRule(t);
  let groups;
  if (tag) {
    const parts = tag.rest.split(/——|：/).map(s => s.trim()).filter(Boolean);
    groups = [[tag.tag], ...parts.map(p => clauses(p))];                      // 標籤與各段各自成行
    const lines = [tag.tag];
    for (const g of groups.slice(1)) lines.push(...pack(g, cap, measure, parse));
    return lines.map((l, i) => finishLine(l, i === lines.length - 1));
  }
  const cl = clauses(t);
  let lines;
  const lab = cl[0] && cl[0].endsWith("：") && cl.length > 1 ? cl[0] : null;
  if (lab) {
    const labW = measure(lab), restCl = cl.slice(1), rest = restCl.join("");
    const restOneClause = restCl.length === 1 && !/[，：？！；]/.test(rest.slice(0, -1));
    const alone = restOneClause && measure(rest) <= cap && labW + measure(rest) > cap;
    lines = alone ? [lab, ...pack(restCl, cap, measure, parse)] : pack(cl, cap, measure, parse);   // 主標長、或後面是一句完整的話 → 主標自己一行；主標短 → 接後面塞滿第一行（偏好 1）
  } else lines = pack(cl, cap, measure, parse);
  // 放不下 → 縮字再排一次
  if (lines.some(l => measure(l.replace(/[，、；]$/, "")) > cap)) {
    let s = t; for (const [a, b] of Object.entries(SHRINK)) s = s.replace(a, b);
    if (s !== t) return autoBreak(s, { cap, measure, parse });
  }
  return lines.map((l, i) => finishLine(l, i === lines.length - 1));
}

function pack(cl, cap, measure, parse) {
  const lines = []; let cur = "";
  const flush = () => { if (cur) { lines.push(cur); cur = ""; } };
  for (const c of cl) {
    const w = s => measure(s.replace(/[，、；]$/, ""));
    if (cur && w(cur + c) <= cap) { cur += c; continue; }
    if (cur && w(c) > cap && w(cur) < cap - 3) {
      const parts = splitLong(cur + c, cap, measure, parse);        // 前面一句短、後面太長：整段一起排，塞滿第一行
      lines.push(...parts.slice(0, -1)); cur = parts[parts.length - 1]; continue;
    }
    flush();
    if (w(c) > cap) { const parts = splitLong(c, cap, measure, parse); lines.push(...parts.slice(0, -1)); cur = parts[parts.length - 1]; }
    else cur = c;
  }
  flush();
  // 不留孤字：最後一行太短（<4 字寬）就嘗試把上一行最後一句挪下來
  if (lines.length >= 2 && measure(lines[lines.length - 1]) < 4) {
    const prev = lines[lines.length - 2], cs = clauses(prev);
    if (cs.length >= 2) {
      const moved = cs.pop(); const rest = cs.join("");
      if (measure(moved + lines[lines.length - 1]) <= cap) { lines[lines.length - 2] = rest; lines[lines.length - 1] = moved + lines[lines.length - 1]; }
    }
  }
  return lines;
}
