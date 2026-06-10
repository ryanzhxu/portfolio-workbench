const els = {
  status: document.querySelector("#status"),
  refresh: document.querySelector("#refresh"),
  language: document.querySelector("#language"),
  theme: document.querySelector("#theme"),
  refreshInterval: document.querySelector("#refresh-interval"),
  totalValue: document.querySelector("#total-value"),
  positionValue: document.querySelector("#position-value"),
  cashBalance: document.querySelector("#cash-balance"),
  dailyGain: document.querySelector("#daily-gain"),
  unrealized: document.querySelector("#unrealized-pnl"),
  realized: document.querySelector("#realized-pnl"),
  dividends: document.querySelector("#dividends"),
  reportDate: document.querySelector("#report-date"),
  positions: document.querySelector("#positions"),
  suggestions: document.querySelector("#suggestions"),
  research: document.querySelector("#research"),
  disclaimer: document.querySelector("#disclaimer"),
  news: document.querySelector("#news"),
  toast: document.querySelector("#toast"),
  riskLevel: document.querySelector("#risk-level"),
  riskRadar: document.querySelector("#risk-radar"),
  scenarios: document.querySelector("#scenarios"),
  alerts: document.querySelector("#alerts"),
  dailyMemo: document.querySelector("#daily-memo"),
  suggestionHistory: document.querySelector("#suggestion-history"),
  taxView: document.querySelector("#tax-view"),
  regtechForm: document.querySelector("#regtech-form"),
  entityName: document.querySelector("#entity-name"),
  jurisdiction: document.querySelector("#jurisdiction"),
  regtechRisk: document.querySelector("#regtech-risk"),
  regtechResult: document.querySelector("#regtech-result"),
};

