<p align="center"><img src="docs/media/banner.svg" alt="HardEarner — Hard-Earned Money needs attention." width="100%" /></p>

<p align="center">
  <a href="https://github.com/can-yazicioglu/HardEarner/actions/workflows/ci.yml"><img alt="Build and test" src="https://github.com/can-yazicioglu/HardEarner/actions/workflows/ci.yml/badge.svg" /></a>
  <img alt="Status: Private preview" src="https://img.shields.io/badge/status-private_preview-612137" />
  <img alt="Windows desktop 2.16.1" src="https://img.shields.io/badge/desktop-2.16.1-b92d50" />
  <img alt="Private web 2.16.1" src="https://img.shields.io/badge/web-2.16.1-b92d50" />
  <img alt="License: Proprietary" src="https://img.shields.io/badge/license-proprietary-51617a" />
</p>

<p align="center"><b>Your money lives in different places. Understanding it should happen in one.</b></p>
<p align="center">A calm, Cherry Red workspace for holdings, connected balances, purchase history and market analysis.<br/>Built by <a href="https://github.com/can-yazicioglu">Can Yazicioglu</a> for Windows and the private web.</p>

<p align="center"><a href="#inside-hardearner">Features</a> · <a href="#a-closer-look">Screenshots</a> · <a href="#run-locally">Run locally</a> · <a href="docs/architecture.md">Architecture</a> · <a href="docs/integrations.md">Integrations</a> · <a href="docs/roadmap.md">Roadmap</a></p>

## The idea

Savings rarely sit in one account. There may be Bitcoin on an exchange, cash in a bank, stocks with a broker and gold at home. HardEarner brings supported accounts and manual holdings into one view, with the source of each asset kept visible.

The goal is to understand **what you own, what it cost, where it is and how it is changing** without turning the interface into a crowded trading terminal.

This repository contains the Windows application and private website together. They share the same interface and accounting core; the web adds browser storage, encrypted cloud sync and an invitation gate.

## Inside HardEarner

| Workspace | What it does |
| --- | --- |
| **Holdings** | Combines physical assets, manual purchases and included connected accounts; values the portfolio in TRY, USD, GBP and EUR. Missing costs groups the lots without a known cost by reason, with what they are worth and the next step for each. A balance that differs from its imported history shows both figures and which records are likely missing. |
| **Purchase history** | Shows dated lots, known costs, purchase and conversion evidence, fees and sale estimates. Supported transfers preserve cost provenance when matching evidence exists, and Transfer review explains why a deposit or withdrawal was not linked. Missing history stays explicitly incomplete. |
| **Performance** | The result of a week, a month, a year or everything tracked, for the portfolio or one asset: profit or loss after money flows, time-weighted return, maximum drawdown, a chart and what each asset made. Daily portfolio and asset logs, fee and tax records, and favourites that include held assets. Tracking starts from available evidence; it does not invent a complete historical portfolio. |
| **HardEarner Research** | A dedicated window with a market overview, rankings, dominance, TVL, heatmap, news and screeners. Personal charts retain streamed crypto candles, four metals, exact trade popups, drawings, notes and alerts. |
| **Market intelligence** | Optional funding, open-interest, observed-liquidation, whale, BTC/ETH ETF flow and on-chain panels. Source coverage, history limits and missing access stay explicit. Personal provider keys use the encrypted vault; metric alerts have duplicate prevention and cooldowns. |
| **Stocks, ETFs & funds** | Instrument search, watchlists, comparisons, listing metadata and source-labelled market data, plus supported read-only investment account access. |
| **Private workspace** | App lock, encrypted storage, backups, recovery controls and separate web vaults per invited user. |
| **Learn FAST** | In-app walkthroughs and FAQ covering purchases, connections, cost gaps, analysis, alerts and vault recovery. |

The default language is Turkish and the default display currency is TRY. English, Spanish, Russian, French and German can also be selected; some provider content and newer guidance use English fallbacks.

## A closer look

These are captures of the actual application running with **synthetic test data**, not personal financial records or design mockups.

### A dedicated research desk

![HardEarner Research with synthetic market overview data](docs/media/research.png)

![Exact purchase details on a personal chart with synthetic trades](docs/media/analysis.png)

### Research Lab

![Research Lab dashboard with synthetic observations](docs/media/research-lab.png)

Black by default, with optional light mode, saved dashboards, 1–8 synchronized charts, options models, observed order-book liquidity and a guided tool library. [The coverage ledger](docs/research-lab.md) distinguishes live adapters, calculations, limited tools and remaining provider access. Opening Research from an unlocked app no longer asks for a second password.

### Optional market intelligence

![Research data panels with synthetic funding and open interest](docs/media/insights.png)

Read the [provider coverage, API access and research alert guide](docs/research-data.md). CoinGlass/Glassnode features need individual API entitlements; no paid-data integration is claimed live without one.

### The result of a period

![Performance tab with the profit or loss, return and chart of three months of synthetic holdings](docs/media/performance.png)

Money added or taken out is neither a gain nor a loss. Assets without a price or a complete history, and a first or last day with such a gap, are left out of the result and named with the reason.

### Investments in the same workspace

![Stocks and funds research with instrument details and a comparison chart](docs/media/investments.png)

<details>
<summary><b>Holdings and a phone-sized view</b></summary>

![Holdings with physical gold and a sample wallet](docs/media/holdings.png)

<p align="center"><img src="docs/media/mobile.png" alt="HardEarner holdings at a phone-sized viewport" width="330" /></p>

</details>

## Connections, with clear boundaries

Read-only connectors cover supported exchange wallets, Trading 212 Invest / Stocks ISA, Monzo and Starling personal developer access, and selected public blockchain addresses. Coverage differs by provider: a balance connection does not automatically supply purchase history.

