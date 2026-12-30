# 4AllPass UI schema

This is the implementation contract for the 4AllPass Desk and its shared React surface. The [UI map](ui-map.md) describes the vault journeys and wireframes. The [security boundary](security-boundary.md) defines what the product actually enforces.

## Native macOS development path

The [native desk](native-desk.md) is selected separately with `native-desk`. V0 uses the shared SwiftUI header. V1–V3 are SwiftUI account, vault selection, setup and unlock forms. V4 switches between entries, review and editor with pinned action buttons. V5 lists browser profiles, V6 shows the machine-access boundary and V7 holds General, Devices, Security and Trash. Native confirmation dialogs and file choosers cover V8. The two native Showbox players start closed with playback off. The candidate uses the 171 pt KiraBridge layout and turquoise controls described in the native desk notes. The table below describes the release path until the separate native acceptance has passed.

The native OpenRouter entry offers a five-minute wait for one newly signed KiraBridge request. It stops on cancellation, ambiguity or leaving the editor. The owner reviews the model, task and prompt before a separate confirmation. Waiting does not send an API request or grant daily access. The status identifies the source, model and request, plus the native task for a worker.

The two header lights report service reachability. The storage label shows where account and vault calls go. Refresh checks the selected service, the signed-in vault list and the open revision. When a remote origin is selected, the local check sends no credentials. With local storage, an optional owner-only `Native/status-port` file enables a separate loopback health probe. It contains only the port of a private tunnel. It never selects a storage origin, transfers account state or starts a sync. A revision mismatch requires review before saving.

The native title bar places the language globe and settings gear before the two sidebar controls. The globe switches between German and English even while locked. The gear opens settings only from the unlocked home view. The center toolbar contains Vault, Browser, Access and Lock. The white 0.85 pt contour follows only the turquoise “Pass” glyphs.

## Current shell and routes

| Area | Owner and behavior |
| --- | --- |
| Native Desk | Tauri owns the resizable main window (1256 × 780 on macOS, 1120 × 780 elsewhere, minimum 820 × 640). On macOS the [SwiftUI workspace](../src-tauri/swift/Desktop.swift) takes the top 180 pt. The same bundled WKWebView keeps the vault, form state, Showbox media and session controls. Auxiliary prompts, browser, Linux and Windows keep their existing surfaces. |
| Family header | A 36 pt title strip surrounds the centered green magnet with left and right panel toggles. The [100 pt Family header](../src-tauri/swift/FamilyHeader.swift) follows ThreadDesk 4a255db. The 28 pt wordmark sits above the 11 pt bundle version. Each 36 pt icon has a 44 pt hit area and a matching 110 × 25 pt name button. The selected product uses the AP4 accent. Published compatible GitHub release metadata determines orange update indicators. No installer runs. The local light reflects an unauthenticated health check through the existing sidecar command. Refresh checks health without reloading the document. The server light stays unknown without a verified server signal. Neither light indicates vault unlock. |
| Side panels | [FamilyPanels](../frontend/src/components/FamilyPanels.tsx) owns visibility. Each side reserves 292 px plus a divider. Below 1256 px one side fits, below 963 px both fold. Wider layouts restore the user's selection. The center retains 670 px. The 42 pt SwiftUI action row aligns Showbox and Display above each visible side. Selected controls use a 50% pink stroke. Playback and campaign settings use the existing public channel player. |
| Input and focus | The [presentation adapter](../frontend/src/lib/swift-desktop.ts) sends only status flags and a fixed section enum to Swift. Native actions map to existing controls by catalog ID. Selecting 4AllPass or changing sections focuses the workspace. Switching uses the existing broker with no automatic retry. Blocking dialogs retain focus and suppress native actions. The native Lock action uses the same lock handler. Language, account, lock status and sign-out stay in the web workspace. |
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