const translations = {
  en: {
    eyebrow: "IBKR Portfolio",
  dashboard: "Dashboard",
    liveDashboard: "Live Dashboard",
    language: "Language",
    theme: "Theme",
    themeSystem: "System",
    themeLight: "Light",
    themeDark: "Dark",
    autoRefresh: "Auto refresh",
    refreshOff: "Off",
    refresh30s: "30s",
    refresh60s: "60s",
    refresh5m: "5m",
    loading: "Loading",
    updated: "Updated",
    error: "Error",
    refresh: "Refresh",
    totalValue: "Total value",
    positionValue: "Position value",
    cashBalance: "Cash",
    dailyGain: "Daily gain",
    unrealizedPnl: "Unrealized P&L",
    realizedPnl: "Realized P&L",
    dividends: "Dividends",
    positions: "Positions",
    symbol: "Symbol",
    weight: "Weight",
    qty: "Qty",
    qtyAvg: "Qty / Avg",
    live: "Live",
    value: "Value",
    pnl: "P&L",
    suggestions: "Suggestions",
    research: "Research",
    aiEnabled: "AI research",
    aiDisabled: "AI not configured",
    macroThemes: "Macro themes",
    fetchedSuccess: "Results fetched successfully.",
    riskRadar: "Risk Radar",
    scenarios: "Scenarios",
    alerts: "Alerts",
    dailyMemo: "Daily Memo",
    suggestionHistory: "Suggestion History",
    taxView: "Tax / Accounts",
    noHistory: "No suggestion history yet.",
    news: "News",
    regtechDemo: "RegTech Demo",
    screen: "Screen",
    noPositions: "No IBKR positions loaded yet.",
    noSuggestions: "No suggestions yet.",
    noNews: "No news returned.",
    noReportDate: "No positions",
    riskLow: "LOW",
    riskMedium: "MEDIUM",
    riskHigh: "HIGH",
    indicators: "Indicators",
    detailCurrentPrice: "Current price",
    detailUnrealizedPnl: "Unrealized P&L",
    detailUnable: "Unable to load indicators",
    detailRetry: "Retry",
    detailNoIndicators: "No technical history available.",
    detailAIAnalysis: "AI Analysis",
    detailVoteBreakdown: "Vote breakdown",
    detailDirection: "Direction",
    detailConfidence: "Confidence",
    REVIEW_TRIM: "REVIEW_TRIM",
    REVIEW_THESIS: "REVIEW_THESIS",
    WATCH_VOLATILITY: "WATCH_VOLATILITY",
    HOLD_MONITOR: "HOLD_MONITOR",
  },
  "zh-Hans": {
    eyebrow: "IBKR 投资组合",
  dashboard: "仪表盘",
    liveDashboard: "实时仪表盘",
    language: "语言",
    theme: "主题",
    themeSystem: "跟随系统",
    themeLight: "浅色",
    themeDark: "深色",
    autoRefresh: "自动刷新",
    refreshOff: "关闭",
    refresh30s: "30 秒",
    refresh60s: "60 秒",
    refresh5m: "5 分钟",
    loading: "加载中",
    updated: "已更新",
    error: "错误",
    refresh: "刷新",
    totalValue: "总市值",
    positionValue: "持仓市值",
    cashBalance: "现金",
    dailyGain: "日内盈亏",
    unrealizedPnl: "未实现盈亏",
    realizedPnl: "已实现盈亏",
    dividends: "股息",
    positions: "持仓",
    symbol: "代码",
    weight: "权重",
    qty: "数量",
    qtyAvg: "数量 / 均价",
    live: "实时",
    value: "市值",
    pnl: "盈亏",
    suggestions: "建议",
    research: "研究",
    aiEnabled: "AI 研究",
    aiDisabled: "未配置 AI",
    macroThemes: "宏观主题",
    fetchedSuccess: "结果已成功获取。",
    riskRadar: "风险雷达",
    scenarios: "情景",
    alerts: "提醒",
    dailyMemo: "每日摘要",
    suggestionHistory: "建议历史",
    taxView: "税务 / 账户",
    noHistory: "暂无建议历史。",
    news: "新闻",
    regtechDemo: "监管科技演示",
    screen: "筛查",
    noPositions: "还没有加载 IBKR 持仓。",
    noSuggestions: "暂无建议。",
    noNews: "暂无新闻。",
    noReportDate: "无持仓",
    riskLow: "低风险",
    riskMedium: "中风险",
    riskHigh: "高风险",
    indicators: "指标",
    detailCurrentPrice: "当前价格",
    detailUnrealizedPnl: "未实现盈亏",
    detailUnable: "无法加载指标",
    detailRetry: "重试",
    detailNoIndicators: "暂无可用技术历史。",
    detailAIAnalysis: "AI 分析",
    detailVoteBreakdown: "投票结果",
    detailDirection: "方向",
    detailConfidence: "置信度",
    REVIEW_TRIM: "检查减仓",
    REVIEW_THESIS: "复核投资逻辑",
    WATCH_VOLATILITY: "关注波动",
    HOLD_MONITOR: "持有观察",
  },
  "zh-Hant": {
    eyebrow: "IBKR 投資組合",
  dashboard: "儀表板",
    liveDashboard: "即時儀表板",
    language: "語言",
    theme: "主題",
    themeSystem: "跟隨系統",
    themeLight: "淺色",
    themeDark: "深色",
    autoRefresh: "自動重新整理",
    refreshOff: "關閉",
    refresh30s: "30 秒",
    refresh60s: "60 秒",
    refresh5m: "5 分鐘",
    loading: "載入中",
    updated: "已更新",
    error: "錯誤",
    refresh: "重新整理",
    totalValue: "總市值",
    positionValue: "持倉市值",
    cashBalance: "現金",
    dailyGain: "日內盈虧",
    unrealizedPnl: "未實現盈虧",
    realizedPnl: "已實現盈虧",
    dividends: "股息",
    positions: "持倉",
    symbol: "代號",
    weight: "權重",
    qty: "數量",
    qtyAvg: "數量 / 均價",
    live: "即時",
    value: "市值",
    pnl: "盈虧",
    suggestions: "建議",
    research: "研究",
    aiEnabled: "AI 研究",
    aiDisabled: "未設定 AI",
    macroThemes: "宏觀主題",
    fetchedSuccess: "結果已成功取得。",
    riskRadar: "風險雷達",
    scenarios: "情境",
    alerts: "提醒",
    dailyMemo: "每日摘要",
    suggestionHistory: "建議歷史",
    taxView: "稅務 / 帳戶",
    noHistory: "暫無建議歷史。",
    news: "新聞",
    regtechDemo: "監管科技示範",
    screen: "篩查",
    noPositions: "尚未載入 IBKR 持倉。",
    noSuggestions: "暫無建議。",
    noNews: "暫無新聞。",
    noReportDate: "無持倉",
    riskLow: "低風險",
    riskMedium: "中風險",
    riskHigh: "高風險",
    indicators: "指標",
    detailCurrentPrice: "現價",
    detailUnrealizedPnl: "未實現盈虧",
    detailUnable: "無法載入指標",
    detailRetry: "重試",
    detailNoIndicators: "暫無可用技術歷史。",
    detailAIAnalysis: "AI 分析",
    detailVoteBreakdown: "投票結果",
    detailDirection: "方向",
    detailConfidence: "信心",
    REVIEW_TRIM: "檢查減倉",
    REVIEW_THESIS: "複核投資邏輯",
    WATCH_VOLATILITY: "關注波動",
    HOLD_MONITOR: "持有觀察",
  },
};

