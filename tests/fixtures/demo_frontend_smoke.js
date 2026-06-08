const fs = require("fs");
const vm = require("vm");

const demoJsPath = process.argv[2];
if (!demoJsPath) {
  throw new Error("Missing demo.js path");
}

const demoJs = fs.readFileSync(demoJsPath, "utf8");

function stripTags(value) {
  return String(value)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

class FakeClassList {
  constructor(owner) {
    this.owner = owner;
    this.values = new Set();
  }

  add(...tokens) {
    tokens.filter(Boolean).forEach((token) => this.values.add(token));
    this.sync();
  }

  remove(...tokens) {
    tokens.filter(Boolean).forEach((token) => this.values.delete(token));
    this.sync();
  }

  toggle(token, force) {
    const next = force === undefined ? !this.values.has(token) : Boolean(force);
    if (next) {
      this.values.add(token);
    } else {
      this.values.delete(token);
    }
    this.sync();
    return next;
  }

  contains(token) {
    return this.values.has(token);
  }

  sync() {
    this.owner._className = [...this.values].join(" ");
  }
}

class FakeElement {
  constructor(tagName, opts = {}) {
    this.tagName = String(tagName).toUpperCase();
    this.id = opts.id || "";
    this.dataset = { ...(opts.dataset || {}) };
    this.style = {};
    this.hidden = false;
    this.parentNode = null;
    this.children = [];
    this.childNodes = [];
    this.listeners = new Map();
    this.attributes = new Map();
    this.classList = new FakeClassList(this);
    this._textContent = opts.textContent ?? "";
    this._innerHTML = opts.innerHTML ?? "";
    this._value = opts.value ?? "";
    this._className = "";
    this.tabIndex = -1;
  }

  get className() {
    return this._className;
  }

  set className(value) {
    this.classList.values = new Set(String(value || "").split(/\s+/).filter(Boolean));
    this.classList.sync();
  }

  get value() {
    return this._value;
  }

  set value(next) {
    this._value = String(next ?? "");
  }

  get textContent() {
    if (this.children.length) {
      return this.children.map((child) => child?.textContent || "").join(" ").replace(/\s+/g, " ").trim();
    }
    return this._textContent;
  }

  set textContent(next) {
    this._textContent = String(next ?? "");
    this._innerHTML = this._textContent;
    this.children = [];
    this.childNodes = [];
  }

  get innerHTML() {
    return this._innerHTML;
  }

  set innerHTML(next) {
    this._innerHTML = String(next ?? "");
    this._textContent = stripTags(this._innerHTML);
  }

  setAttribute(name, value) {
    const stringValue = String(value);
    this.attributes.set(name, stringValue);
    if (name === "id") this.id = stringValue;
    if (name === "class") this.className = stringValue;
    if (name === "value") this.value = stringValue;
    if (name.startsWith("data-")) {
      const key = name.slice(5).replace(/-([a-z])/g, (_, char) => char.toUpperCase());
      this.dataset[key] = stringValue;
    }
  }

  getAttribute(name) {
    if (name === "id") return this.id || null;
    if (name === "class") return this.className || null;
    if (name === "value") return this.value || null;
    if (name.startsWith("data-")) {
      const key = name.slice(5).replace(/-([a-z])/g, (_, char) => char.toUpperCase());
      return this.dataset[key] || null;
    }
    return this.attributes.get(name) || null;
  }

  addEventListener(type, listener) {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, []);
    }
    this.listeners.get(type).push(listener);
  }

  dispatchEvent(event) {
    const listeners = this.listeners.get(event.type) || [];
    event.target ||= this;
    event.currentTarget = this;
    for (const listener of listeners) {
      listener(event);
    }
    return !event.defaultPrevented;
  }

  appendChild(child) {
    return this.insertBefore(child, null);
  }

  insertBefore(child, before) {
    child.parentNode = this;
    const index = before ? this.children.indexOf(before) : -1;
    if (index >= 0) {
      this.children.splice(index, 0, child);
    } else {
      this.children.push(child);
    }
    this.childNodes = [...this.children];
    return child;
  }

  remove() {
    if (!this.parentNode) return;
    const index = this.parentNode.children.indexOf(this);
    if (index >= 0) {
      this.parentNode.children.splice(index, 1);
      this.parentNode.childNodes = [...this.parentNode.children];
    }
    this.parentNode = null;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  querySelectorAll(selector) {
    const matches = [];
    const visit = (node) => {
      if (!node || typeof node !== "object") return;
      if (matchesSelector(node, selector)) {
        matches.push(node);
      }
      (node.children || []).forEach(visit);
    };
    this.children.forEach(visit);
    return matches;
  }

  closest(selector) {
    if (matchesSelector(this, selector)) return this;
    return this.parentNode?.closest(selector) || null;
  }

  focus() {}
}

