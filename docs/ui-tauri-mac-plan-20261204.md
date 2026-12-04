# Plan: Autofill clarification, PR, and the 4AllPass desktop window like KiraBridge on macOS (Tauri)

Status 2026-12-04. Branch `feat/ui-modernization-20261203` (9 plan points done, see the point reports in the whiteboard "KiraBridge Arbeiten", entry 551 and results).
Reference: KiraBridge native macOS window (`integrations/desktop/FamilyShell.swift`, `FamilySidebar.swift`: toolbar toggles for the two sides, SF symbols, sidebar width limits, "needs a wider window" states). The whiteboard has no further Tauri-specific specification, so the target below is derived from that code and from plan point 02 (title bar still the default Tauri one).

## Track A: Autofill with the real extension (blocks acceptance of points 05 and 11)
A1. Reproduce `npm run test:e2e:autofill-local` and read the extension popup state: why `#status` stays "Locked" after "unlock".
A2. Decide by evidence whether the cause is the test environment (extension build, Chromium launch, port 8794), the extension unlock flow, or the app UI. Compare with baseline `bae4cc28` in a worktree built outside the repo checkout.
A3. Fix the smallest cause, keep the fix in its own commit, run `autofill-local` (3 tests) green. If it is an environment limit, record it as a blocker (`problem` entry) with the exact observation.
Acceptance: 3 of 3 tests pass, or a documented blocker; no change to unrelated areas.

## Track B: Tauri macOS window like KiraBridge
B1. Facts first: Tauri version and what the window can do (title bar style, hidden title, traffic-light position, drag regions, minimum size); can `cargo` build here (the Homebrew `cargo` is broken: missing `libllhttp`; `rustc` works). Record what can and cannot be built and tested.
B2. Window config in `src-tauri/tauri.conf.json` for macOS: overlay title bar, hidden title, traffic-light inset, minimum size aligned with the two-sided shell (KB narrow states), no private macOS API, no change to CSP or capabilities beyond what dragging needs (the `core:default` set already covers window dragging; verify).
B3. Frontend: header becomes the toolbar. Drag region on the header background (not on buttons), left inset for the traffic lights only inside Tauri on macOS (feature-detect, browser and Windows/Linux unchanged), the two side toggles move into the header like KiraBridge's toolbar, labels "needs a wider window" when the window is too narrow.
B4. Tests: Playwright (web) for the layout with a simulated Tauri flag (inset, drag region present, toggles reachable, no overlap at 820/1120/1440 px); Rust/native probe tests that already exist keep passing; if a native build is possible, one real screenshot of the window.
B5. Docs: UI-SCHEMA row "Desktop window (macOS)", point report in the whiteboard.
Acceptance: web tests green and, if buildable, a native screenshot; otherwise the exact build blocker is documented and the web-side behaviour is proven.

## Track C: Pull request (outward action, only with explicit go)
C1. Read `docs/git-workflow.md`. C2. Rebase check, full group-wise test run (spec groups run separately because the shared vault slows long runs). C3. Draft the PR body ending with the Claude Code line. C4. Push and open the PR only after the user says so.

## Team split (parallel, isolated)
- Agent 1: Track A (analysis and fix in an isolated worktree).
- Agent 2: Track B1 (feasibility facts, read-only) then B2 to B4 in an isolated worktree on a child branch.
- Main session: coordination, review of both results, merging the commits into the feature branch, whiteboard documentation with read-back, Track C preparation.
