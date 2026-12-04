# 4AllPass UI design standard (plan point 08)

Reference: KiraBridge `docs/UI-SCHEMA.md` (header, two collapsible sides, central list, flat squared controls) on the shared foundation `frontend/src/networkpunkt.css` (pinned, not edited).

## Product colour
Turquoise `#6be4f2`, sampled from the approved AP4 mark (`brand/ap4`, dominant `#68e0f0`). It replaces only the foundation's action and focus tokens in `frontend/src/tokens.css`; neutrals, status colours, radius 0, 14 px body and 40/44 px controls stay as pinned.

| Use | Token | Value | Checked |
| --- | --- | --- | --- |
| Primary action, focus | `--np-action`, `--np-focus` | `#6be4f2` | button text on action ≥ 7:1, focus vs canvas ≥ 3:1 |
| Emphasis text | `--accent-hi` | `#9cf0f7` | |
| Muted text on panels | `--np-muted` | `#afb6c1` | ≥ 4.5:1 |

## Shared components
`VaultShell` (header, two collapsible sides), `VaultNav`, `VaultManageMenu`, `VaultSearchAndFilters`, `VaultList`, `VaultEntryForm`, status pills (`issue-pill`), chips. They use only the tokens above, no local colours. Contract rows are in `docs/UI-SCHEMA.md`.

## Mockups
Generated from the running app by `frontend/e2e/local/design-standard.spec.ts` (`MOCKUP_DIR=docs/ui-mockups`).

![Desktop](ui-mockups/vault-desktop.png)
![Compact](ui-mockups/vault-compact.png)

## Desktop window (macOS)

The Tauri window on macOS follows the KiraBridge window: overlay title bar with hidden title, the web header acts as toolbar, and the two side toggles sit in the header. Details are in the "Desktop window (macOS)" row of [UI-SCHEMA](UI-SCHEMA.md).

- Only in Tauri on macOS (feature detection). Browser, Windows and Linux are unchanged.
- Drag region on the header background and brand only; controls are never drag regions. The header keeps the turquoise `#6be4f2` focus ring and radius 0 of the standard.
- Left inset of 84 px keeps content clear of the traffic lights; no private macOS API is used.
- When the window is too narrow for a side, the side leaves the layout (centre keeps its 670 px) and the toolbar says it needs a wider window.
- Not covered by the web tests: the real native window (traffic-light position, dragging). Check it by hand in the built app.

## Known gaps
- "Settings" appears in the main tabs and in the management menu.
- Accessibility is checked by scripted structure, name, contrast and keyboard tests (`a11y-scan.spec.ts`), not by a real screen reader (VoiceOver, NVDA) or a third-party engine such as axe.
