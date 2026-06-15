# portfolio-workbench v2 — Feature & Bug Fix Implementation Prompt

## Project Context

**Repo root:** `/Users/ryan.xu/Developer/ryan-projects/portfolio-workbench`  
**Target:** `apps/v2` — Next.js/React/Tailwind/shadcn UI (separate from legacy FastAPI + static web frontend)

The v2 app is a complete redesign of the legacy dashboard. It ingests IBKR Flex portfolio data and displays:
- A watchlist table with real-time stock prices
- Symbol-level analytics and charts
- Market data via Yahoo Finance (with Google Finance fallback)
- Multi-language support (EN/ZH-S/ZH-T) and theme support (light/dark/system)
- Polished, dense, finance-appropriate UI (no gimmicky animations or "AI dashboard" styling)

**Backend:** Runs on `http://localhost:8000` (FastAPI, independent of v2)  
**Key endpoints v2 depends on:**
- `GET /health` — health check
- `GET /market/search?q={query}` — ticker search with autocomplete (returns list of matching symbols)
- `GET /market/quotes?symbols={sym1},{sym2},...` — bulk quote fetch (returns prices, bid/ask, % change, etc.)
- `GET /dashboard/overview` — portfolio summary + positions + news + suggestions (used for initial load; consider if v2 still needs this)

**Stack:**
- Next.js (React, TypeScript if possible)
- Tailwind CSS
- shadcn/ui components
- Client/server architecture (App Router or Pages Router — preserve current choice)

---

## Issues to Fix

### 1. **Real-Time Stock Prices Not Fetching ("Failed to fetch")**

**Symptom:**
- User loads v2 app, sees watchlist table, but prices show "Failed to fetch" or blank
- Refreshing page does not resolve the issue

**Root cause investigation guidance:**
- Check if API calls to `/market/quotes` are being made at all (inspect Network tab in DevTools)
- If calls are being made:
  - Are they hitting `http://localhost:8000` correctly?
  - Are there CORS errors? (check Console)
  - Is the FastAPI backend running? (test `/health` endpoint manually)
  - Are symbol parameters being formatted correctly? (should be comma-separated, e.g., `AAPL,MSFT,GOOGL`)
- If calls are not being made:
  - Is there a hook/effect that should be fetching data on mount or when watchlist changes? (e.g., useEffect)
  - Is the data being fetched but not stored/displayed correctly?

**Fix requirements:**
- Ensure real-time quotes fetch successfully when the page loads and when stocks are added to watchlist
- Implement retry logic or graceful fallback if a quote provider rate-limits (backend already supports Yahoo → Google fallback, but v2 may need client-side handling for transient failures)
- Display clear error messaging if a quote cannot be fetched after retries (not just "Failed to fetch")
- Verify the solution works with multiple stocks in the watchlist

**Success criteria:**
- Page loads with real-time prices for all stocks in watchlist
- Prices update/refresh on a sensible interval (e.g., every 5–10 seconds during market hours, less frequently after hours)
- No console errors or CORS issues
- If backend is unavailable, show a user-friendly message (not a broken state)

---

### 2. **UI Responsive Design for Smaller Screens**

**Symptom:**
- UI is not usable on mobile or narrow laptop screens (e.g., MacBook Air 13")
- Table may overflow, text may be too small, buttons hard to tap, detail panels don't stack properly

**Requirements:**
- **Desktop (≥1024px):** Current dense, finance-appropriate layout unchanged
- **Tablet (768px–1023px):** Table columns adapt; less dense spacing; readable on 10"–12" screens
- **Mobile (<768px):**
  - Table switches to a card-based or simplified view (consider: collapsible rows, horizontal scroll for key metrics, or stacked cards)
  - Search bar and add-stock controls are easily tappable (≥44px height)
  - Detail drawer works well on small screens (full-width or large modal, not cramped sidebar)
  - All text is readable at default zoom (min 14px for body text)
  - Navigation and controls do not require horizontal scroll

**Implementation guidance:**
- Use Tailwind breakpoints (`sm`, `md`, `lg`, `xl`) systematically
- Test on real devices or Chrome DevTools mobile emulation (375px width for iPhone SE, 768px for iPad, etc.)
- Preserve the "dense, finance-appropriate" aesthetic; don't make it look like a generic mobile app
- If using table on mobile is not viable, replace with a component that works better (e.g., cards with essential metrics, collapsible rows)

**Success criteria:**
- App is fully usable on 375px width (iPhone SE)
- App is fully usable on 768px width (iPad)
- App is fully usable on 1024px+ width (desktop)
- No horizontal scroll required at any breakpoint (unless intentional, e.g., horizontal chart swipe)
- All interactive elements are tappable (≥44px × 44px)

---

### 3. **Plus Button Issues: Not Adding Stocks + Unintended Chart Refreshes**

**Symptom A: Plus button does not add stock to watchlist**
- User clicks the plus icon at the end of a row
- Stock does not get added to watchlist
- No confirmation or error message

**Symptom B: Clicking any plus button causes all charts in the table to refresh**
- This suggests a global re-render or state update that triggers all child components to re-fetch/re-render
- Example: clicking plus on row 5 causes rows 1–10 to refresh their charts, not just row 5

**Root cause investigation guidance:**
- **Symptom A:** Check if the plus button has an `onClick` handler at all. If it does, check if the handler:
  - Is calling an API endpoint to add the stock? (What endpoint? Does it exist on the backend? Should it be a local state update?)
  - Is updating the watchlist state correctly (e.g., React Context, Zustand, local state)?
  - Is catching errors or logging failures?
- **Symptom B:** Look for:
  - Parent component re-rendering when a child's plus button is clicked (check if button click is causing a parent state update that's unnecessarily broad)
  - Charts being re-fetched on every parent render (should be memoized or have stable dependencies)
  - Missing `key` prop on list items, causing React to re-mount all children
  - Inefficient useCallback or useEffect dependencies (e.g., effect triggers on every render)

