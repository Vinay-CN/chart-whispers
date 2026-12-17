# Evidence — Stage: Design

## Sessions

| Date | Surface (CLI / IDE / Cloud / GitHub review / exec in CI) | Model | Reasoning effort | Why this model + effort | Task / prompt (short) | Result | Commit / PR / issue link |
|---|---|---|---|---|---|---|---|
| 2026-12-13 | Codex desktop (IDE), gh CLI | GPT-6 Luna | Medium | Full scaffold and symbol import workflow from the merged product spec | Rebuild the scaffold on main with official-source symbol refresh and complete migrations | Lint, typecheck and unit tests pass. NSE/Angel endpoints were unreachable, so the CSV is marked placeholder. Older scaffold PR #21 was superseded after scope change. | [PR #47](https://github.com/Vinay-CN/chart-whispers/pull/47) |
| 2026-12-14 | Codex desktop (IDE), CLI | Pending confirmation | Pending confirmation | Parser and source-refresh debugging; selection not visible in session context | Replace NSE-dependent symbol refresh with Angel One scrip master, Nifty 500 sectors and local overrides | Added retrying downloads, `--from-file`, sector overrides, fixtures and parser tests. NSE blocked non-browser requests, so the F&O universe and lot sizes now come from Angel One FUTSTK contracts; no NSE URL is fetched. Tests, typecheck and lint pass. | Pending push to `feat/scaffold` |
| 2026-12-14 | Codex desktop (IDE), CLI | Pending confirmation | Pending confirmation | Follow-up parser diagnosis | Explain and handle Nifty Indices returning HTML instead of CSV | Added detection for HTML/error pages with a source-specific message and browser-download/`--from-file` instructions; parser test added. | Pending push to `feat/scaffold` |
| 2026-12-17 | Codex desktop (IDE), CLI | GPT-6.2 Luna | Medium | Clear local data transformation with bounded parsing rules and fixture coverage | Replace network symbol downloads with the two supplied local CSV files | Generated 224 rows (218 stocks, 6 indices), assigned UJJIVANSFB to an existing Nifty Industry category, added local parser tests and Angel token TODO issue #49. Network downloads were removed because NSE/Nifty endpoints blocked automated access; the local source files are gitignored and used as-is. INOXWIND's source `-` for January lot size is represented as blank. | [PR #50](https://github.com/Vinay-CN/chart-whispers/pull/50) |

## Screenshots

## Notes

- NSE blocked automated refresh requests, including the `.in` underlyings endpoint. The source changed to Angel One's public instrument master because it provides the FUTSTK universe, expiry lot sizes and matching NSE cash tokens in one file. Nifty 500 remains the sector source, with explicit overrides for symbols outside that index.
- On 2026-12-17, the source changed again from network fetch to the owner's local `data/raw/` files after the Nifty sector endpoint returned HTML. F&O lots now come directly from `niftyFnO.csv`; sectors join on Symbol from `ind_nifty500list.csv`. The raw files remain gitignored and unchanged.
