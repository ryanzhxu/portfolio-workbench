function createDetailPanelController(options) {
  const els = {
    overlay: document.querySelector("#detail-overlay"),
    panel: document.querySelector("#detail-panel"),
    close: document.querySelector("#detail-close"),
    header: document.querySelector("#detail-header"),
    loading: document.querySelector("#detail-loading"),
    error: document.querySelector("#detail-error"),
    body: document.querySelector("#detail-body"),
    indicators: document.querySelector("#detail-indicators"),
    summary: document.querySelector("#detail-summary"),
    analyst: document.querySelector("#detail-analyst"),
    positions: document.querySelector("#positions"),
  };

  const state = {
    open: false,
    currentSymbol: null,
    currentDetail: null,
    requestId: 0,
  };

  function bind() {
    if (els.positions) {
      els.positions.addEventListener("click", onPositionActivate);
      els.positions.addEventListener("keydown", onPositionKeydown);
    }
    if (els.overlay) {
      els.overlay.addEventListener("click", close);
    }
    if (els.close) {
      els.close.addEventListener("click", close);
    }
    document.addEventListener("keydown", onDocumentKeydown);
  }

  function onPositionActivate(event) {
    const row = event.target.closest("tr[data-symbol]");
    if (!row || !els.positions?.contains(row)) return;
    open(row.dataset.symbol || "");
  }

  function onPositionKeydown(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const row = target.closest("tr[data-symbol]");
    if (!row || !els.positions?.contains(row)) return;
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    open(row.dataset.symbol || "");
  }

  function onDocumentKeydown(event) {
    if (event.key === "Escape" && state.open) {
      close();
    }
  }

  async function open(symbol) {
    const normalized = symbol.trim().toUpperCase();
    if (!normalized) return;
    state.open = true;
    state.currentSymbol = normalized;
    state.currentDetail = null;
    setVisible(true);
    renderLoading();

    const requestId = ++state.requestId;
    try {
      const detail = await options.loadDetail(normalized);
      if (requestId !== state.requestId) return;
      state.currentDetail = detail;
      renderDetail(detail);
    } catch (error) {
      if (requestId !== state.requestId) return;
      renderError(error);
    }
  }

  function close() {
    state.open = false;
    state.currentSymbol = null;
    state.currentDetail = null;
    state.requestId += 1;
    setVisible(false);
  }

  function refresh() {
    if (state.open && state.currentDetail) {
      renderDetail(state.currentDetail);
    }
  }

  async function reload() {
    if (!state.open || !state.currentSymbol) return;
    const requestId = ++state.requestId;
    renderLoading();
    try {
      const detail = await options.loadDetail(state.currentSymbol);
      if (requestId !== state.requestId) return;
      state.currentDetail = detail;
      renderDetail(detail);
    } catch (error) {
      if (requestId !== state.requestId) return;
      renderError(error);
    }
  }

  function updateCurrentDetail(detail) {
    if (!state.open || !detail || !detail.symbol) return;
    if (state.currentSymbol && detail.symbol.toUpperCase() !== state.currentSymbol) return;
    state.currentDetail = detail;
    renderDetail(detail);
  }

  function setSectionVisible(el, visible, display = "block") {
    if (!el) return;
    el.hidden = !visible;
    el.style.display = visible ? display : "none";
  }

  function renderLoading() {
    if (els.error) els.error.hidden = true;
    if (els.body) {
      els.body.hidden = true;
      els.body.style.display = "none";
    }
    if (els.loading) {
      els.loading.hidden = false;
      els.loading.style.display = "grid";
    }
    if (els.indicators) {
      els.loading.innerHTML = `
        <div class="detail-loading-shell">
          <div class="detail-skeleton-row">
            <div class="skeleton skeleton-line skeleton-title"></div>
            <div class="skeleton skeleton-line skeleton-price"></div>
          </div>
          ${Array.from({ length: 7 })
            .map(
              () => `
                <div class="detail-skeleton-row">
                  <div class="skeleton skeleton-line skeleton-label"></div>
                  <div class="skeleton skeleton-line skeleton-value"></div>
                </div>
              `,
            )
            .join("")}
        </div>
      `;
      els.indicators.innerHTML = "";
    }
    if (els.summary) els.summary.innerHTML = "";
    if (els.analyst) {
      els.analyst.innerHTML = "";
      els.analyst.hidden = true;
    }
    if (els.header) {
      els.header.innerHTML = "";
    }
  }

  function renderError(error) {
    if (els.loading) {
      els.loading.hidden = true;
      els.loading.style.display = "none";
    }
    if (els.body) {
      els.body.hidden = true;
      els.body.style.display = "none";
    }
    if (els.error) {
      els.error.hidden = false;
      els.error.innerHTML = `
        <p class="detail-error-text">${escapeHtml(options.t("detailUnable"))}</p>
        <p class="detail-error-message">${escapeHtml(
          error instanceof Error ? error.message : String(error || ""),
        )}</p>
        <button type="button" class="detail-retry">${escapeHtml(options.t("detailRetry"))}</button>
      `;
      const retry = els.error.querySelector(".detail-retry");
      if (retry) {
        retry.addEventListener("click", () => {
          if (state.currentSymbol) {
            open(state.currentSymbol);
          }
        });
      }
    }
  }

  function renderDetail(detail) {
    if (els.error) {
      els.error.hidden = true;
      els.error.style.display = "none";
    }
    if (els.loading) {
      els.loading.hidden = true;
      els.loading.style.display = "none";
    }
    if (els.body) {
      els.body.hidden = false;
      els.body.style.display = "block";
    }

    const headerName = options.getDisplayName(detail);
    const currentPrice = formatMoney(detail.current_price);
    const pnlClass = tone(detail.position?.unrealized_pnl);
    const pnlValue = formatMoney(detail.position?.unrealized_pnl);
    if (els.header) {
      els.header.innerHTML = `
        <div class="detail-header-stack">
          <div class="detail-symbol">${escapeHtml(detail.symbol)}</div>
          <div class="detail-name">${escapeHtml(headerName)}</div>
        </div>
        <div class="detail-header-stats">
          <div class="detail-stat">
            <span>${escapeHtml(options.t("detailCurrentPrice"))}</span>
            <strong>${escapeHtml(currentPrice)}</strong>
          </div>
          <div class="detail-stat">
            <span>${escapeHtml(options.t("detailUnrealizedPnl"))}</span>
            <strong class="${pnlClass}">${escapeHtml(pnlValue)}</strong>
          </div>
        </div>
      `;
    }

    if (els.indicators) {
      const rows = detail.signals || [];
      els.indicators.innerHTML = rows.length
        ? rows
            .map(
              (signal) => `
                <div class="detail-indicator-row">
                  <div class="detail-indicator-name">${escapeHtml(signal.indicator)}</div>
                  <div class="detail-indicator-meta">
                    <span class="detail-signal-badge signal-${signal.signal.toLowerCase()}">${escapeHtml(signal.signal)}</span>
                    <span class="detail-indicator-note">${escapeHtml(signal.note)}</span>
                  </div>
                </div>
              `,
            )
            .join("")
        : `<div class="detail-indicator-empty">${escapeHtml(options.t("detailNoIndicators"))}</div>`;
    }

    if (els.summary) {
      const vote = detail.signal_vote || {};
      els.summary.innerHTML = `
        <div class="detail-summary-verdict signal-${String(detail.signal_summary || "HOLD").toLowerCase()}">
          ${escapeHtml(String(detail.signal_summary || "HOLD"))}
        </div>
        <div class="detail-summary-vote">
          ${escapeHtml(options.t("detailVoteBreakdown"))}: ${escapeHtml(vote.BUY ?? 0)} BUY · ${escapeHtml(vote.HOLD ?? 0)} HOLD · ${escapeHtml(vote.SELL ?? 0)} SELL
        </div>
      `;
    }

    if (els.analyst) {
      const analyst = detail.analyst_recommendation;
      if (!analyst) {
        els.analyst.innerHTML = "";
        els.analyst.hidden = true;
      } else {
        els.analyst.hidden = false;
        const direction = analyst.direction || analyst.action || "N/A";
        const confidence = formatConfidence(analyst.confidence);
        const riskFlags = Array.isArray(analyst.risk_flags) ? analyst.risk_flags : [];
        const catalysts = Array.isArray(analyst.key_catalysts) ? analyst.key_catalysts : [];
        const riskNote = analyst.risk_note ? `<p class="detail-analyst-note">${escapeHtml(analyst.risk_note)}</p>` : "";
        els.analyst.innerHTML = `
          <div class="detail-caps">${escapeHtml(options.t("detailAIAnalysis"))}</div>
          <div class="detail-analyst-grid">
            <div><span>${escapeHtml(options.t("detailDirection"))}</span><strong>${escapeHtml(direction)}</strong></div>
            <div><span>${escapeHtml(options.t("detailConfidence"))}</span><strong>${escapeHtml(confidence)}</strong></div>
          </div>
          ${
            riskFlags.length
              ? `<div class="detail-tags">${riskFlags
                  .map((flag) => `<span class="badge">${escapeHtml(flag)}</span>`)
                  .join("")}</div>`
              : ""
          }
          ${
            catalysts.length
              ? `<div class="detail-analyst-list">${catalysts
                  .map((item) => `<div>${escapeHtml(item)}</div>`)
                  .join("")}</div>`
              : ""
          }
          ${riskNote}
        `;
      }
    }
  }

  function setVisible(isVisible) {
    if (els.panel) {
      els.panel.classList.toggle("is-open", isVisible);
      els.panel.setAttribute("aria-hidden", String(!isVisible));
    }
    if (els.overlay) {
      els.overlay.hidden = !isVisible;
      els.overlay.classList.toggle("is-open", isVisible);
    }
    document.body.classList.toggle("detail-open", isVisible);
  }

  function getCurrentDetail() {
    return state.currentDetail;
  }

  function getCurrentSymbol() {
    return state.currentSymbol;
  }

  return {
    bind,
    open,
    close,
    refresh,
    getCurrentDetail,
    getCurrentSymbol,
  };
}

function formatConfidence(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return "--";
  return parsed > 1 ? `${parsed.toFixed(0)}%` : `${(parsed * 100).toFixed(0)}%`;
}
