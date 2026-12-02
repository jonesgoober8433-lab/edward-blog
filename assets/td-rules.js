// 視覺編輯 → Markdown（Turndown）時，保留「名字提示」與「左右滑動卡片」的寫法。
// 少了這兩條規則，存檔時 [[名字|簡介]] 會被洗成純文字、:::cards 會被拆散。
export function addSpecialRules(td) {
  // [[名字|簡介]]：畫面上是 <span class="who" data-tip="簡介">名字</span>
  td.addRule("who", {
    filter: n => n.nodeName === "SPAN" && n.classList.contains("who") && n.hasAttribute("data-tip"),
    replacement: (c, n) => `[[${n.textContent.trim()}|${n.getAttribute("data-tip")}]]`
  });
  // 卡片裡的凸排行：畫面上是 <div class="hang">，存回去還原成「標籤：內容」一行
  td.addRule("hang", {
    filter: n => n.nodeName === "DIV" && n.classList.contains("hang"),
    replacement: (c, n) => `\n${n.querySelector(".hk")?.textContent || ""}${td.turndown(n.querySelector(".hv")?.innerHTML || "").trim()}\n`
  });
  td.addRule("kv", {
    filter: n => n.nodeName === "DIV" && n.classList.contains("kv"),
    replacement: (c, n) => `\n${n.querySelector(".kv-k")?.textContent.trim() || ""}｜${n.querySelector(".kv-v")?.classList.contains("mu") ? "~" : ""}${td.turndown(n.querySelector(".kv-v")?.innerHTML || "").trim()}\n`
  });
  td.addRule("knote", { filter: n => n.nodeName === "DIV" && n.classList.contains("knote"), replacement: (c, n) => `\n※ ${td.turndown(n.innerHTML).trim()}\n` });
  td.addRule("hline", { filter: n => n.nodeName === "DIV" && n.classList.contains("hline"), replacement: c => `\n${c.trim()}\n` });
  // :::cards ／ === 標題 ／ :::：每張卡片的內文再轉一次
  td.addRule("cards", {
    filter: n => n.nodeName === "DIV" && n.classList.contains("cards"),
    replacement: (c, n) => {
      const slides = [...n.querySelectorAll(".cs")].map(s =>
        `=== ${(s.querySelector(".cs-title")?.textContent || "").trim()}\n${td.turndown(s.querySelector(".cs-body")?.innerHTML || "").replace(/\n{3,}/g, "\n\n").trim()}`);
      return `\n\n:::cards\n${slides.join("\n")}\n:::\n\n`;
    }
  });
}
