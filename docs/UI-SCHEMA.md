# 4AllPass UI schema

This is the implementation contract for the standalone 4AllPass Desk and its shared React workspace. The [UI map](ui-map.md) describes the vault journeys and wireframes. The [security boundary](security-boundary.md) defines the product's access model.

## Shell and routes

| Area | Owner and behavior |
| --- | --- |
| Native Desk | Tauri owns the resizable window (initially 1120 × 780, minimum 800 × 560 logical pixels) and system window controls. The desktop loads the bundled React frontend. [Tauri configuration](../src-tauri/tauri.conf.json) |
| Family header | A single React header holds the AP4 wordmark, five destinations from the shared standalone Family catalog, vault status and utility controls. Its base height is 64 CSS px and the product targets are 44 × 44 CSS px. The utility controls wrap when space is limited. The left and right pane buttons sit in this header. The native Family switch accepts a catalog ID. [App](../frontend/src/App.tsx) · [Desk styles](../frontend/src/desktop.css) · [Family assets](../frontend/public/networkpunkt/networkpunkt-appbar.css) · [Native switch](../src-tauri/src/family_switch.rs) |
| Startup and vault | The app renders loading, account, create/restore, unlock or the unlocked vault according to application state. The unlocked workspace opens on Tresor/Vault. Browser import and first-run onboarding use the existing vault flow. [App](../frontend/src/App.tsx) · [Vault state](../frontend/src/hooks/vault/useVaultState.ts) |
| Sidebars | Navigation is on the left, the list in the center and entry details on the right. The header toggles the two sides independently. Drag a divider or use its arrow keys to resize. Width ranges are 176–220 and 292–370 CSS px. Widths and visibility are layout preferences in `4allpass.shell.sidebars`. Under 854 CSS px the columns stack. At intermediate widths, the editor can open below the list when there is too little space for a separate right column. Both temporary arrangements preserve the chosen entry and stored preferences. [Shell](../frontend/src/components/vault/VaultShell.tsx) · [Side state](../frontend/src/hooks/vault/useSidebars.ts) |
| Navigation and search | The left side contains vault search, All entries, Favorites, the current vault, kind categories, Security overview and Trash. The current item exposes its selected state. Categories map to the supported entry kinds. When the navigation is closed, the list exposes search and the category filters. [Nav](../frontend/src/components/vault/VaultNav.tsx) · [Vault page](../frontend/src/pages/VaultPage.tsx) |
| Entries | Search matches name, account, URL, provider and host. The sort menu offers recently changed, name and account. Rows show the name, icon, kind, a masked account or host and existing status markers. Duplicate markers use kind, protocol, port, host and account. Passwords never appear in rows. [Order](../frontend/src/utils/vault/list-order.ts) · [List](../frontend/src/components/vault/VaultList.tsx) |
| Details | The current draft provides create, edit, save and copy. Hidden secrets require an explicit reveal and are hidden on selection change. Website logins show Autofill readiness. Open site accepts HTTP and HTTPS and delegates filling to the browser extension. In the compact stacked view, selecting an entry moves focus to the labelled details and Cancel returns it to the originating row. [Status](../frontend/src/utils/vault/autofill.ts) · [Form](../frontend/src/components/vault/VaultEntryForm.tsx) · [Vault page](../frontend/src/pages/VaultPage.tsx) |
| Management | Import opens the existing review flow. Export downloads the ciphertext-only backup. Settings opens the existing preferences and has one entry point in the management group. The management group remains reachable next to the list when the left pane is collapsed. [Menu](../frontend/src/components/vault/VaultManageMenu.tsx) |
| Security controls | Lock removes entries from the DOM and clears a copied secret if the clipboard still holds exactly that value. Automatic clipboard clearing uses the same check after 30 seconds. [Clipboard](../frontend/src/lib/clipboard.ts) · [Lifecycle](../frontend/src/modules/vault-lifecycle/index.ts) |
| Cleanup preview | Settings → Security → Check cleanup shows a read-only preview. Presentation updates leave the preview visible, while a changed entry snapshot invalidates it. Each similar-group checkbox has a localized accessible name with its position and count, and an accessible description with the visible server and account context. [Cleanup panel](../frontend/src/components/vault/VaultCleanupPanel.tsx) · [Vault state](../frontend/src/hooks/vault/useVaultState.ts) |

## Controls and focus

- Vault, Browser and Access use a labelled navigation region. The active destination exposes its state to assistive technology. Entry selection and favorite state have separate controls. Wide selection keeps focus on the row. [Vault tabs](../frontend/src/components/vault/VaultTabs.tsx) · [Vault list](../frontend/src/components/vault/VaultList.tsx)
- Pane toggles, dividers and product navigation have localized accessible names and visible focus. Use Enter or Space on a pane toggle and the arrow keys on a divider. [Shell](../frontend/src/components/vault/VaultShell.tsx) · [Accessibility tests](../frontend/e2e/local/a11y-scan.spec.ts)
- The shared dark surface uses the AP4 identity and turquoise `#6be4f2` for actions and focus. Regular controls have a 40 CSS px minimum and coarse-pointer controls use 44 CSS px. [Design standard and mockups](ui-design-standard.md) · [Shared tokens](../frontend/src/networkpunkt.css) · [Product tokens](../frontend/src/tokens.css)

## KiraBridge Family alignment

The [KiraBridge Family reference](https://github.com/landjunge/KiraBridge/blob/5fb82869d0b6154f13ea30d38a6e97b19cf3b443/docs/UI-SCHEMA.md) and ThreadDesk decisions #534 (`a5da69ff6bb2`), #540 (`2574937399b7`) and #551 (`977a79e2266b`) define the header, pane roles and sidebar mechanics. 4AllPass applies those conventions in its standalone Tauri and browser workspace. ThreadDesk #536 (`5d218d6b3dd1`) defines a separate, owner-authorized projection for the 4AllPass view inside KiraBridge.

## Verification

Use the isolated local fixture with a built frontend and the existing backend test environment. The fixture creates fresh vault data and owns its listeners. Use synthetic data for screenshots.

```sh
npm run typecheck -w @4allpass/frontend
npm run build -w @4allpass/frontend
npm run test:e2e:local -w @4allpass/frontend -- --project=first-run shell-layout shell-navigation shared-desktop appbar-css-lang security-controls
```

Check wide and compact layouts, independent pane widths and visibility, restoration after reload, search and selection, DE/EN, keyboard focus, and lock. The [native WKWebView journey](desktop-native-normal-probe.md) covers the separately packaged desktop entry point.
