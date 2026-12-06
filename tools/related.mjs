// 延伸閱讀：挑 3 篇「同標籤多、同分類」的公開文章（網站互動版與給 AI 看的靜態頁共用同一套規則）
export function pickRelated(cur, all, n = 3) {
  const tags = new Set(cur.tags || []);
  const score = p => 2 * (p.tags || []).filter(t => tags.has(t)).length + (p.category && p.category === cur.category ? 1 : 0);
  return (all || [])
    .filter(p => p.id !== cur.id && p.title && (p.visibility || "public") !== "members" && (!p.status || p.status === "published"))
    .map(p => ({ p, s: score(p) }))
    .sort((a, b) => b.s - a.s || (b.p.publishedAt || 0) - (a.p.publishedAt || 0))
    .slice(0, n).map(x => x.p);
}