**HardEarner currently tracks and analyses money. It does not place trades, make payments or withdraw funds.** BUY and SELL alerts are notifications. Broad bank connectivity, including Lloyds and İşbank, is not a live feature.

See the [integration matrix](docs/integrations.md) for wallet scope, history coverage and platform restrictions.

## Run locally

Install **Node.js 24** (including npm) and Git, then use a terminal:

```sh
git clone https://github.com/can-yazicioglu/HardEarner.git
cd HardEarner
npm run setup
npm run build
```

The source is publicly viewable under the existing proprietary [license](LICENSE); it is not open-source licensed. Dependencies are installed from the two committed lockfiles. The hosted app remains an invitation-only preview.

**Windows desktop**

```sh
npm run start:desktop
```

The development launcher uses a separate `.artifacts/dev-profile` directory. It does not open the installed Store app's financial records. Distribution and signing are separate from running source; see [deployment](docs/deployment.md).

**Local web preview — Windows, Mac or Linux**

```sh
npm run demo:web
```

Open **http://127.0.0.1:8794**. This is a loopback-only test harness with a synthetic identity and temporary, in-memory storage. Use a throwaway vault password and sample holdings. **Do not enter real API keys or financial records.** Restarting the server clears its vaults. Real private hosting uses verified Cloudflare Access and durable encrypted storage instead.

Detailed [development commands](docs/development.md) and [private deployment instructions](docs/deployment.md) are included.

## One codebase, two runtimes

```text
HardEarner/
├── desktop/
│   ├── src/           React interface shared with the web
│   ├── electron/      Accounting, providers, charts, native storage and IPC
│   ├── tests/         Unit tests and isolated Electron UI checks
│   └── store/         Store asset generator and identity template
├── web/
│   ├── client/        Browser platform adapter and encrypted vault
│   ├── server/        Cloudflare Access, provider relay and Durable Objects
│   ├── shared/        Vault envelope and validation
│   └── tests/         Worker, vault, Chromium and WebKit checks
├── docs/              Architecture, integration scope and development guide
└── .github/workflows/ Reproducible builds and fixture-based tests
```

| Layer | Technology |
| --- | --- |
| Interface | React 19, Lucide, Recharts, Lightweight Charts |
| Windows | Electron, isolated preload API, Windows-backed encrypted storage |
| Private web | Cloudflare Workers, SQLite Durable Objects, Cloudflare Access |
| Web vault | Web Crypto, AES-256-GCM, PBKDF2-SHA-256 with 600,000 iterations |
| Tooling | Node.js 24, esbuild, Node test runner, Playwright |

The [architecture guide](docs/architecture.md) explains the shared code and trust boundaries. [Research sources and limitations](docs/research.md) document chart units, refresh rates and the isolated third-party widgets.

## Verification

```sh
npm test
node desktop/node_modules/playwright/cli.js install chromium webkit
npm run test:web-ui
```

- **345 unit/integration tests** across the shared desktop core and web services.
- **Twenty-eight web UI runs** across Chromium and WebKit, including vault sync, conflicting saves, recovery, investments, drawings, streamed chart updates, transfer review, the missing costs review, the Purchases tab, the Performance tab and Stocks & funds in all six languages, the result of a period in Performance against figures worked out by hand, search in Turkish and Spanish and text contrast in both themes.
- Responsive checks cover **11 portfolio routes and seven Research sections at four widths**, from phone to desktop.
- Contrast checks hold every visible text to **WCAG AA in the dark and light themes** on the 11 portfolio routes at desktop and phone widths, on the Holdings tabs, panels and editors, the lock screen, the password reset view and the vault panels, and in the research window on its seven sections at desktop and phone widths, the Research Lab tools with the order-book heatmap's canvas labels, a live chart with a drawing, the market data panels, forms, dialogs and hover colours.
- Optional Windows Electron tests cover isolated profiles, restart persistence and the desktop interface: `npm run test:desktop-ui`.

CI builds both targets on Windows and Linux, then runs the web UI checks on Linux. Provider responses are fixtures; passing these tests is not a claim that every live financial account or API is available in every region.

Email-code resets archive the old encrypted vault and create a new empty one; they cannot decrypt forgotten passwords. See [password reset and setup](docs/password-reset.md).

## Private preview

- The [private website](https://private.hardearner.com) requires an invitation and a personal vault password.
- Windows Store distribution also has its own invited audience. GitHub access does not grant app access.
- Web browsers using the same invited account share a vault. **The installed Windows app currently keeps separate data.**
- Web price alerts require the page to remain visible, online and unlocked. Desktop alerts can continue in the Windows tray while the PC is awake and online.
- Read-only account keys are encrypted at rest. The web relay temporarily receives decrypted credentials to query the selected provider; see [security](SECURITY.md).

## Where it is going

The longer-term vision is a complete financial management workspace. The immediate priorities are reliable cost provenance, broader verified account coverage, consistent data across devices and a clear experience for first-time users.

See the [roadmap](docs/roadmap.md). Payment initiation and trading would require separate provider support, controls and approvals; they are not implied by today's connectors.

---

**Made by [Can Yazicioglu](https://canyazicioglu.com).** Publicly viewable source; proprietary software, all rights reserved. Third-party components retain their own licenses; see [LICENSE](LICENSE). Charting by [TradingView Lightweight Charts](https://github.com/tradingview/lightweight-charts).


## Author and current profile

[Can Yazıcıoğlu](https://canyazicioglu.com) · [Research](https://canyazicioglu.com/research.html) · [LinkedIn](https://www.linkedin.com/in/canyaziciogluln/) · [ORCID](https://orcid.org/0009-0002-5685-7479)
