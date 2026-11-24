# Forecast Lab market data

Prepared on 24 November 2026. Forecast Lab in the signed-in app opens its Forecast tab in **Market data** mode. It uses the same public TradingView embed as Trading View. The shared embed component lives in `market-embed.js`; the Lab's market controls and lifecycle live in `forecast-live.js`.

The initial market is Bitstamp BTC/USD at one hour. The selector covers the existing 18 Lab instruments, including NVIDIA and the other stock selections, crypto, metals and oil. Intervals are 1, 5 and 15 minutes, 1 and 4 hours, and one day. Chart times use `Africa/Johannesburg`. Historical navigation, crosshair details, quote formatting and the provider's latest quote time are rendered by TradingView rather than generated or rounded by Quest.

Provider tickers are explicit. BNB is a Binance **USDT** pair; copper is continuous futures; oil is a CFD reference. These are reference feeds, not an authenticated Exness bid/ask connection. Exchange delay, market closure, subscription requirements and available history remain dependent on the selected TradingView feed. An iframe's load event establishes only that the chart opened; it does not verify a current quote. The surrounding UI states this distinction.

The fixed-price stochastic chart is now behind **Simulation demo**. Its synthetic candles are not generated on the default app route. A failed or offline market chart displays an error and a retry/provider link, without switching to generated prices. The original downloadable offline concept demo continues to be explicitly synthetic.

The live chart does not feed numerical candles into the stochastic demo. A validated prediction model is not connected. Numerical forecasts, walk-forward accuracy and a collective-agent model require a separate timestamped market-data or broker API and measured outcomes; the public chart iframe is not treated as that API.

The owner, Tertius and Josh keep their existing Lab access. No project, roster, chat, file or database permissions change. Provider configuration contains only static chart settings, symbol, interval and timezone; it contains no Quest session token, member ID or project context. This is the existing official third-party widget integration, not a claim that its external script has been audited. Authenticated API responses and provider charts are excluded from Quest's offline cache.

Charts are removed while the Lab is off-screen, on another tab/page, in demo mode, or after sign-out/access loss. Re-entering or reconnecting opens the provider again, retaining the selected market/interval for the current member. A different account starts with a fresh BTC/USD chart. No new API key, AI calls or SQL migration is required to display these charts.

## Validation

Passed locally:

- `python tests/forecast-live-browser.py`: built app and actual CSP; all 18 selections exposed; representative stock/crypto/metal/oil ticker mappings; BNB's USDT unit; all six intervals; SAST; no generated prices by default; explicit demo entry; failure, retry and offline recovery; hidden-page cleanup; owner/Josh/Tertius access and other-member exclusion; no account state leakage; 320/390px layout; no provider/API cache entries.
- `python tests/trading-browser.py`: existing Trading View, ranking, widget configurations, intervals, chart styles, commodity units and failure/offline behaviour remain functional.
- `python tests/quest-lab-demo-browser.py`: the standalone demo, galaxy/chart interactions, embedding and access regressions pass. App tests explicitly select demo mode before exercising simulated candles.
- Static build, `tests/trading-access-server.mjs` and `tests/research-build.mjs`: permissions, versioned assets and authenticated/API cache exclusion pass.

The browser suites use provider transport fixtures. Their screenshots are visibly labelled **no live price verification**. A fresh HTTPS request to TradingView from this Cloud environment was denied by its network proxy (403), so these results do not verify current online quotes, exchange permissions or live Exness price agreement. These must be checked in the user's installed app/browser against the selected source.

The change is limited to the chart UI and shared embed. Rollback restores the prior app release; no data migration or stored record rollback is required. The paused local numerical-validation prototype remains separate.
