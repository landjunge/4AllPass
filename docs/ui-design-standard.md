# 4AllPass UI design standard

The [KiraBridge Family UI schema](https://github.com/landjunge/KiraBridge/blob/5fb82869d0b6154f13ea30d38a6e97b19cf3b443/docs/UI-SCHEMA.md) and ThreadDesk decisions #539, #540 and #551 set the header, pane proportions and behavior. The 4AllPass workspace uses the shared `frontend/src/networkpunkt.css` foundation.

## Product colour
Turquoise `#6be4f2`, sampled from the approved AP4 mark (`brand/ap4`, dominant `#68e0f0`). It replaces only the foundation's action and focus tokens in `frontend/src/tokens.css`; neutrals, status colours, radius 0, 14 px body and 40/44 px controls stay as pinned.

| Use | Token | Value | Checked |
| --- | --- | --- | --- |
| Primary action, focus | `--np-action`, `--np-focus` | `#6be4f2` | button text on action ≥ 7:1, focus vs canvas ≥ 3:1 |
| Emphasis text | `--accent-hi` | `#9cf0f7` | |
| Muted text on panels | `--np-muted` | `#afb6c1` | ≥ 4.5:1 |

## Shared components

`VaultShell` places the two pane controls in the Family header and lays out `VaultNav`, the entry list and `VaultEntryForm`. Each divider works by mouse and keyboard. Compact layouts give the list space while keeping the search and selected entry accessible. `VaultManageMenu` provides import, encrypted export and preferences. [UI schema](UI-SCHEMA.md)

## Mockups
Generated from the running app by `frontend/e2e/local/design-standard.spec.ts` (`MOCKUP_DIR=docs/ui-mockups`).

![Desktop](ui-mockups/vault-desktop.png)
![Compact](ui-mockups/vault-compact.png)

## Verification

The local Playwright fixture exercises keyboard operation, names and landmarks, text contrast and compact layout with synthetic vault data. VoiceOver and the installed native window have separate acceptance paths.
