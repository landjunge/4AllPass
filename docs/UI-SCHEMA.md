# 4AllPass UI schema

This is the implementation contract for the 4AllPass Desk and its shared React surface. The [UI map](ui-map.md) describes the vault journeys and wireframes. The [security boundary](security-boundary.md) defines what the product actually enforces.

## Current shell and routes

| Area | Owner and behavior |
| --- | --- |
| Native Desk | Tauri owns the resizable `main` window (1120 × 780 logical pixels initially, minimum 800 × 560) and hosts the React UI. The packaged window loads the bundled frontend. The loopback sidecar is a development/backend entry point. [Tauri configuration](../src-tauri/tauri.conf.json) |
| Web header | React owns the wordmark, family product row, DE/EN, and session controls. The header has a 48 px CSS minimum, and the five family targets are 44 × 44 px. Lock appears in the unlocked state. Sign-out is available for a non-local account. The native family-switch command accepts a catalog ID. [App](../frontend/src/App.tsx) · [Desk styles](../frontend/src/desktop.css) · [Family assets](../frontend/public/networkpunkt/networkpunkt-appbar.css) · [Native switch](../src-tauri/src/family_switch.rs) |
| Startup and vault | `App` renders loading, account, create/restore, unlock, or the unlocked vault according to application state. The unlocked workspace opens on Tresor/Vault. Vault, Browser, Access, and Settings are React state in the same document. Browser import and first-run onboarding use the existing vault flow. [App](../frontend/src/App.tsx) · [Vault page](../frontend/src/pages/VaultPage.tsx) · [Vault state](../frontend/src/hooks/vault/useVaultState.ts) |
| Shell sides | `VaultShell` wraps the unlocked workspace: left navigation (the main tabs, stacked), central work area, right detail (entries view only). Widths are clamp 176–220 / flexible ≥670 / 292–370 px with a 12 px gap. Two toggle buttons (`aria-expanded`, `aria-controls`) collapse each side; the choice is kept in `localStorage` key `4allpass.shell.sidebars` (layout preference only). At ≤820 CSS px the shell is one column. [Shell](../frontend/src/components/vault/VaultShell.tsx) · [Side state](../frontend/src/hooks/vault/useSidebars.ts) · [Desk styles](../frontend/src/desktop.css) |
| Left navigation | `VaultNav` sits under the main tabs in the left side: All entries and Favorites (list filters), Vaults (the one open vault, `aria-current`, not switchable), Categories (Logins, API keys, Servers = entry kinds), Security overview and Trash (open the Settings panes). The current item has `aria-current="page"`; counts are shown for lists and trash. Categories are the existing entry kinds, there is no free category model yet. [Nav](../frontend/src/components/vault/VaultNav.tsx) · [Desk styles](../frontend/src/desktop.css) |
| Entry list | Search (name, username, URL, provider, host), kind/favorites/short filters and a sort select (`list-sort`: last changed = grouped default view, name A–Z, username A–Z; empty values last). Rows show icon, name, username/host, kind and flags. The `Duplicate` pill marks entries with the same kind, protocol, port, host and account; passwords are never compared or rendered in the list. [Order](../frontend/src/utils/vault/list-order.ts) · [List](../frontend/src/components/vault/VaultList.tsx) |
| Detail view | Right side: show (secret hidden until `Show`, hidden again on selection change), create, edit/save, copy (username, password, timed clipboard) and an Autofill status for website logins (`autofill-status`, states ready / insecure / no credentials / missing or invalid URL; same scheme rule as the extension). `Open site` (`open-site`) opens only http(s) addresses with `noopener noreferrer`. The filling itself is done by the browser extension, not by this view. [Status](../frontend/src/utils/vault/autofill.ts) · [Form](../frontend/src/components/vault/VaultEntryForm.tsx) |
| Management menu | `VaultManageMenu` is its own navigation landmark (`Management`) in the left side below the entry navigation: Import (file picker, same review flow as before, moved out of the list header), Export (the existing ciphertext-only backup download, never a plaintext file) and Settings (opens the general pane). Status text is in a polite live region. [Menu](../frontend/src/components/vault/VaultManageMenu.tsx) |
| Security controls | Lock (`lock` in the header) closes the vault, removes entries from the DOM and overwrites a still-matching copied secret. Passwords are hidden by default and again after unlock or selection change. Copied secrets are overwritten after 30 s only while the clipboard still holds exactly that value; a replaced clipboard is never touched. Covered by `security-controls.spec.ts` and `clipboard.test.ts`. [Clipboard](../frontend/src/lib/clipboard.ts) · [Lifecycle](../frontend/src/modules/vault-lifecycle/index.ts) |
| Design standard | Product colour turquoise `#6be4f2` for action and focus via `tokens.css`; everything else from the pinned `networkpunkt.css`. Details, contrast values and mockups: [ui-design-standard](ui-design-standard.md). Test: `design-standard.spec.ts`. |
| Accessibility | One `h1` (visually hidden product name), one `main`, every `nav` named, `html lang` set. Every control has an accessible name, visible text meets WCAG AA contrast in vault, security, trash, settings, access and browser views. The whole vault view is reachable by Tab with a visible focus indicator and no trap; sidebars toggle by Enter/Space and keep focus; a form is completed by keyboard. At 640 px the product strip sits on its own header row so language switch and Lock stay clickable. Test: `a11y-scan.spec.ts`. |
| List and detail | Inside the shell, the center is the list (search and filters sticky) and the editor is the right side. The list owns sticky search and filters. The editor shows the current draft or the empty-state actions. At ≤820 CSS px the editor moves below the list and its divider disappears. [Vault page](../frontend/src/pages/VaultPage.tsx) · [Desk styles](../frontend/src/desktop.css) · [Base styles](../frontend/src/styles.css) |