let state = {
  data: null,
  language: localStorage.getItem("language") || "en",
  theme: localStorage.getItem("theme") || "system",
  refreshInterval: Number(localStorage.getItem("refreshInterval") || (window.location.pathname.includes("/live") ? "30000" : "60000")),
};
const isLivePage = window.location.pathname.includes("/live");
let isLoading = false;
let autoRefreshTimer = null;
const detailPanel = createDetailPanelController({
  t,
  loadDetail: async (symbol) => getJson(`/positions/${encodeURIComponent(symbol)}/detail`),
  getDisplayName: (detail) => {
    if (state.language === "zh-Hans" || state.language === "zh-Hant") {
      return detail.name_zh || detail.name || detail.symbol;
    }
    return detail.name || detail.name_zh || detail.symbol;
  },
});
detailPanel.bind();

const companyNames = {
  "zh-Hans": {
    AAPL: "苹果公司",
    APLD: "Applied Digital 公司",
    "BRK B": "伯克希尔哈撒韦 B 类",
    COST: "好市多",
    GOOG: "Alphabet C 类",
    LRCX: "泛林集团",
    META: "Meta Platforms A 类",
    MSFT: "微软",
    NFLX: "奈飞",
    NVDA: "英伟达",
    NVTS: "Navitas 半导体",
    RTX: "RTX 公司",
    "T 4 3/4 05/15/55": "美国国债 4.75% 2055-05-15",
    TSLA: "特斯拉",
    XEI: "iShares 标普/多伦多高股息 ETF",
  },
  "zh-Hant": {
    AAPL: "蘋果公司",
    APLD: "Applied Digital 公司",
    "BRK B": "波克夏海瑟威 B 類",
    COST: "好市多",
    GOOG: "Alphabet C 類",
    LRCX: "科林研發",
    META: "Meta Platforms A 類",
    MSFT: "微軟",
    NFLX: "Netflix",
    NVDA: "輝達",
    NVTS: "Navitas 半導體",
    RTX: "RTX 公司",
    "T 4 3/4 05/15/55": "美國國債 4.75% 2055-05-15",
    TSLA: "特斯拉",
    XEI: "iShares 標普/多倫多高股息 ETF",
  },
};

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

const number = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
});

els.language.value = state.language;
els.theme.value = state.theme;
els.refreshInterval.value = String(state.refreshInterval);
applyTheme();
applyLanguage();
if (isLivePage) {
  document.title = t("liveDashboard");
  const heading = document.querySelector("h1[data-i18n='dashboard']");
  if (heading) {
    heading.textContent = t("liveDashboard");
  }
}
scheduleAutoRefresh();

els.refresh.addEventListener("click", () => loadDashboard({ notify: true }));
els.language.addEventListener("change", () => {
  state.language = els.language.value;
  localStorage.setItem("language", state.language);
  applyLanguage();
  renderAll();
  detailPanel.refresh();
});
els.theme.addEventListener("change", () => {
  state.theme = els.theme.value;
  localStorage.setItem("theme", state.theme);
  applyTheme();
});
els.refreshInterval.addEventListener("change", () => {
  state.refreshInterval = Number(els.refreshInterval.value);
  localStorage.setItem("refreshInterval", String(state.refreshInterval));
  scheduleAutoRefresh();
});
els.regtechForm.addEventListener("submit", screenEntity);
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);