function matchesSelector(node, selector) {
  if (selector === ".symbol") return node.classList?.contains("symbol");
  if (selector === ".description") return node.classList?.contains("description");
  if (selector === ".subvalue") return node.classList?.contains("subvalue");
  if (selector === ".row-remove") return node.classList?.contains("row-remove");
  if (selector === "tr[data-symbol]") return node.tagName === "TR" && Boolean(node.dataset?.symbol);
  if (selector === "tbody tr[data-symbol]") return node.tagName === "TR" && Boolean(node.dataset?.symbol);
  return false;
}

function makeTextNode(text) {
  return { textContent: String(text ?? "") };
}

function makeCell(tag = "td") {
  return new FakeElement(tag);
}

function makeRow({
  symbol,
  name,
  weight,
  quantity,
  avgCost,
  livePrice,
  liveChange,
  value,
  pnl,
  removable = false,
}) {
  const row = new FakeElement("tr", { dataset: { symbol } });
  row.dataset.symbol = symbol;
  row.setAttribute("data-symbol", symbol);

  const identityCell = makeCell();
  const symbolSpan = new FakeElement("span", { textContent: symbol });
  symbolSpan.className = "symbol";
  const descriptionSpan = new FakeElement("span", { textContent: name });
  descriptionSpan.className = "description";
  descriptionSpan.dataset.company = symbol;
  identityCell.appendChild(symbolSpan);
  if (removable) {
    const removeButton = new FakeElement("button", { textContent: "−" });
    removeButton.className = "row-remove";
    removeButton.dataset.removeSymbol = symbol;
    removeButton.setAttribute("aria-label", `Remove ${symbol}`);
    identityCell.appendChild(removeButton);
  }
  identityCell.appendChild(descriptionSpan);

  const weightCell = makeCell("td");
  weightCell.textContent = weight;

  const qtyCell = makeCell("td");
  qtyCell.appendChild(makeTextNode(quantity));
  const avgSpan = new FakeElement("span", { textContent: `@ ${avgCost}` });
  avgSpan.className = "subvalue";
  qtyCell.appendChild(avgSpan);

  const liveCell = makeCell("td");
  liveCell.innerHTML = `${livePrice} <span class="${liveChange > 0 ? "gain" : "loss"}">${liveChange > 0 ? "+" : "-"}${Math.abs(liveChange).toFixed(1)}%</span>`;

  const valueCell = makeCell("td");
  valueCell.textContent = value;

  const pnlCell = makeCell("td");
  pnlCell.className = pnl > 0 ? "gain" : pnl < 0 ? "loss" : "";
  pnlCell.textContent = pnl;

  [identityCell, weightCell, qtyCell, liveCell, valueCell, pnlCell].forEach((cell) => {
    cell.parentNode = row;
  });
  row.children = [identityCell, weightCell, qtyCell, liveCell, valueCell, pnlCell];
  row.childNodes = [...row.children];

  row.remove = () => {
    if (!row.parentNode) return;
    const parent = row.parentNode;
    const index = parent.rows.indexOf(row);
    if (index >= 0) {
      parent.rows.splice(index, 1);
      parent.children = [...parent.rows];
      parent.childNodes = [...parent.rows];
    }
    row.parentNode = null;
  };

  return row;
}