**Fix requirements:**

**For Symptom A:**
- Implement a working handler for the plus button that:
  - Either calls a POST endpoint on the backend to persist the stock (create or update watchlist), OR
  - Updates local state (e.g., React Context or client-side store) to add the stock
  - Shows a brief success confirmation (e.g., toast notification or button state change)
  - Handles errors gracefully (show a message if add fails)
- If the endpoint doesn't exist on the backend, coordinate or mock it locally for now

**For Symptom B:**
- Refactor the watchlist component to:
  - Use React.memo on row/card components to prevent unnecessary re-renders
  - Stabilize chart fetch calls (use useCallback with proper dependencies, memoize fetches)
  - Ensure each row has a stable unique `key` prop
  - Consider moving chart data into a separate state slice so adding a stock doesn't trigger chart re-fetches across the table
  - Verify that the plus button click handler is isolated to the clicked row (not bubbling or updating global state unnecessarily)

**Success criteria:**
- Clicking the plus button adds the stock to the watchlist (persists or updates correctly)
- Only the affected row updates/renders; other rows do not flicker or refresh
- A success message or visual feedback is shown (toast, button color change, etc.)
- If add fails, an error message is shown (not a silent failure)

---

### 4. **Add Search Bar for Stock Autocomplete (Across All Public Companies)**

**Requirement:**
- A search input field (accessible, prominent placement in the UI, e.g., near the plus-button flow or as a top control)
- User types a stock symbol or company name
- Autocomplete suggestions appear in real-time as user types (debounced, e.g., 300ms)
- Suggestions should include:
  - All stocks currently in the watchlist
  - All public companies accessible via the backend's market data source (not limited to watchlist)
- User can click a suggestion to add that stock to the watchlist
- Search results should show symbol and company name for clarity