## Current controls and focus

| Role | Size, selection and behavior |
| --- | --- |
| Main navigation | Four native HTML buttons in a labelled navigation region. The chosen tab gets `.active` and a 2 px underline. The tab row scrolls horizontally at narrow widths. [Vault tabs](../frontend/src/components/vault/VaultTabs.tsx) · [Desk styles](../frontend/src/desktop.css) |
| Search, add, import and filters | Labelled search input, primary Add button, disclosure for other entry types, labelled file input and filter buttons with `aria-pressed`. Filters and search retain separate empty states. [Search and filters](../frontend/src/components/vault/VaultSearchAndFilters.tsx) · [Vault list](../frontend/src/components/vault/VaultList.tsx) |
| Entry selection and favorite | Each row has a selection button and a separate favorite toggle with `aria-pressed`. Selection sets the edit draft and adds a border and 3 px leading inset. It leaves keyboard focus on the row. [Vault list](../frontend/src/components/vault/VaultList.tsx) · [Base styles](../frontend/src/styles.css) |
| Editor | Masked secret inputs, explicit reveal and copy controls, primary Save, Cancel and a separate destructive action. Keep the field-specific labels, feedback and existing lock/recovery boundaries when moving controls. [Editor](../frontend/src/components/vault/VaultEntryForm.tsx) · [Security boundary](security-boundary.md) |
| Shared roles | Styles use the dark NetzwerkPunkt surface and AP4 identity. Standard button/input/select minimum is 40 CSS px and coarse-pointer controls use 44 px. The shared radius is 0 px, body text 14 px, and keyboard focus uses a 2 px outline with 3 px offset. [Shared tokens](../frontend/src/networkpunkt.css) · [Token adapter](../frontend/src/tokens.css) · [Focus and control styles](../frontend/src/desktop.css) · [AP4 assets](../brand/README.md) |

## Agent Authority alignment

The [Agent Authority reference](https://github.com/landjunge/AgentAuthority/blob/0b27b01df5a6f0da19e5ad4424449a8134b26aac/docs/native-macos-20261012/native-dark.png) and [its native controls](https://github.com/landjunge/AgentAuthority/blob/0b27b01df5a6f0da19e5ad4424449a8134b26aac/native/macos/Sources/AgentAuthorityMac/Theme.swift) set the family target. ThreadDesk decisions are Big Plan `cd7aae5362cd`, `eb87628ca009` and 4AllPass Arbeiten `5358e53b7174`.

| Target | Current gap |
| --- | --- |
| One desktop shell with a 64-point family header, main navigation left, work area center and selected context right. Two independently resizable and collapsible sides give the center priority when tight. The family-basis widths are 176–220 / ≥670 / 292–370 logical pixels. | The standard Tauri title bar sits above the web header and horizontal vault navigation. The Vault alone has two fixed layout roles, and the live editor stacks below the list on a narrow window. There are no independent side controls. |
| The active destination and row expose selection to assistive technology. Selection keeps keyboard navigation usable and provides a reachable detail in a compact layout. | Current tab and row selection use CSS classes. Opening an entry from a long compact list can leave keyboard focus above the editor. |

Vault stays the entry point. Browser import and autofill, vault access, and settings keep their existing product meanings and permission boundaries. Use the same shared role where controls have the same function.

## Verification

Use the isolated local fixture with a built frontend and the existing backend test venv. The config creates fresh temporary vault data and owns its listeners. Use the fixture data in any screenshots.

```sh
npm run typecheck -w @4allpass/frontend
npm run build -w @4allpass/frontend
npm run test:e2e:local -w @4allpass/frontend -- --project=first-run vault-desk shared-desktop appbar-css-lang
```

The [local Playwright config](../frontend/playwright.local.config.ts) and [local fixtures](../frontend/e2e/local/) cover browser behavior. For native behavior use the [isolated WKWebView journey](desktop-native-normal-probe.md). Compare the same logical size as Agent Authority, with a compact run at the 820 px stacking boundary. Exercise DE/EN and first focus, tab/row selection, enter and exit detail, empty/search-empty/error states and lock. The [synthetic vault capture](evidence/design-alignment-20261018/ui-proof.json) is dated evidence. Record the tested revision, environment and surface with fresh proof.
