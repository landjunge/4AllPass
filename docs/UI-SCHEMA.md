# 4AllPass UI schema

This is the implementation contract for the 4AllPass Desk and its shared React surface. The [UI map](ui-map.md) describes the vault journeys and wireframes. The [security boundary](security-boundary.md) defines what the product actually enforces.

## Current shell and routes

| Area | Owner and behavior |
| --- | --- |
| Native Desk | Tauri owns the resizable `main` window (1120 × 780 logical pixels initially, minimum 800 × 560) and hosts the React UI. The packaged window loads the bundled frontend. The loopback sidecar is a development/backend entry point. [Tauri configuration](../src-tauri/tauri.conf.json) |
| Family header | React owns the 4AllPass wordmark, five centered family targets, the DE/EN control and the session controls. The family header has a 64 CSS px minimum and each product target is 44 × 44 CSS px. Below 761 px the utility controls wrap onto a separate row. Vault lock state uses a colored dot with localized text. The localized text and the 4AllPass product name label a dedicated status element for assistive technologies and native navigation. Keyboard focus on the Family buttons and header utilities uses an accent from the blue 4AllPass wordmark. The Family controls use the current DE/EN selection even when the shared header loads after a language change. The separately identified Lock button appears in the unlocked state and sign-out is available for a non-local account. The native family-switch command accepts a catalog ID. [App](../frontend/src/App.tsx) · [Desk styles](../frontend/src/desktop.css) · [Family assets](../frontend/public/networkpunkt/networkpunkt-appbar.css) · [Native switch](../src-tauri/src/family_switch.rs) |
| Startup and vault | `App` renders loading, account, create/restore, unlock, or the unlocked vault according to application state. The unlocked workspace opens on Tresor/Vault. Vault, Browser, Access, and Settings are React state in the same document. Browser import and first-run onboarding use the existing vault flow. [App](../frontend/src/App.tsx) · [Vault page](../frontend/src/pages/VaultPage.tsx) · [Vault state](../frontend/src/hooks/vault/useVaultState.ts) |
| List and detail | The list owns sticky search and filters. The editor shows the current draft or the empty-state actions. From 1080 CSS px the list fills the center and the editor sits in a separate right-hand surface. From 821 through 1079 px the list is 360 px and the editor takes the remaining width. At ≤820 px the editor moves below the list and its divider disappears. [Vault page](../frontend/src/pages/VaultPage.tsx) · [Desk styles](../frontend/src/desktop.css) · [Base styles](../frontend/src/styles.css) |

## Current controls and focus

| Role | Size, selection and behavior |
| --- | --- |
| Main navigation | Four HTML buttons in a labelled navigation region. The active destination exposes `aria-current="page"`. Native identifiers name the four buttons. A labelled content region identifies the section that is open. From 1080 CSS px the navigation is a 176 px left rail with a visible active row. Below 1080 px it is a horizontal strip with a 2 px underline for the active destination and horizontal scrolling at narrow widths. [Vault tabs](../frontend/src/components/vault/VaultTabs.tsx) · [Desk styles](../frontend/src/desktop.css) |
| Search, add, import and filters | Labelled search input, primary Add button, disclosure for other entry types, labelled file input and filter buttons with `aria-pressed`. Filters and search retain separate empty states. [Search and filters](../frontend/src/components/vault/VaultSearchAndFilters.tsx) · [Vault list](../frontend/src/components/vault/VaultList.tsx) |
| Entry selection and favorite | Each row has a selection button and a separate favorite toggle. Each exposes its own state via `aria-pressed`. Selecting an entry opens the editor and marks the row. At ≤820 px activation moves focus to the labelled details region and Cancel returns focus to the originating row. At wider sizes the row retains keyboard focus. [Vault page](../frontend/src/pages/VaultPage.tsx) · [Vault list](../frontend/src/components/vault/VaultList.tsx) · [Base styles](../frontend/src/styles.css) |
| Editor | Masked secret inputs, explicit reveal and copy controls, primary Save, Cancel and a separate destructive action. Keep the field-specific labels, feedback and existing lock/recovery boundaries when moving controls. [Editor](../frontend/src/components/vault/VaultEntryForm.tsx) · [Security boundary](security-boundary.md) |
| Similar entries | Settings → Security → Check cleanup shows a read-only preview. The preview remains visible through presentation updates such as language changes or leak-check completion. A changed vault entry snapshot invalidates it. [Cleanup panel](../frontend/src/components/vault/VaultCleanupPanel.tsx) · [Vault state](../frontend/src/hooks/vault/useVaultState.ts) |
| Cleanup preview | Each similar group checkbox has a localized accessible name with its position among the similar groups and its number of entries. Its accessible description references the existing visible server address and account text. Entry names stay in the visible preview. Selection remains independent for each finding. [Cleanup panel](../frontend/src/components/vault/VaultCleanupPanel.tsx) |
| Shared roles | Styles use the dark NetzwerkPunkt surface and AP4 identity. Standard button/input/select minimum is 40 CSS px and coarse-pointer controls use 44 px. The shared radius is 0 px, body text 14 px, and keyboard focus uses a 2 px outline with 3 px offset. [Shared tokens](../frontend/src/networkpunkt.css) · [Token adapter](../frontend/src/tokens.css) · [Focus and control styles](../frontend/src/desktop.css) · [AP4 assets](../brand/README.md) |

## Family alignment

The KiraBridge family console at `05b86c9` is the implementation reference for the centered 64-point header, neutral palette, and left navigation, center work area and right detail at larger sizes. The originating [Agent Authority reference](https://github.com/landjunge/AgentAuthority/blob/0b27b01df5a6f0da19e5ad4424449a8134b26aac/docs/native-macos-20261012/native-dark.png) and [its native controls](https://github.com/landjunge/AgentAuthority/blob/0b27b01df5a6f0da19e5ad4424449a8134b26aac/native/macos/Sources/AgentAuthorityMac/Theme.swift) record the family direction. ThreadDesk decisions are Big Plan `cd7aae5362cd`, `eb87628ca009` and 4AllPass Arbeiten `5358e53b7174`.

4AllPass uses the standard Tauri title bar and responsive React panes. The side panes change placement at the width thresholds above. Independent pane resizing and collapse controls remain open in the family alignment.

Vault stays the entry point. Browser import and autofill, vault access, and settings keep their existing product meanings and permission boundaries. Use the same shared role where controls have the same function.

## Verification

Use the isolated local fixture with a built frontend and the existing backend test venv. The config creates fresh temporary vault data and owns its listeners. Use the fixture data in any screenshots.

```sh
npm run typecheck -w @4allpass/frontend
npm run build -w @4allpass/frontend
npm run test:e2e:local -w @4allpass/frontend -- --project=first-run vault-desk shared-desktop appbar-css-lang
```

The [local Playwright config](../frontend/playwright.local.config.ts) and [local fixtures](../frontend/e2e/local/) cover browser behavior. For native behavior use the [isolated WKWebView journey](desktop-native-normal-probe.md). Verify the wide rail, the intermediate horizontal navigation and the compact detail at the 820 px stacking boundary. Exercise DE/EN and first focus, tab/row selection, enter and exit detail, empty/search-empty/error states and lock. The [synthetic vault capture](evidence/design-alignment-20261018/ui-proof.json) is dated evidence. Record the tested revision, environment and surface with fresh proof.