**Backend support:**
- The backend already exposes `GET /market/search?q={query}`
  - Verify what it returns (expected: `{results: [{symbol, name}, ...]}`
  - If the endpoint doesn't exist or is incomplete, coordinate or mock it

**Implementation guidance:**

1. **Search input component:**
   - Debounced input handler (300ms recommended)
   - Show autocomplete dropdown only when user has typed (e.g., ≥1 character)
   - Close dropdown on blur or Escape key
   - Navigate suggestions with arrow keys + Enter to select (accessibility)

2. **Autocomplete logic:**
   - Call `GET /market/search?q={userInput}` on each debounced input change
   - Return results as a list of options (symbol, company name, maybe market cap or sector)
   - Filter out already-watched stocks (or mark them differently, e.g., "Already in watchlist")
   - Handle edge cases: empty results, API errors, user deletes all text

3. **Selection & add flow:**
   - User clicks a suggestion or presses Enter on a highlighted suggestion
   - Stock is added to watchlist (reuse the plus-button logic; ensure it works)
   - Search field clears (or shows confirmation briefly)
   - Watchlist updates with the new stock and its real-time price

4. **UI placement & styling:**
   - Should be unobtrusive but discoverable (not hidden in a menu)
   - Examples: top bar, floating button, dedicated search panel, or inline above the watchlist table
   - On mobile, may need to open in a modal or full-screen overlay to avoid cramping other UI
   - Use Tailwind + shadcn components for consistency

**Success criteria:**
- Search input is visible and easily accessible
- Typing triggers autocomplete suggestions (real-time, debounced)
- Suggestions include stocks from the backend market data (not limited to watchlist)
- Clicking a suggestion adds it to the watchlist
- New stock appears in the watchlist with real-time price
- Search field handles errors gracefully (e.g., "No results found", "API unavailable")
- Works on mobile (tappable, not cramped)
- No unwanted chart refreshes when adding via search

---

## Implementation Approach

### Phase 1: Diagnosis & Fix Real-Time Prices
1. Open DevTools Network tab and check if `/market/quotes` requests are being made
2. Check browser Console for CORS or JS errors
3. Verify FastAPI backend is running and `/health` responds
4. Trace the quote-fetch logic in v2 (find the hook/component that fetches prices)
5. Fix the fetch call (correct endpoint, correct params, error handling)
6. Verify prices load on page refresh and when stocks are added

### Phase 2: Fix Plus Button (Add Stock & Prevent Unnecessary Re-renders)
1. Find the plus button component and its click handler
2. Implement or fix the logic to actually add the stock
3. Fix re-render issues by memoizing row components and stabilizing fetch calls
4. Test that clicking plus adds one stock without affecting other rows' charts

### Phase 3: Add Search Bar + Autocomplete
1. Verify `/market/search` endpoint works (or mock it)
2. Build a search input component with debounced fetch
3. Show autocomplete dropdown with suggestions
4. Implement selection handler to add stock to watchlist
5. Test with various inputs and screen sizes

### Phase 4: Responsive Design
1. Audit current layout with DevTools mobile emulation (375px, 768px, 1024px)
2. Add Tailwind breakpoints to key components (table, search bar, detail drawer)
3. Consider alternative layouts for mobile (cards instead of table, if needed)
4. Test on real devices (iPhone, iPad, MacBook Air if available)
5. Ensure all interactive elements are ≥44px tappable

---

## Code Organization & Files to Expect

**Typical v2 structure (adjust paths as needed):**
```
apps/v2/
├── src/
│   ├── app/
│   │   ├── page.tsx           (main page/watchlist)
│   │   └── layout.tsx
│   ├── components/
│   │   ├── WatchlistTable.tsx (or similar)
│   │   ├── StockRow.tsx
│   │   ├── SearchBar.tsx      (to create)
│   │   ├── DetailDrawer.tsx   (or detail panel)
│   │   └── ...
│   ├── hooks/
│   │   ├── useMarketQuotes.ts (or similar, fetches prices)
│   │   ├── useWatchlist.ts    (manages watchlist state)
│   │   └── ...
│   ├── lib/
│   │   ├── api.ts             (API client / fetch helpers)
│   │   └── ...
│   └── styles/ or tailwind.config.ts
├── package.json
└── ...
```

**Key files to investigate/modify:**
- Hook that fetches market quotes (likely in `src/hooks/` or `src/lib/`)
- Watchlist state management (Context, Zustand, local state)
- Table/Row component (where plus button is rendered)
- Layout component (where to add responsive breakpoints)
- App entry point (where to integrate search bar)

---

## Testing & Verification

**Manual testing checklist:**
- [ ] Page loads, backend is reachable, real-time prices display
- [ ] Plus button adds a stock (check watchlist updates, no console errors)
- [ ] Clicking plus on one row does NOT cause other rows to re-render/refresh
- [ ] Search bar appears and autocomplete works (type "AAPL", see suggestions)
- [ ] Selecting a suggestion via click or Enter adds the stock
- [ ] App is responsive on 375px, 768px, 1024px+ widths
- [ ] All buttons and inputs are easily tappable on mobile
- [ ] No CORS, console, or network errors

**Automated testing (if applicable):**
- Unit tests for quote-fetch hook (mocked API responses)
- Unit tests for watchlist state updates
- Integration tests for search autocomplete

---

## Success Criteria Summary

When complete, the v2 app should:
1. ✅ Display real-time stock prices without "Failed to fetch" errors
2. ✅ Allow users to add stocks via a plus button (with visual feedback, no unintended re-renders)
3. ✅ Provide a search bar with autocomplete for all public companies
4. ✅ Work seamlessly on mobile, tablet, and desktop
5. ✅ Maintain the polished, dense, finance-appropriate aesthetic
6. ✅ Have no console errors, CORS issues, or unexpected re-renders

---

## Notes & Constraints

- **Do not break the legacy app** — v2 is separate; any changes should be isolated to `apps/v2/`
- **Backend is independent** — FastAPI runs on port 8000; v2 is purely frontend (unless backend endpoints are missing, in which case coordinate fixes)
- **Language & theme support** — Preserve existing i18n and theme toggles; new components should respect these
- **No gimmicky styling** — Keep it professional, finance-appropriate, dense
- **Responsive but not oversimplified** — Mobile-friendly doesn't mean stripping features; adapt the layout intelligently

---

## Running & Testing Locally

```bash
# Start the backend (in repo root)
UV_CACHE_DIR=/private/tmp/uv-cache uv run python -m uvicorn api.main:app --reload --port 8000

# In another terminal, from apps/v2/
npm install
npm run dev

# Visit http://localhost:3000 (or whatever port Next.js uses)
# Verify backend is accessible via http://localhost:8000/health
```

---

## Quick Reference: Endpoints v2 Uses

| Endpoint | Method | Purpose | Expected Response |
|----------|--------|---------|-------------------|
| `/health` | GET | Health check | `{status: "ok"}` or `200 OK` |
| `/market/search?q={query}` | GET | Autocomplete ticker search | `{results: [{symbol, name}, ...]}` |
| `/market/quotes?symbols={sym1},{sym2}` | GET | Fetch real-time prices | `{quotes: [{symbol, price, bid, ask, changePercent, ...}, ...]}` |
| `/dashboard/overview` | GET | (Optional) Portfolio summary | Portfolio data; may not be needed if v2 uses `/market/quotes` only |

---

**Generated:** This prompt is ready for Claude Code, Cursor, or any AI pair-programming assistant.  
**Owner:** Ryan Xu, Trulioo  
**Last updated:** June 2026
