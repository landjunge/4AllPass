# UI modernization: overall acceptance (plan point 11)

Documented end-to-end run: `frontend/e2e/local/acceptance.spec.ts` (disposable local one-process app, Chromium, Playwright).

| Area | What the run does | Result |
| --- | --- | --- |
| Operation | Create three logins, search, name sort, favorite, edit, copy password, import a CSV (review shows no password), delete → trash → restore | passed |
| Security | No secret in the list HTML; export is a download without any title or secret in the file; Lock empties the page of secrets; unlock shows passwords hidden | passed |
| Data integrity | Reload, unlock: every title, username and password of all four entries is identical; the favorite and the entry count are unchanged | passed |
| Integration | Settings reachable; machine access stays blocked in EN and DE; language switch keeps data; import and export through the management menu | passed |

Other acceptance evidence: `list-order`, `entry-detail`, `manage-menu`, `security-controls`, `design-standard`, `a11y-scan`, `shell-layout`, `shell-navigation` (12 tests, all passed together in a fresh vault); the earlier specs (16 passed) with the two known failures below. Unit tests 530/530.

## Not accepted, open
- **Real autofill:** `npm run test:e2e:autofill-local` (browser extension) fails in all 3 tests because the extension popup stays "Locked" after unlock. Cause not analysed, not compared with the baseline. Autofill in a browser page is therefore **not verified**; the detail view only shows readiness and hands over via "Open site".
- **Screen reader:** no VoiceOver/NVDA run; checks are scripted only.
- **Pre-existing red tests:** `browser-cards-import` and `first-run-access` assert German text while the app runs English (same failure on baseline `bae4cc28`).
- **Suite time:** the first-run project shares one vault; with all specs in one run the vault grows, each save gets slower and long specs hit their limit. Run spec groups separately.
- Native Tauri window, multi-vault and free categories are not part of this run (see the point reports in the whiteboard).
