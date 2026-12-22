// 首頁與商品頁共用的函式；不碰畫面的部分 Node 可直接測。試算表內容一律當成不可信資料。
const BOOK_COLUMNS = ["學制", "縣市", "學校", "年級", "科目", "版本", "書名", "商品連結"];

function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  // 引號沒收尾時，後面的列會全被吞進同一格，寧可報錯
  if (quoted) throw new Error(`第 ${rows.length + 1} 列的引號沒有成對`);
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// 欄位缺少就丟錯；缺值的列略過並計數。商品連結可以空白（書卡不可點）。
function toBooks(text) {
  const [header = [], ...rows] = parseCsv(text);
  if (!text.trim()) return { items: [], skipped: 0 };
  const names = header.map(name => name.trim());
  const missing = BOOK_COLUMNS.filter(name => !names.includes(name));
  if (missing.length) throw new Error(`缺少欄位：${missing.join("、")}`);
  const items = [];
  let skipped = 0;
  for (const row of rows) {
    if (row.every(value => !value.trim())) continue;
    const item = Object.fromEntries(BOOK_COLUMNS.map(name => [name, (row[names.indexOf(name)] || "").trim()]));
    if (BOOK_COLUMNS.slice(0, -1).some(name => !item[name])) skipped++;
    else items.push(item);
  }
  return { items, skipped };
}

// 前 depth 層的選擇都符合的資料；沒選的層不限制
function matchingItems(items, levels, picked, depth) {
  return items.filter(item => levels.slice(0, depth).every((level, i) => !picked[i] || item[level.key] === picked[i]));
}

function isWebLink(value) {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

// 可以放進商品按鈕的連結：http/https，或本站的虛構商品頁
function isProductLink(value) {
  return value.startsWith("/product/") || value.startsWith("product.html?") || isWebLink(value);
}

// 虛構商品頁的網址一律由該列資料產生，書名有 + 或 & 也不會壞
function productHref(book) {
  if (book["商品連結"].startsWith("/product/")) return (document.referrer ? new URL(document.referrer).origin : "") + book["商品連結"];
  if (!book["商品連結"].startsWith("product.html?")) return book["商品連結"];
  return "product.html?" + new URLSearchParams({ book: book["書名"], subject: book["科目"], version: book["版本"] });
}

// 書名、科目、版本都相同才算同一個商品
function sameProduct(items, search) {
  const wanted = new URLSearchParams(search);
  return items.filter(book => book["書名"] === wanted.get("book") && book["科目"] === wanted.get("subject") && book["版本"] === wanted.get("version"));
}

async function loadBooks(url) {
  const unreadable = "讀不到書籍資料。請確認試算表已設為「知道連結的任何人可檢視」，再重新整理。";
  let text;
  try {
    const response = await fetch(url, { cache: "no-store", credentials: "omit" });
    // 沒開分享權限時，Google 回的是登入頁而不是 CSV
    if (!response.ok || !(response.headers.get("content-type") || "").includes("csv")) throw new Error();
    text = await response.text();
  } catch {
    throw new Error(unreadable);
  }
  try {
    return toBooks(text);
  } catch (error) {
    throw new Error(`資料格式有誤，${error.message}`);
  }
}

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

// 同一個名稱永遠是同一個顏色；顏色只從這組低彩度色票挑
const PALETTE = ["#1f4d3d", "#7a3330", "#24405c", "#8a6a2f", "#5a3b57", "#2f5d62"];

function colored(node, name) {
  node.setAttribute("aria-hidden", "true");
  node.style.setProperty("--c", PALETTE[[...name].reduce((sum, c) => (sum * 31 + c.codePointAt(0)) % 997, 0) % PALETTE.length]);
  return node;
}

function avatar(name) {
  return colored(el("i", [...name][0], "avatar"), name);
}

function cover(subject, version) {
  const node = colored(el("div", undefined, "cover"), subject);
  node.append(el("span", subject), el("small", version));
  return node;
}

if (typeof module !== "undefined") module.exports = { parseCsv, toBooks, matchingItems, isWebLink, isProductLink, productHref, sameProduct };
