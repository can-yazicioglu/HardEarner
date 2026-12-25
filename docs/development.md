# Development

## Requirements

- Node.js **24.x**, with npm, and Git.
- Windows for the Electron desktop target. Mac and Linux can build and test the web and shared modules.
- Chromium and WebKit installed by Playwright for browser tests.
- No API keys or cloud account are required for fixture tests.

```sh
npm run setup
npm run build
npm test
```

The root has no dependency installation of its own. Setup runs `npm ci` separately in `desktop/` and `web/`, using their lockfiles. If your npm policy blocks a package install script, review the named dependency; esbuild, Electron and workerd may need their binary installation steps.

## Useful commands

| Command | Result |
| --- | --- |
| `npm run setup` | Installs locked desktop and web dependencies. |
| `npm run build` | Builds `desktop/dist`, `web/dist` and `web/build/worker.mjs`. |
| `npm run start:desktop` | Launches Windows Electron with a separate development profile. |
| `npm run demo:web` | Starts the local, temporary web test harness at `http://127.0.0.1:8794`. |
| `npm test` | Runs desktop and web unit/integration tests, preparing the test Worker first. |
| `npm run test:web-ui` | Starts and stops its own local server, then runs thirteen suites in both Chromium and WebKit. |
| `npm run test:desktop-ui` | Runs three Electron UI suites with synthetic providers and separate temporary profiles. |

Prepare browser engines with:

```sh
node desktop/node_modules/playwright/cli.js install chromium webkit
```

On Linux CI, use `install --with-deps chromium webkit`. Stop a manually running demo before starting the browser test runner; both use port 8794. Screenshots and test profiles go under ignored `.artifacts/`.

The web preview has a synthetic identity and memory-only storage. Use test passwords and sample records. Its provider relay is real code, so **never enter real account credentials into the preview**. Browser tests stub provider responses themselves.

## Editing a shared feature

1. Edit the shared UI or core under `desktop/`, and review the adapter in `web/`.
2. Run both builds. Platform-specific substitutions must still match their expected source.
3. Run meaningful tests for the changed accounting, history or persistence behaviour.
4. For UI or vault changes, run the browser suites; for native behaviour, also test Electron on Windows.
5. Use sample accounts and separate profiles. Keep exported backups, logs with personal data and real provider credentials out of commits.

Neither tests nor CI deploy the website, sign packages, submit to Microsoft or modify a production vault. See [deployment](deployment.md) for those separate release steps.

## Test coverage

The current source contains 312 desktop/core tests and 33 web tests. Coverage includes money validation, acquisition lots, transfer matching and its review explanations, the cost explanations in Holdings and the translations of its summary, table and lot details, the missing costs review with the step for every reason, how far a balance is from its imported history and its translations, the translations of the Purchases tab and purchase log with the history notes and import errors shown there, the translations of the Performance tab and Stocks & funds with the errors, asset notes and fee types shown there, the web app's own texts in every language, search that ignores case, accents and the Turkish dotted and dotless i in every language with a check that no search compares text after toLowerCase() alone, fees, provider response parsing, funding lists that keep loading when another list stops early and their notes in every language, Kraken retries and legacy asset names, streaming, investments, encrypted file recovery, vault identity, revision conflicts and bounded request handling.

The result of a period in Performance is tested with examples worked out by hand and against a second calculation on 250 random portfolios with late balances, missing prices, transfers between accounts, accounts added and left out on the way, holdings edited by hand and changes without a record. `PORTFOLIOS=6000 node --test tests/performance-period.test.cjs` in `desktop/` checks more of them.

Research tests also cover funding percentages, open-interest side basis and history, ETF revisions, public-position changes, rate-limit isolation, liquidations, encrypted research settings and metric-alert cooldowns.

Browser suites cover cross-device vault saves, separate identities, wrong-password rejection, encrypted backup/restore, password rotation, in-flight lock safety, visible pen/line drawings, streamed candle updates, alerts, securities, transfer review, the missing costs review in both themes, the Purchases tab, purchase log and conversion import in all six languages, the Performance tab and Stocks & funds in all six languages with their phone layout, the result of a period in Performance with its chart, one asset, another currency, hidden balances and phone layout, the demo in the chosen language and currency, search in Holdings, the market lists and the FAQ in Turkish and Spanish, WCAG AA text contrast in both themes on every portfolio route and in every research window section at desktop and phone widths, and responsive navigation. Test evidence establishes behaviour against fixtures, not continuous live-provider availability.

## Dependency changes

Commit the matching lockfile whenever changing dependencies. The original manifests contain a few broad development-tool ranges; `npm ci` still installs exact locked versions. Review Electron and Worker runtime upgrades independently before distribution. The package versions identify source compatibility and are not evidence that a Store submission has been approved.

The desktop manifest pins the transitive `@electron/osx-sign` dependency to 2.7.1 because the previously cached 2.9.0 archive is no longer available from npm. This stays within the packager's compatible range and keeps fresh installations reproducible. The shipping desktop target remains Windows.