loadDashboard();
screenEntity(new Event("submit"));

async function loadDashboard(options = {}) {
  if (isLoading) return;
  isLoading = true;
  setStatus(t("loading"));
  try {
    const data = await getJson("/dashboard/overview");
    state.data = data;
    renderAll();
    if (detailPanel.getCurrentSymbol()) {
      detailPanel.reload();
    }
    const marketState = String(data?.summary?.market_state || "").toUpperCase();
    const marketStateLabel = marketState && isLivePage ? ` · ${marketState}` : "";
    setStatus(`${t("updated")}${marketStateLabel}`);
    if (options.notify) {
      showToast(t("fetchedSuccess"));
    }
  } catch (error) {
    setStatus(t("error"));
    els.positions.innerHTML = `<tr><td colspan="6" class="empty">${escapeHtml(error.message)}</td></tr>`;
    if (options.notify) {
      showToast(error.message, { error: true });
    }
  } finally {
    isLoading = false;
  }
}

async function screenEntity(event) {
  event.preventDefault();
  try {
    const result = await postJson("/regtech/screen", {
      entity_name: els.entityName.value,
      jurisdiction: els.jurisdiction.value,
      identifiers: {},
    });
    els.regtechRisk.textContent = `${riskLabel(result.risk_level)} ${result.risk_score}`;
    els.regtechRisk.className =
      result.risk_level === "high" ? "badge loss" : result.risk_level === "medium" ? "badge warn" : "badge";
    els.regtechResult.innerHTML = `
      <div>${escapeHtml(result.checks.join(" | "))}</div>
      <div>${escapeHtml(result.recommended_next_steps.join(" | "))}</div>
    `;
  } catch (error) {
    els.regtechRisk.textContent = "Error";
    els.regtechResult.textContent = error.message;
  }
}

function renderAll() {
  if (!state.data) return;
  renderMetrics(state.data);
  renderPositions(state.data.positions || []);
  renderResearch(state.data.research || {});
  renderSuggestions(state.data.suggestions || [], state.data.suggestion_disclaimer || "");
  renderNews(state.data.news || []);
  renderExperience(state.data.experience || {});
  updateSuggestionHistory(state.data.suggestions || []);
  renderSuggestionHistory();
}

function renderMetrics(data) {
  const summary = data.summary || {};
  const pnl = data.pnl || {};
  const income = data.income || {};
  els.totalValue.textContent = formatMoney(summary.total_value);
  els.positionValue.textContent = formatMoney(summary.total_position_value);
  els.cashBalance.textContent = formatMoney(summary.cash_balance);
  els.dailyGain.textContent = formatMoney(summary.daily_gain);
  els.dailyGain.className = tone(summary.daily_gain);
  els.unrealized.textContent = formatMoney(summary.total_unrealized_pnl);
  els.unrealized.className = tone(summary.total_unrealized_pnl);
  els.realized.textContent = formatMoney(pnl.net_pnl);
  els.realized.className = tone(pnl.net_pnl);
  els.dividends.textContent = formatMoney(income.total_dividends);
  els.reportDate.textContent = summary.report_date || t("noReportDate");
}

function renderPositions(positions) {
  if (!positions.length) {
    els.positions.innerHTML = `<tr><td colspan="6" class="empty">${t("noPositions")}</td></tr>`;
    return;
  }
  els.positions.innerHTML = positions
    .map((position) => {
      const quote = position.quote || {};
      const rowTone = tone(position.daily_gain || quote.change_percent);
      const rowClass = rowTone === "gain" ? "row-gain" : rowTone === "loss" ? "row-loss" : "";
      return `
        <tr class="${rowClass}" data-symbol="${escapeAttribute(position.symbol)}" tabindex="0" role="button" aria-label="${escapeAttribute(position.symbol)}">
          <td>
            <span class="symbol">${escapeHtml(position.symbol)}</span>
            <span class="description">${escapeHtml(displayCompanyName(position))}</span>
          </td>
          <td>${formatPercent(position.weight_percent)}</td>
          <td>
            ${formatNumber(position.quantity)}
            <span class="subvalue">@ ${formatMoney(position.average_cost)}</span>
          </td>
          <td>
            ${formatMoney(quote.price)}
            <span class="${tone(quote.change_percent)}">${formatPercent(quote.change_percent)}</span>
          </td>
          <td>${formatMoney(position.position_value)}</td>
          <td class="${tone(position.unrealized_pnl)}">${formatMoney(position.unrealized_pnl)}</td>
        </tr>
      `;
    })
    .join("");
}

