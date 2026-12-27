# 4AllPass UI schema

This is the implementation contract for the 4AllPass Desk and its shared React surface. The [UI map](ui-map.md) describes the vault journeys and wireframes. The [security boundary](security-boundary.md) defines what the product actually enforces.

## Current shell and routes

| Area | Owner and behavior |
| --- | --- |
| Native Desk | Tauri owns the resizable `main` window (1256 × 780 on macOS, 1120 × 780 elsewhere, minimum 820 × 640) and hosts the React UI. The packaged window loads the bundled frontend. The loopback sidecar is a development/backend entry point. [Tauri configuration](../src-tauri/tauri.conf.json) |
| Family header | The packaged app reads its version using Tauri getVersion and displays it 1 px below the wordmark, left aligned at 11 px. The Magnet icon stays centered independently of this label. On macOS, a draggable title bar centers Magnet alone. The 100 px header contains a 28 px 4AllPass wordmark, six centered 44 px product icons and six 110 × 25 px name buttons with 4 px gaps. Each icon and name opens the same catalog target via native Launch Services. Selecting 4AllPass returns focus to the workspace. A failed or uncertain switch reports a localized message with no retry. The language switch, accessible lock status, Lock action and sign-out stay in the workspace. [App](../frontend/src/App.tsx) · [Family controls](../frontend/src/components/FamilyProductHeader.tsx) |
| Side panels | [FamilyPanels](../frontend/src/components/FamilyPanels.tsx) owns the two public macOS Showboxes. Each side reserves 292 px plus a divider. Below 1256 px one side fits, below 963 px both fold. Wider layouts restore the user's selection. The center retains 670 px. Selected product, sidebar and tab controls use a #62d6d3 border, tinted surface and heavier type. Each panel separates playback from campaign preferences. Only public channel IDs reach the player, independently of account and lock state. |
| Startup and vault | `App` renders loading, account, create/restore, unlock, or the unlocked vault according to application state. The unlocked workspace opens on Tresor/Vault. Vault, Browser, Access, and Settings are React state in the same document. Browser import and first-run onboarding use the existing vault flow. [App](../frontend/src/App.tsx) · [Vault page](../frontend/src/pages/VaultPage.tsx) · [Vault state](../frontend/src/hooks/vault/useVaultState.ts) |
| List and detail | The list owns sticky search and filters. The editor shows the current draft or the empty-state actions. From 1080 CSS px of workspace width the list fills the center and the editor sits in a separate right-hand surface. From 821 through 1079 px the list is 360 px and the editor takes the remaining width. At ≤820 px the editor moves below the list and its divider disappears. [Vault page](../frontend/src/pages/VaultPage.tsx) · [Desk styles](../frontend/src/desktop.css) · [Base styles](../frontend/src/styles.css) |

## Current controls and focus

| Role | Size, selection and behavior |
| --- | --- |
| Main navigation | Four HTML buttons in a labelled navigation region. The active destination exposes `aria-current="page"`. Native identifiers name the four buttons. A labelled content region identifies the section that is open. From 1080 CSS px of workspace width the navigation is a 176 px left rail with a visible active row. Below 1080 px it is a horizontal strip with a 2 px underline for the active destination and horizontal scrolling at narrow widths. [Vault tabs](../frontend/src/components/vault/VaultTabs.tsx) · [Desk styles](../frontend/src/desktop.css) |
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

## Magnet mode (shared family window frame)

Work plan `7bb627e45ec3`, design `d08b73529010`. The packaged 4AllPass app follows the protocol of
KiraBridge `docs/UI-SCHEMA.md` ("Native window geometry and Magnet mode"): one shared outer window
frame in `…/KiraBridge Family/Window Magnet/state.json` (v1, AppKit points, origin lower left),
writers serialized by a flock on `state.lock`, atomic replace. `src-tauri/src/magnet.rs` joins at
start (adopts the frame when family peers run), publishes own moves after a 33 ms settle while
focused, follows foreign changes (250 ms), ignores minimized/full-screen windows and frames on
vanished monitors, and keeps at least 820×640 outer (`tauri.conf.json` minWidth/minHeight). The
green toggle (`MagnetToggle`, centered in the window bar) exists only in the packaged app; `magnet_state` and `magnet_toggle` are
commands of the main window only. Default: on. Tested by Rust tests of the store, coordinates and
concurrency; native interaction requires separate verification.

### V0, V3, V4, V7 · Desktop 20 December 2026
Mac title bar hosts both Showbox controls via a portal on the right, independently of the centered Magnet. V3 offers vault cards with the creation date, short ID, selection mark and stable Family color (UTF-8 vault:<id>, FNV-1a 32, modulo eight). Changing selection remounts Unlock and clears the password. A signed-in account can add a vault here through V2 and the existing recovery kit. Local-only mode retains one vault. V4 repeats the selected badge. Lock before switching. V7 General contains a collapsed transfer form. A local adoption moves all local vaults before password validation. Only the displayed source may be copied. An account with multiple vaults chooses the source explicitly. Closing the form clears the password. No transfer prompt in the global header.

### V7 · Storage server

Validate the destination before signing out. Keep the existing server while the request
is pending and disable repeated saves. Reload only after confirmed logout and successful
readback of the new setting. On failure, show an unconfirmed change without displaying
transport details. A failed logout does not establish server-side revocation.

### Device revocation after restart

After restart the existing device banner identifies the pending target. No automatic request is issued. Confirm the device to check and resume revocation. A confirmed deletion offers refresh only. If the checkpoint cannot be read, the client reports the problem and blocks another rotation for that context.

### Showbox Family program

On macOS two public side panels can run before unlock. The center never mounts a second
pair. In the browser the unlocked list and details each have a Showbox tab. Arrow keys,
Home and End change the outer tabs. On first visit the paired Story may open automatically.
Locking unmounts both embedded players. Media and preferences are stored per side.


Each vault Showbox has the tabs Story, Program (campaign player), Films (bundled canvas demos in random order,
one a minute, general ones and those about 4AllPass, paused under reduced motion and while hidden), Help (searchable list and pointing mode), News (dated,
with source) and Extras (clock, local MP3). Films, help and news are static files of the app; this adds no
network destination. Pointing mode compares control labels locally and sends nothing.
In the embedded layout, selecting an entry or starting a new one switches the right side from the Showbox back to Details.
Campaigns are requested only while Program is on screen or the campaign settings have focus.

### Owner key checks

After a valid OpenRouter check the owner can expand the TollGate account reference. Changing the vault or revision discards the check panel state.

On macOS the unlocked Security settings provide an explicit OpenCode 2 import for OpenRouter. It adds one API entry after validation and leaves duplicates untouched.

### KirOS daily catalog review (desktop source)
Security → check an OpenRouter entry → expand the TollGate reference. On macOS an explicit
button enables one catalog review per Berlin calendar day for the current unlocked snapshot.
The status above the workspace pauses future orders from any vault tab. It distinguishes
waiting, confirmed settlement with reply, and unconfirmed or unavailable execution.
Lock, vault changes and app restart cancel the selection. Already dispatched work can incur costs.

### V7.4 · Family housekeeper

An unlocked desktop session can show a read-only count of similar groups and older entries beside the existing cleanup preview. The check is optional and appears only after confirmation by the registered KiraBridge instance and matching local owner and vault. Locking or switching the vault discards the result. The ordinary review and apply controls remain separate.