function parseInsertedRow(markup) {
  const symbol = (markup.match(/data-symbol="([^"]+)"/) || [null, ""])[1];
  const tds = [...markup.matchAll(/<td>([\s\S]*?)<\/td>/g)].map((match) => match[1]);
  const description = stripTags((markup.match(/<span class="description"[^>]*>([\s\S]*?)<\/span>/) || [null, symbol])[1]) || symbol;
  const weight = stripTags(tds[1]);
  const quantity = stripTags(tds[2].split("<span class=\"subvalue\">")[0]);
  const avgCost = stripTags((tds[2].match(/<span class="subvalue">@ ([\s\S]*?)<\/span>/) || [null, ""])[1]).replace(/^@ /, "");
  const livePrice = stripTags(tds[3].split("<span")[0]);
  const liveChange = Number((tds[3].match(/([+-]?\d+(?:\.\d+)?)%/) || [null, "0"])[1]);
  const value = stripTags(tds[4]);
  const pnl = stripTags(tds[5]);
  return makeRow({
    symbol,
    name: description,
    weight,
    quantity,
    avgCost,
    livePrice,
    liveChange,
    value,
    pnl,
    removable: true,
  });
}

const positionsBody = new FakeElement("tbody", { id: "positions" });
positionsBody.rows = [
  makeRow({
    symbol: "XEI",
    name: "iShares S&P/TSX High Dividend ETF",
    weight: "31.4%",
    quantity: "1,032.50",
    avgCost: "$30.10",
    livePrice: "$39.05",
    liveChange: 0.8,
    value: "$40,318.63",
    pnl: "$9,251.20",
  }),
  makeRow({
    symbol: "NVDA",
    name: "NVIDIA Corp",
    weight: "18.7%",
    quantity: "84",
    avgCost: "$159.20",
    livePrice: "$219.51",
    liveChange: -1.2,
    value: "$18,438.84",
    pnl: "$5,066.04",
  }),
];
positionsBody.rows.forEach((row) => {
  row.parentNode = positionsBody;
});
positionsBody.children = [...positionsBody.rows];
positionsBody.childNodes = [...positionsBody.rows];
positionsBody.contains = (node) => positionsBody.rows.includes(node);
positionsBody.insertAdjacentHTML = (position, markup) => {
  if (position !== "beforeend") {
    throw new Error(`Unsupported insert position: ${position}`);
  }
  const row = parseInsertedRow(markup);
  row.parentNode = positionsBody;
  positionsBody.rows.push(row);
  positionsBody.children = [...positionsBody.rows];
  positionsBody.childNodes = [...positionsBody.rows];
  return row;
};
positionsBody.querySelectorAll = (selector) => (selector === "tr[data-symbol]" || selector === "tbody tr[data-symbol]" ? [...positionsBody.rows] : []);
positionsBody.querySelector = (selector) => {
  const exact = selector.match(/^#?positions tr\[data-symbol="([^"]+)"\]$/);
  if (exact) {
    return positionsBody.rows.find((row) => row.dataset.symbol === exact[1]) || null;
  }
  if (selector === "tr[data-symbol]" || selector === "tbody tr[data-symbol]") {
    return positionsBody.rows[0] || null;
  }
  return null;
};

const elements = new Map();
function register(id, tagName, props = {}) {
  const element = Object.assign(new FakeElement(tagName, { id }), props);
  element.id = id;
  elements.set(id, element);
  return element;
}

const language = register("demo-language", "select", { value: "en" });
const theme = register("demo-theme", "select", { value: "system" });
const addToggle = register("demo-add-toggle", "button");
addToggle.dataset.i18nAria = "addStock";
const addForm = register("demo-add-form", "form", {
  hidden: true,
  reset() {
    symbolInput.value = "";
    qtyInput.value = "";
    avgInput.value = "";
  },
});
const symbolInput = register("demo-stock-symbol", "input", { value: "" });
const qtyInput = register("demo-stock-qty", "input", { value: "" });
const avgInput = register("demo-stock-avg", "input", { value: "" });
const suggestions = register("demo-symbol-suggestions", "datalist");
const symbolHints = register("demo-symbol-hints", "div");
const toast = register("toast", "div");
const totalValue = register("demo-total-value", "strong", { textContent: "$128,420.55" });
const positionValue = register("demo-position-value", "strong", { textContent: "$116,880.10" });
const cashBalance = register("demo-cash-balance", "strong", { textContent: "$11,540.45" });
const dailyGain = register("demo-daily-gain", "strong", { textContent: "+$1,284.35" });
const income = register("demo-income", "strong", { textContent: "$2,184.20" });
const detailOverlay = register("detail-overlay", "div");
const detailPanel = register("detail-panel", "aside");
const detailClose = register("detail-close", "button");
const detailLoading = register("detail-loading", "div");
const detailError = register("detail-error", "div");
const detailBody = register("detail-body", "div");
const detailIndicators = register("detail-indicators", "div");
const detailSummary = register("detail-summary", "section");
const detailAnalyst = register("detail-analyst", "section");
const detailHeader = register("detail-header", "header");
const titleNode = register("demo-title", "h1", { textContent: "Portfolio Workspace" });
titleNode.dataset.i18n = "title";
const addHint = register("demo-add-hint", "p", {
  textContent: "Type a ticker only. The company name and live price are looked up automatically.",
});
addHint.dataset.i18n = "addStockHint";
const themeSystem = register("theme-system-option", "option", { textContent: "System" });
themeSystem.dataset.i18n = "themeSystem";

const i18nNodes = [titleNode, addHint, themeSystem];
const ariaNodes = [addToggle];

const document = {
  documentElement: { lang: "", dataset: {} },
  querySelector(selector) {
    const idMap = {
      "#demo-language": language,
      "#demo-theme": theme,
      "#demo-add-toggle": addToggle,
      "#demo-add-form": addForm,
      "#demo-stock-symbol": symbolInput,
      "#demo-stock-qty": qtyInput,
      "#demo-stock-avg": avgInput,
      "#positions": positionsBody,
      "#demo-symbol-suggestions": suggestions,
      "#demo-symbol-hints": symbolHints,
      "#toast": toast,
      "#demo-total-value": totalValue,
      "#demo-position-value": positionValue,
      "#demo-cash-balance": cashBalance,
      "#demo-daily-gain": dailyGain,
      "#demo-income": income,
      "#detail-overlay": detailOverlay,
      "#detail-panel": detailPanel,
      "#detail-close": detailClose,
      "#detail-loading": detailLoading,
      "#detail-error": detailError,
      "#detail-body": detailBody,
      "#detail-indicators": detailIndicators,
      "#detail-summary": detailSummary,
      "#detail-analyst": detailAnalyst,
      "#detail-header": detailHeader,
    };
    if (idMap[selector]) return idMap[selector];
    const exact = selector.match(/^#positions tr\[data-symbol="([^"]+)"\]$/);
    if (exact) {
      return positionsBody.rows.find((row) => row.dataset.symbol === exact[1]) || null;
    }
    if (selector === "#positions tr[data-symbol]" || selector === "tbody tr[data-symbol]") {
      return positionsBody.rows[0] || null;
    }
    return null;
  },
  querySelectorAll(selector) {
    if (selector === "[data-i18n]") return [...i18nNodes];
    if (selector === "[data-i18n-aria]") return [...ariaNodes];
    if (selector === "#positions tr[data-symbol]" || selector === "tbody tr[data-symbol]") return [...positionsBody.rows];
    return [];
  },
  createElement(tagName) {
    return new FakeElement(tagName);
  },
  addEventListener() {},
};

const storage = new Map();
const localStorage = {
  getItem(key) {
    return storage.has(key) ? storage.get(key) : null;
  },
  setItem(key, value) {
    storage.set(key, String(value));
  },
};

const searchResponses = new Map([
  ["AA", [
    { symbol: "AAPL", name: "Apple Inc." },
    { symbol: "AAB", name: "Advance Auto Parts, Inc." },
  ]],
  ["AAPL", [
    { symbol: "AAPL", name: "Apple Inc." },
  ]],
]);

async function fetchStub(url) {
  const parsed = new URL(url, "http://127.0.0.1:8000");
  if (parsed.pathname === "/market/search") {
    const query = (parsed.searchParams.get("query") || "").toUpperCase();
    return {
      ok: true,
      json: async () => searchResponses.get(query) || [],
    };
  }
  if (parsed.pathname === "/market/quotes") {
    const symbols = (parsed.searchParams.get("symbols") || "").toUpperCase();
    if (symbols === "AAPL") {
      return {
        ok: true,
        json: async () => [{ symbol: "AAPL", price: 312.34 }],
      };
    }
    return { ok: true, json: async () => [] };
  }
  return { ok: false, status: 404, json: async () => ({}) };
}

const timers = [];
const intervals = [];
const context = vm.createContext({
  window: null,
  self: null,
  globalThis: null,
  document,
  localStorage,
  fetch: fetchStub,
  console,
  setTimeout(fn) {
    timers.push(fn);
    return timers.length;
  },
  clearTimeout() {},
  setInterval(fn) {
    intervals.push(fn);
    return intervals.length;
  },
  clearInterval() {},
  performance: { now: () => 1000 },
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  navigator: { serviceWorker: { getRegistrations: async () => [] } },
  createDetailPanelController: () => ({
    bind() {},
    refresh() {},
    getCurrentSymbol() {
      return null;
    },
    close() {},
    updateCurrentDetail() {},
  }),
  URL,
  Promise,
  Math,
  Date,
  Number,
  String,
  Array,
  Object,
  RegExp,
  Map,
  Set,
  JSON,
  Boolean,
  parseFloat,
  parseInt,
  isFinite,
  HTMLElement: FakeElement,
  Node: FakeElement,
});

context.window = context;
context.self = context;
context.globalThis = context;

vm.runInContext(demoJs, context, { filename: "demo.js" });

function flushTimers() {
  while (timers.length) {
    const timer = timers.shift();
    timer();
  }
}

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
}

async function run() {
  flushTimers();
  await flushMicrotasks();

  const initialRows = positionsBody.rows.length;
  const initialLanguage = document.documentElement.lang;
  const initialTitle = titleNode.textContent;
  const initialIntervalCount = intervals.length;
  const initialLive = positionsBody.rows[0].children[3].textContent;

  language.value = "zh-Hans";
  language.dispatchEvent({ type: "change", target: language });
  const translatedTitle = titleNode.textContent;
  const translatedAria = addToggle.getAttribute("aria-label");

  symbolInput.value = "AA";
  symbolInput.dispatchEvent({ type: "input", target: symbolInput });
  if (typeof context.refreshSymbolSuggestions !== "function") {
    throw new Error("refreshSymbolSuggestions was not exposed");
  }
  await context.refreshSymbolSuggestions("AA");
  await flushMicrotasks();
  const suggestionsMarkup = suggestions.innerHTML;
  const hintsMarkup = context.document.querySelector("#demo-symbol-hints")?.innerHTML || "";

  symbolInput.value = "AAPL";
  qtyInput.value = "2";
  avgInput.value = "100";
  await addForm.listeners.get("submit")[0]({
    type: "submit",
    preventDefault() {},
    target: addForm,
  });
  await flushMicrotasks();
  const rowsAfterAdd = positionsBody.rows.length;
  const addedRow = positionsBody.rows.find((row) => row.dataset.symbol === "AAPL");
  if (!addedRow) {
    throw new Error("Added row was not inserted");
  }
  const addedName = addedRow.children[0].querySelector(".description")?.textContent || "";
  const removeButton = addedRow.querySelector(".row-remove");
  if (!removeButton) {
    throw new Error("Remove button was not added");
  }
  removeButton.dispatchEvent({
    type: "click",
    target: removeButton,
    preventDefault() {},
    stopPropagation() {},
  });
  const rowsAfterRemove = positionsBody.rows.length;

  context.simulateRowTick(positionsBody.rows[0], 0);
  const updatedLive = positionsBody.rows[0].children[3].textContent;

  return {
    initialRows,
    rowsAfterAdd,
    rowsAfterRemove,
    initialLanguage,
    translatedLanguage: document.documentElement.lang,
    initialTitle,
    translatedTitle,
    translatedAria,
    suggestionsMarkup,
    hintsMarkup,
    initialIntervalCount,
    initialLive,
    updatedLive,
    addedName,
  };
}

run()
  .then((result) => {
    process.stdout.write(JSON.stringify(result));
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
