# Changes

## Unreleased

- Add a Missing costs review to Holdings. It lists every lot that Tracked capital and profit/loss leave out because its cost is unknown, and groups the lots by why, using the reason Holdings gives where it gives one, such as a balance held when tracking started, coins received by transfer, a balance that differs from the imported history or a purchase whose historical FX has not loaded. Balances from providers that return no purchase history, currency balances and negative balances have groups of their own, so none of them is sent back to sync. Each group shows what its lots are worth now and the step that can complete their cost. Holdings whose cost can be entered open the editor it belongs in: Add purchase details for connected crypto, Edit purchase details where you entered them and Edit lot for manual lots. Groups that continue elsewhere open Transfer review, Purchases or Connections and move focus there. The review reads the figures Holdings already shows and changes nothing itself. It replaces the note that asked you to add missing costs. Its text, and the purchase details editor it opens with its error messages, are in Turkish, Spanish, Russian, French and German, and it keeps WCAG AA text contrast in the dark and light themes.
- Explain a purchase paid in two currencies correctly in Holdings. When a connected account bought coins in one currency and paid the fee in another, and the sync had not yet loaded that day's FX, Holdings said the original payment currency cost was not fully known. It now says historical FX for the purchase date has not loaded yet, and the cost appears once it has.
- Explain balances without a purchase date correctly in Holdings. When a connected Binance, Binance TR, Kraken or wallet account already held coins as HardEarner started tracking it, and no USD price was found for that minute, Holdings said they were received by transfer or reward. It now says the balance was present when tracking started, with purchase date and cost unknown. Coins that later move to another connected account by a linked transfer are still explained there as received. Cash held when tracking started or deposited later, whose cost is its face value, now shows Cash balance instead of a note that its cost is unknown.
- Show the Holdings summary, tabs, filters and table in Turkish, Spanish, Russian, French and German, including where each holding is kept and the lot details of connected accounts with their cost explanations, notes and sale estimate sources. Turkish, the default language, was missing 10 of these texts, such as the note for a balance that differs from the imported history, the Trading 212 cost notes, UK bank and Binance best bid · available balance. Spanish, Russian and French were missing 51 and German 48, among them Tracked capital, Bought / held since, Show small balances and the places Bank, Exchange and Personal wallet. Tests read every label in the Holdings summary and table, run each explanation Holdings gives and fail when one has no text in any of these languages. The Spanish names of the best bid and last price sale estimate sources are clearer as well.
- Add Transfer review to Purchases. It lists the deposits and withdrawals in connected accounts and shows whether each one was linked to the same transfer in another connected account. When a record was not linked, it names the rule that stopped the link: no hash, no record with that hash in the other connected accounts, a different asset or network, a missing date or more than seven days between the records, amounts that differ after the fee, several records sharing one hash, or an amount too small to carry a cost. Each row also says what the cost calculation did with the record: whether a verified original cost moved with all, part or none of a linked amount, or why a deposit counts as new money. A deposit also notes when Holdings shows that asset with other figures, such as purchase details entered by hand. The review uses the same matching rule and results as the cost calculation and never links records itself.
- Match transfers by looking up each deposit's transaction hash instead of comparing it with every withdrawal. The links are the same. In a local benchmark with 4,000 transfers between two accounts, matching took under 20 ms instead of over 7 seconds, and the whole cost calculation under 60 ms instead of over 7 seconds. That calculation runs whenever Holdings or the review refreshes.
- Translate the labels that the review shares with other views (Deposit, Withdrawal, Transfer, Network, Network fee, Date / time, Excluded from totals, Matched by transaction hash and Show 50 more) into Spanish, Russian, French and German as well.
- Match Kraken transfers for assets that Kraken lists under legacy names, such as XRP (XXRP), LTC (XLTC), XLM, XMR, ZEC and ETC. Deposit and withdrawal hashes now attach to these ledger movements, so cost and purchase date can follow a transfer from another connected account. Funding records saved before this change are matched as well.

## 2.16.0 — Research Lab and a calmer workspace

- Add saved desktop/mobile dashboards, a 44-entry tool library, 38 optional widget definitions, seven starter templates, encrypted notebooks and a guided learning path. Catalogue entries include explicit setup states, not a claim that every integration is live.
- Add 1–8 saved chart layouts with synchronization and shared streams; preserve drawings, execution markers and existing workflows.
- Add relative-performance, cycle, return, options, sequenced order-book, SEC, DeFi/yield and flow research with source/time/unit labels, scenario calculators and supported metric alerts.
- Add documented FRED, FMP and DefiLlama Pro routes and expand the remaining-access list. No paid subscription is purchased or missing data fabricated.
- Make black the default, add a top-right light-theme control and reduced-motion-aware transitions, retaining Cherry Red accents.
- Open Research from an unlocked parent without a second password through an exact-origin, one-use in-memory handoff. Explicit lock still locks related tabs; direct visits and refreshes require unlock.
- Update Learn FAST and document feature-by-feature coverage, calculations and remaining implementation.

Desktop, private web and source use 2.16.0. Store certification and installation remain separate stages. See [verification](docs/releases/2.16.0.md).

## 2.15.0 — Market intelligence, in Cherry Red

- Extend Research with optional funding, open interest, observed liquidations, whale activity, ETF flows and on-chain valuation panels. Reuse asset search, favourites and charts without changing portfolio calculations.
- Show Bybit settlement intervals, source timestamps, units, history limits and observed-session coverage. Keep modelled liquidation heatmaps separate from actual received events.
- Add public Hyperliquid address observations, persisted size changes, evidence links and filters. Transfers are never assumed to be trades.
- Add personal CoinGlass and Glassnode adapters with encrypted keys and clear plan/configuration states. These paid feeds require each user's permitted provider access; they are not bundled subscriptions.
- Add metric reminders with duplicate prevention, cooldowns, stale-data protection and retained trigger history. Existing price alerts remain intact.
- Replace the primary navy theme with Cherry Red, retain the logo design, and prevent bright Research frame/loading backgrounds.
- Extend Learn FAST, privacy notices and provider documentation. Keep desktop and web storage/privacy behaviour intact.

Windows, private web and source use version 2.15.0. Store certification and installation are separate from source publication and web deployment.

## 2.14.0 — Research workspace

- Open a dedicated HardEarner Research window or browser tab with overview, charts, screeners, news, notes and alerts.
- Add crypto rankings, dominance, market-cap breakdowns, stablecoin supply, TVL, movers, trends, heatmaps, economic calendar and source-linked collections.
- Restore useful initial precious-metal charts with daily gram history; offer observed spot sessions and separate intraday TradingView charts for all four metals.
- Show exact recorded executions and fees when hovering or tapping purchase/sale markers.
- Preserve tiny connected balances in totals while grouping them behind a reversible Holdings display filter. Prevent purchase history from recreating zero-balance assets.
- Give Stocks & funds a distinct building icon and update Learn FAST in English and Turkish.
- Isolate public embedded widgets from the encrypted vault and protect stream ownership across native windows.

The Windows package, private-web build and repository share version 2.14.0. Store availability depends on Microsoft certification; a source tag does not imply the installed app has updated. Web and Windows storage remain separate, and web alerts require a visible, online, unlocked page.