The original KiraBridge family console at `05b86c9` established the neutral palette and three-pane layout. The current macOS geometry follows ThreadDesk. The originating [Agent Authority reference](https://github.com/landjunge/AgentAuthority/blob/0b27b01df5a6f0da19e5ad4424449a8134b26aac/docs/native-macos-20261012/native-dark.png) and [its native controls](https://github.com/landjunge/AgentAuthority/blob/0b27b01df5a6f0da19e5ad4424449a8134b26aac/native/macos/Sources/AgentAuthorityMac/Theme.swift) record the family direction. ThreadDesk decisions are Big Plan `cd7aae5362cd`, `eb87628ca009` and 4AllPass Arbeiten `5358e53b7174`.

On macOS the SwiftUI host uses the ThreadDesk 4a255db title strip, header and button geometry. The web content uses matching dark surfaces and two rows of three Showbox controls on each side. If the center is 880 pt wide or narrower, creating or selecting an entry brings the editor into view in place of the list. Cancel returns to the list. Both panes remain mounted so filters and drafts survive resizing. Wider centers show both panes side by side. The editor keeps its action row visible while scrolling.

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
SwiftUI places the two Showbox controls at opposite ends of the title strip, independently of the centered magnet. V3 offers vault cards with the creation date, short ID, selection mark and stable Family color (UTF-8 vault:<id>, FNV-1a 32, modulo eight). Changing selection remounts Unlock and clears the password. A signed-in account can add a vault here through V2 and the existing recovery kit. Local-only mode retains one vault. V4 repeats the selected badge. Lock before switching. V7 General contains a collapsed transfer form. A local adoption moves all local vaults before password validation. Only the displayed source may be copied. An account with multiple vaults chooses the source explicitly. Closing the form clears the password. No transfer prompt in the global header.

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
Home and End change the outer tabs. On the first visit to an empty vault the paired Story may open automatically. Existing and newly imported entries take precedence in the left pane.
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

### KirOS CLI and signed KiraBridge jobs in the native Mac client

Check an OpenRouter entry in the unlocked vault, then expand **KirOS · CLI / KiraBridge**.
Select the source, enter the request ID and review the exact model and text.
Signed jobs also show their principal, agent and task ID. A signed job expires
with the issuer decision. A declined or expired signed offer cannot be replayed.
KirOS CLI also accepts DeepSeek V4.1 Flash with a displayed maximum of
USD 0.0005 per request. A paid KirOS offer cannot be used as a signed job.
The current KiraBridge issuer permits free models only. The CLI project has
its own TollGate ledger and does not inherit the daily grant.

### KirOS single request and spending

Under Security, check the selected OpenRouter entry, expand its TollGate
account reference and load the KirOS request ID. Review the model, prompt
and maximum cost before confirming. The free request must settle at USD 0
even in a funded project. DeepSeek V4.1 Flash requires available credit and
project capacity for USD 0.0005. There is no automatic top-up, retry or
model substitution. This approval has no effect on daily catalog reviews.

### KirOS daily catalog review (desktop source)
Security → check an OpenRouter entry → expand the TollGate reference. On macOS an explicit
button enables one catalog review per Berlin calendar day for the current unlocked snapshot.
The status above the workspace pauses future orders from any vault tab. It distinguishes
waiting, confirmed settlement with reply, and unconfirmed or unavailable execution.
Lock, vault changes and app restart cancel the selection. Already dispatched work can incur costs.

### Verifying the macOS SwiftUI workspace

With the frontend built and the backend virtual environment prepared, run these from the repository root on macOS.

```sh
out=$(mktemp -d)
swiftc -parse-as-library src-tauri/swift/*.swift src-tauri/swift-tests/WorkspaceTests.swift -o "$out/check"
"$out/check"
(cd frontend && ../node_modules/.bin/playwright test -c playwright.swift.config.ts)
```

The Swift test sends mouse events to its own transparent window and checks the requested actions in a nonpersistent WKWebView. It never switches products. The browser test uses a stub presentation port, an isolated local database, and a disposable vault. It verifies both players, navigation and locking. Neither test launches the installed vault.

### Native Anmeldung und Wiederherstellung (macOS)
Nur bei lokalem Speicher öffnet „Lokales Konto auf diesem Mac öffnen“ die
Speichersitzung. Der Tresor bleibt bis zur eigenen Entsperrung geschlossen.
Bei beschädigtem Stand prüft der Nutzer mit dem Tresorpasswort eine frühere
Revision. Die Vorschau zeigt nur Stand, Ziel und Anzahl. Erst die gesonderte
Bestätigung schreibt eine neue Revision. Abbrechen verändert den Tresor nicht.
Die Autofill-Demo startet erst nach erfolgreicher Vorbereitung des Eintrags.
Bei HTTP-Entwicklung bleiben Web-Navigation und Sperre sichtbar.

V7 · Sicherung / Backup — „Aus anderer Sicherung kopieren“ / “Copy from another backup”.
Choose the source master password or recovery key, then a file. Confirm copies of active entries
in the open destination. The existing same-vault restore remains a separate action.

Browserimport / Browser import
Die Vorschau nennt die Anzahl übersprungener Chromium-Zeilen. Die Anzahl enthält
auch leere oder ungeeignete Zeilen und entspricht keiner Zahl verlorener Passwörter.
The preview reports skipped Chromium rows, including empty and unsupported records.
Firefox totals remain unknown. Combined results show a lower bound.

V7 · Tresore verwalten / Manage vaults
Gesperrte Tresorauswahl → Papierkorb laden → vollständige Tresor-ID und Ablaufzeit prüfen.
Einzelaktion oder Leeren aller angezeigten Tresore nach Bestätigung. Der Papierkorb für
Einträge bleibt im geöffneten Tresor. Fehlende Freigabe und unbekanntes Ergebnis bleiben sichtbar.

V4 / V7 · Einträge / Entries
Beim Verschieben benennt die Bestätigung die 14 Tage und frühere Revisionen.
Serverkonten bestätigen den Auftrag mit dem Kontopasswort. Bei Bedarf fragt die
App getrennt nach dem früheren Masterpasswort oder Wiederherstellungsschlüssel
je Schlüsselgeneration. Abbrechen verwirft die Eingabe. Über die Rückholung
entscheidet der Dienst anhand seiner Frist. Externe Kopien bleiben ungeprüft.

Lokale Bereinigung unbestätigt / Local cleanup unconfirmed — offene Belege je Konto und Ziel werden beim erneuten Laden der Tresorliste geprüft.

macOS · Start / Startup — Bei unklarem WebKit-Profil, widersprüchlichen Versionsdaten oder
unsicherem Speicher bleibt der Tresor geschlossen. The startup alert gives separate guidance
for migration, verification and storage failures. Preserve both profiles for review.