function renderSuggestions(suggestions, disclaimer) {
  els.disclaimer.textContent = disclaimer;
  if (!suggestions.length) {
    els.suggestions.innerHTML = `<div class="empty">${t("noSuggestions")}</div>`;
    return;
  }
  els.suggestions.innerHTML = suggestions
    .map(
      (item) => `
        <article class="item">
          <h3>${escapeHtml(item.symbol)} <span class="badge">${escapeHtml(actionLabel(item.action))}</span></h3>
          <p>${escapeHtml(item.rationale)}</p>
        </article>
      `,
    )
    .join("");
}

function renderResearch(research) {
  const summary = research.summary || "";
  const themes = research.macro_themes || [];
  const status = research.is_ai_enriched ? t("aiEnabled") : t("aiDisabled");
  const model = research.model_used ? ` · ${escapeHtml(research.model_used)}` : "";
  els.research.innerHTML = `
    <div><strong>${escapeHtml(status)}</strong>${model}</div>
    ${summary ? `<div>${escapeHtml(summary)}</div>` : ""}
    ${
      themes.length
        ? `<div class="theme-list">${themes
            .map((theme) => `<span class="badge">${escapeHtml(theme)}</span>`)
            .join("")}</div>`
        : ""
    }
  `;
}

function renderNews(items) {
  if (!items.length) {
    els.news.innerHTML = `<div class="empty">${t("noNews")}</div>`;
    return;
  }
  els.news.innerHTML = items
    .slice(0, 8)
    .map(
      (item) => `
        <article class="item">
          <h3><a href="${escapeAttribute(item.link)}" target="_blank" rel="noreferrer">${escapeHtml(item.title)}</a></h3>
          <p>${escapeHtml(item.source || "")}</p>
        </article>
      `,
    )
    .join("");
}

function renderExperience(experience) {
  const radar = experience.risk_radar || {};
  els.riskLevel.textContent = radar.level ? radar.level.toUpperCase() : "--";
  els.riskLevel.className =
    radar.level === "high" ? "badge loss" : radar.level === "medium" ? "badge warn" : "badge";
  els.riskRadar.innerHTML = `
    <div class="compact-row"><strong>Score:</strong> ${escapeHtml(radar.score ?? "--")}</div>
    ${renderList(radar.flags || [])}
    ${renderMap("Currency", radar.currency_exposure || {})}
    ${renderMap("Assets", radar.asset_exposure || {})}
  `;

  els.scenarios.innerHTML = (experience.scenarios || [])
    .map(
      (item) => `
        <div class="compact-row">
          <strong>${escapeHtml(item.name)}</strong> · ${escapeHtml(item.impact)}
          <div>${escapeHtml(item.why)}</div>
          <div>${escapeHtml(item.watch)}</div>
        </div>
      `,
    )
    .join("");

  els.alerts.innerHTML = (experience.alerts || [])
    .map(
      (item) => `
        <div class="compact-row">
          <strong>${escapeHtml(item.title)}</strong>
          <div>${escapeHtml(item.detail)}</div>
        </div>
      `,
    )
    .join("");

  els.dailyMemo.innerHTML = `<div class="compact-row">${escapeHtml(experience.memo || "")}</div>`;

  const tax = experience.tax_accounts || {};
  els.taxView.innerHTML = `
    ${(tax.accounts || [])
      .map(
        (item) => `
          <div class="compact-row">
            <strong>${escapeHtml(item.account)}</strong>
            <div>${formatMoney(item.position_value)}</div>
          </div>
        `,
      )
      .join("")}
    ${renderList(tax.tax_prompts || [])}
  `;
}

