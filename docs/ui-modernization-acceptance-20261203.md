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
- **Screen reader:** no VoiceOver/NVDA run; checks are scripted only.
- **Suite time:** the first-run project shares one vault; with all specs in one run the vault grows, each save gets slower and long specs hit their limit. Run spec groups separately.
- Native Tauri window, multi-vault and free categories are not part of this run (see the point reports in the whiteboard).

## Update 2026-12-04
- **Real autofill now verified:** `autofill-local` with the real extension passes 3 of 3. Cause of the earlier failure: the extension popup marked e-mail and account password as required when the app on the default port 8788 (the installed app on this Mac) reported other accounts, and never reset that when another API origin was typed; the browser silently blocked the unlock submit. Fix in `extension/src/popup.ts` (re-check on API input, ignore stale answers). The same popup code exists on the base commit; the test was not run there, so "pre-existing" is derived from the code, not measured.
- **Tauri macOS window like KiraBridge:** overlay title bar, header as toolbar, side toggles in the header, "needs a wider window" states; `tauri-window.spec.ts` (3 tests) plus mockups `ui-mockups/tauri-mac-1280.png` and `tauri-mac-960.png`. Rust: `cargo check`/`test --offline` pass in the agent worktree (99 tests). **Not verified:** the real native window (not started: the installed app owns port 8788), traffic-light position, real window dragging, Windows/Linux.
- Regression after the merge: extension unit 89/89, frontend unit 530/530, old specs 15 passed, new specs 11 + 5 passed in separate groups.
- **Old red specs repaired:** `browser-cards-import` and `first-run-access` asserted German text and an ambiguous `status` role; they now match the English UI and the paragraph status. Both pass (test-only change). All first-run specs have now passed in separate groups.
- **Native Tauri window (2026-12-04, measured):** Debug build with isolated data dir (`FOURALLPASS_DATA_DIR`), window 1280x800, traffic lights and inset visible, language switch clickable. Real dragging first failed: only the header and brand carried `data-tauri-drag-region`, the shared product strip's containers did not. Fixed with `useDragRegions` (every non-interactive header element, never controls); afterwards the window moved from 160,32 to 280,52 when dragged from empty header space. Not verified natively: minimum size 920x560 (resize attempt did not reach the edge), Windows/Linux, release bundle.