function updateSuggestionHistory(suggestions) {
  if (!suggestions.length) return;
  const history = getSuggestionHistory();
  const snapshot = {
    at: new Date().toLocaleString(),
    items: suggestions.slice(0, 3).map((item) => `${item.symbol}: ${actionLabel(item.action)}`),
  };
  const key = JSON.stringify(snapshot.items);
  if (history[0]?.key === key) return;
  history.unshift({ ...snapshot, key });
  localStorage.setItem("suggestionHistory", JSON.stringify(history.slice(0, 8)));
}

function renderSuggestionHistory() {
  const history = getSuggestionHistory();
  if (!history.length) {
    els.suggestionHistory.innerHTML = `<div class="empty">${t("noHistory")}</div>`;
    return;
  }
  els.suggestionHistory.innerHTML = history
    .slice(0, 5)
    .map(
      (entry) => `
        <div class="compact-row">
          <strong>${escapeHtml(entry.at)}</strong>
          <div>${escapeHtml(entry.items.join(" | "))}</div>
        </div>
      `,
    )
    .join("");
}

function getSuggestionHistory() {
  try {
    return JSON.parse(localStorage.getItem("suggestionHistory") || "[]");
  } catch {
    return [];
  }
}

function renderList(items) {
  return items.map((item) => `<div class="compact-row">${escapeHtml(item)}</div>`).join("");
}

function renderMap(label, values) {
  const rows = Object.entries(values);
  if (!rows.length) return "";
  return `
    <div class="compact-row">
      <strong>${escapeHtml(label)}</strong>
      <div>${rows.map(([key, value]) => `${escapeHtml(key)} ${escapeHtml(value)}%`).join(" | ")}</div>
    </div>
  `;
}

async function getJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} failed with ${response.status}`);
  return response.json();
}

async function postJson(path, body) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${path} failed with ${response.status}`);
  return response.json();
}

function setStatus(value) {
  els.status.textContent = value;
}

function showToast(message, options = {}) {
  els.toast.textContent = message;
  els.toast.className = options.error ? "toast show error" : "toast show";
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => {
    els.toast.className = "toast";
  }, 4200);
}

function scheduleAutoRefresh() {
  if (autoRefreshTimer) {
    clearInterval(autoRefreshTimer);
    autoRefreshTimer = null;
  }
  if (!state.refreshInterval) return;
  autoRefreshTimer = setInterval(() => {
    if (document.visibilityState === "visible" && !isLoading) {
      loadDashboard();
    }
  }, state.refreshInterval);
}

function applyLanguage() {
  document.documentElement.lang = state.language;
  document.querySelectorAll("[data-i18n]").forEach((node) => {
    const key = node.dataset.i18n;
    if (key && translations[state.language][key]) {
      node.textContent = translations[state.language][key];
    }
  });
  if (isLivePage) {
    document.title = t("liveDashboard");
    const heading = document.querySelector("h1[data-i18n='dashboard']");
    if (heading) {
      heading.textContent = t("liveDashboard");
    }
  }
}

function applyTheme() {
  const resolved =
    state.theme === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : state.theme;
  document.documentElement.dataset.theme = resolved;
}

function t(key) {
  return translations[state.language][key] || translations.en[key] || key;
}

function actionLabel(action) {
  return t(action) || action;
}

function displayCompanyName(position) {
  const localized = companyNames[state.language]?.[position.symbol];
  return localized || position.description || "";
}

function riskLabel(level) {
  const key = `risk${capitalize(level)}`;
  return t(key);
}

function capitalize(value) {
  return String(value || "").slice(0, 1).toUpperCase() + String(value || "").slice(1);
}

function formatMoney(value) {
  if (value === null || value === undefined || value === "") return "--";
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return "--";
  return money.format(parsed);
}

function formatPercent(value) {
  if (value === null || value === undefined || value === "") return "--";
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return "--";
  return `${number.format(parsed)}%`;
}

function formatNumber(value) {
  if (value === null || value === undefined || value === "") return "--";
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return "--";
  return number.format(parsed);
}

function tone(value) {
  if (value === null || value === undefined || value === "") return "";
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed === 0) return "";
  return parsed > 0 ? "gain" : "loss";
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char];
  });
}

function escapeAttribute(value) {
  return escapeHtml(value || "#");
}
