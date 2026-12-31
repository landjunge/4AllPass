<!-- readme-header-v1: Kopf nach ThreadDesk docs/contracts/readme-header-v1.md. Nicht von Hand umgestalten; scripts/readme_header.py apply/check verwenden. -->

<!-- README-LANGUAGES -->
<p align="center"><strong>English</strong> &nbsp;|&nbsp; <a href="README.de.md">Deutsch</a></p>

<p align="center">
  <img src="assets/readme/normalized/4AllPass-large.svg" alt="4AllPass" width="256" height="256">
</p>

<p align="center">
  <a href="https://github.com/landjunge/KiraBridge#readme" title="KiraBridge"><img src="assets/readme/normalized/KiraBridge-small.svg" alt="KiraBridge" width="48" height="48"></a>
  &nbsp;
  <a href="https://github.com/landjunge/ThreadDesk#readme" title="ThreadDesk"><img src="assets/readme/normalized/ThreadDesk-small.svg" alt="ThreadDesk" width="48" height="48"></a>
  &nbsp;
  <a href="https://github.com/landjunge/TollGate#readme" title="TollGate"><img src="assets/readme/normalized/TollGate-small.svg" alt="TollGate" width="48" height="48"></a>
  &nbsp;
  <a href="https://github.com/landjunge/AgentAuthority#readme" title="Agent Authority"><img src="assets/readme/normalized/Agent-Authority-small.svg" alt="Agent Authority" width="48" height="48"></a>
  &nbsp;
  <a href="https://github.com/landjunge/BlockDesign#readme" title="BlockDesign"><img src="assets/readme/normalized/BlockDesign-small.svg" alt="BlockDesign" width="48" height="48"></a>
  &nbsp;
  <a href="https://github.com/landjunge/KirOS#readme" title="KirOS"><img src="assets/readme/normalized/KirOS-small.svg" alt="KirOS" width="48" height="48"></a>
</p>

<!-- README-MEDIA:START -->
## Screenshots

Actual macOS screenshots from 26 December 2026. Image previews open the full-size originals. The screenshots will be replaced as the UI is updated.

_Screenshots from a sample vault will follow; no private vault data is shown._

<!-- README-MEDIA:END -->


<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/design/wordmarks/4AllPass-dark.svg"><img src="assets/design/wordmarks/4AllPass-light.svg" alt="4AllPass" width="280"></picture></p>

<!-- AUTO-DOWNLOADS:START -->
<p align="center">
  <a href="https://github.com/landjunge/4AllPass/releases/download/v0.1.2-rc.4/4AllPass_0.1.2-rc.4_aarch64.pkg" title="macOS Apple Silicon PKG · 0.1.2-rc.4 herunterladen / download"><img src="assets/readme/download-macos-apple-silicon.svg" alt="Download macOS Apple Silicon PKG · 0.1.2-rc.4" width="190" height="52"></a>
  &nbsp;
  <a href="https://github.com/landjunge/4AllPass/releases/download/v0.1.2-rc.4/4AllPass_0.1.2-rc.4_x64.pkg" title="macOS Intel PKG · 0.1.2-rc.4 herunterladen / download"><img src="assets/readme/download-macos-intel.svg" alt="Download macOS Intel PKG · 0.1.2-rc.4" width="190" height="52"></a>
  &nbsp;
  <a href="https://github.com/landjunge/4AllPass/releases/download/v0.1.2-rc.4/4AllPass_0.1.2-rc.4_amd64.AppImage" title="4AllPass_0.1.2-rc.4_amd64.AppImage herunterladen / download"><img src="assets/readme/download-linux.svg" alt="Download Linux 0.1.2-rc.4" width="190" height="52"></a>
</p>
<p align="center">PKG mit dem macOS-Installationsprogramm öffnen. / Open the PKG in macOS Installer.</p>
<!-- AUTO-DOWNLOADS:END -->

**Apple Silicon** · [PKG](https://github.com/landjunge/4AllPass/releases/download/v0.1.2-rc.4/4AllPass_0.1.2-rc.4_aarch64.pkg) · [SHA-256](https://github.com/landjunge/4AllPass/releases/download/v0.1.2-rc.4/4AllPass_0.1.2-rc.4_aarch64.pkg.sha256) · [PKG manifest](https://github.com/landjunge/4AllPass/releases/download/v0.1.2-rc.4/4AllPass_0.1.2-rc.4_aarch64.pkg.manifest.json)

**Intel Mac** · [PKG](https://github.com/landjunge/4AllPass/releases/download/v0.1.2-rc.4/4AllPass_0.1.2-rc.4_x64.pkg) · [SHA-256](https://github.com/landjunge/4AllPass/releases/download/v0.1.2-rc.4/4AllPass_0.1.2-rc.4_x64.pkg.sha256) · [PKG manifest](https://github.com/landjunge/4AllPass/releases/download/v0.1.2-rc.4/4AllPass_0.1.2-rc.4_x64.pkg.manifest.json)

The PKGs are unsigned. The Intel build ran locally and the Apple Silicon build ran on GitHub. The core extracted from each package started as a regular user with synthetic data. Installation and full desktop testing remain outstanding. Use an isolated test system without an existing installation. Download the package and checksum file to the same folder and run the matching command there. Open the package only after an OK result. Stop if macOS blocks installation.

- **Apple Silicon** · `shasum -a 256 -c 4AllPass_0.1.2-rc.4_aarch64.pkg.sha256`
- **Intel** · `shasum -a 256 -c 4AllPass_0.1.2-rc.4_x64.pkg.sha256`

<p align="center"><a href="https://github.com/landjunge/4AllPass/releases/download/v0.1.2-rc.4/4AllPass_0.1.2-rc.4_server_amd64.oci.tar.gz">Debian Server · amd64 · OCI</a> · <a href="https://github.com/landjunge/4AllPass/releases/download/v0.1.2-rc.4/SERVER.md">Server guide</a> · <a href="https://github.com/landjunge/4AllPass/releases/download/v0.1.2-rc.4/SHA256SUMS-2">SHA-256</a> · <a href="https://github.com/landjunge/4AllPass/releases/download/v0.1.2-rc.4/release-manifest-2.json">Manifest</a></p>

**RC4 · Preview for synthetic test data.** Both Mac apps use ad hoc signing without notarization. The Windows package is pending. [Warnings and test limits](https://github.com/landjunge/4AllPass/releases/tag/v0.1.2-rc.4)

> **Security notice for 0.1.2-rc.3 and older previews:** [The RC3 release](https://github.com/landjunge/4AllPass/releases/tag/v0.1.2-rc.3)
> closed the machine-access path: every request was denied,
> including after "Allow". 0.1.2-rc.2 and older previews (v0.1.0, v0.1.1, desktop)
> are affected; there, after "Allow", machine access passed the actual stored
> secret to the connected program as `access_token`. If you allowed that, update
> and change or revoke the credential at its provider. Updating does not recall
> copies already handed out. The installers for these older previews have been
> removed. Their release pages remain for reference.
> [Details](docs/release-notes/0.1.2-rc.2-security-notice.md)

<!-- family-discovery-v1 -->
## Start here

**A local password vault today. Task-specific access for AI is the goal.**

If you know 1Password or Bitwarden, the starting point is familiar: save passwords and other credentials in a vault and use them when you need them. RC4 requires a paired desktop client for the local vault. Read the security notice above if you used an older preview.

Together with [KiraBridge](https://github.com/landjunge/KiraBridge), the goal is to let you authorize the use of a service for one task without showing the key to the AI. RC4 includes a first, narrow version on the Mac: you approve single text requests from KirOS. It needs manual setup and is not ready for production use. General access for other programs remains blocked, and an independent security audit is still pending.

[KiraBridge Family overview](https://github.com/landjunge/KiraBridge#the-kirabridge-family)

**Contribute:** [See open tasks and report issues](https://github.com/landjunge/4AllPass/issues).

**Good first issues:** [Create a first test vault](https://github.com/landjunge/4AllPass/issues/343) · [Separate first installs and upgrades](https://github.com/landjunge/4AllPass/issues/344).

## For users

**4AllPass is a local vault for passwords, credentials and keys.** Install the desktop app, create a vault with its own vault password, and choose which credentials to import from your browser.

## Features

The Mac app has a native SwiftUI interface. The Linux app uses the web interface.
Differences are noted below. Optional Showboxes on the left and right can each
display their own help, stories or campaigns.

- **Manage logins.** Save credentials in an encrypted vault and find entries when you need them. Copy usernames, passwords and one-time codes, and mark favorites.
- **Import existing logins.** Import files from Bitwarden (JSON), 1Password (JSON or 1PIF), KeePass (XML) or CSV. On the Mac you can also read saved logins from Chrome, Brave, Edge and Firefox. Review the entries before adding them. Export files are unencrypted, so delete them afterwards.
- **Check API keys.** Check GitHub, OpenAI, OpenRouter and Stripe keys directly with the provider. Each check starts only when you ask for it.
- **Clean up duplicates.** The web interface suggests duplicates and long-unchanged entries. You choose what to merge or move to trash. The Mac app does not offer this yet.
- **Use autofill when you choose.** Autofill requires the saved web origin and a matching credential type. Local extensions without desktop pairing are blocked. [Set up autofill](docs/autofill-extension.md)
- **Back up and recover entries.** Create an encrypted backup and keep recovery material separately. Save a backup before upgrading. You can restore single entries or a whole earlier version. [Recovery](docs/recovery.md)
- **Choose where data lives.** The vault can stay local. Encrypted sync is optional and needs a separate setup. There is currently no hosted service.
- **Approve single KirOS requests on the Mac.** 4AllPass shows the exact text, model and maximum cost. After you approve, the app contacts OpenRouter itself, so KirOS never receives the key. TollGate records the cost: free models or at most USD 0.0005 per request. You can also allow one price review per day while the key's entry stays open. This requires a manual setup of KirOS and TollGate. [Setup and limits](protected_executor/KIROS-CLI.md)

On macOS, the app asks where to save encrypted backups and share files.

### Preview and existing data

This is a test candidate. Use a disposable profile and a separate database. A server upgrade needs the matching Alembic migration and clients. Production registration is closed unless the operator explicitly enables it.

For new v1 trash items the recovery window is 14 days. Manually emptying trash starts database cleanup immediately. Removing an entry across history requires an open vault and access to every affected revision. Account users also confirm with their account password. Offline copies, exports and backups can survive database cleanup. [What can be verified](docs/trash-and-recovery.md)

## Downloads

The 0.1.2-rc.4 preview is based on [#354](https://github.com/landjunge/4AllPass/pull/354). On Intel and Apple Silicon the app uses an ad hoc signature without Apple Developer ID or notarization. The unsigned Windows installer is pending a local VM build. Gatekeeper or SmartScreen may warn or block installation. Keep these protections enabled. Verify the source and SHA-256 before use. A checksum cannot identify the publisher.

**Private test builds:** An installed development build may be newer than the public downloads. Private packages are not public releases.

| Status | Availability |
| --- | --- |
| **Published preview** | The buttons above show available installers by platform. [Releases and checksums](https://github.com/landjunge/4AllPass/releases) |
| **Development source** | As of 31 December 2026, the app code on `main` matches RC4. Later changes only affect packaging and documentation. [UI schema](docs/UI-SCHEMA.md) |
| **In preparation** | General protected machine access and protected browser sign-in remain unavailable. Signed writes to a storage server are off by default, and the app cannot create the signatures yet. [Security boundaries](docs/security-boundary.md) |

RC4 package checks cover isolated core startup, denied machine handoffs and bundled resources. Full native testing of installation, UI, import, autofill and recovery across all platforms remains outstanding. The [original manifest](https://github.com/landjunge/4AllPass/releases/download/v0.1.2-rc.4/release-manifest-2.json) distinguishes the local Intel build from Apple Silicon and Linux builds on GitHub. Both Mac PKGs use that same RC4 commit. Each has a separate manifest linked above.

## Installation

1. If upgrading from an earlier preview, read the security notice above first. Create an encrypted backup before updating.
2. Choose a package listed in the release and verify its SHA-256 against the manifest. If your system blocks it, stop.
3. Use a disposable test profile and synthetic data. Use the direct downloads for RC4. The [terminal scripts](docs/install-terminal.md) default to RC3 and cannot install the Mac preview.

Changing the storage server requires signing out at the previous server first. Sessions without a recorded server binding require a new sign-in.

After a confirmed rotation, the client can resume the remaining device revocation from a local checkpoint. Check the device ID before continuing. Clearing browser data removes the checkpoint.

## Documentation

- [RC4 preview and checksums](https://github.com/landjunge/4AllPass/releases/tag/v0.1.2-rc.4) · [Older preview security notice](docs/release-notes/0.1.2-rc.2-security-notice.md)
- [Autofill](docs/autofill-extension.md) · [Recovery](docs/recovery.md) · [Optional sync](docs/browser-sync.md)
- [Technical documentation](docs/README.md) · [Security reporting](SECURITY.md) · [Report a bug](https://github.com/landjunge/4AllPass/issues)
- [Technical details and project history](docs/README-REFERENCE-20261130.md#für-entwickler)

### macOS window controls

The toolbar lets you switch between Vault, Browser and Access or lock the vault. The gear in the title bar opens Settings, and the globe switches between German and English. Selecting a login opens its editor in place of the list. Cancel takes you back. The two Showbox buttons control the left and right panels independently. Refresh checks the local service without closing the editor.

Select an icon or name in the header to switch apps. On Mac, Launch Services opens the installed app. If switching fails, 4AllPass shows a notice and never retries automatically. Use the magnet in the title bar to move family windows together or independently. Both Showboxes display only public content and can be opened while the vault is locked.

These controls are part of RC4. [UI schema](docs/UI-SCHEMA.md) Full interactive acceptance of both Mac packages remains outstanding. Some synthetic unlocks took over a minute on the hosted Apple Silicon runner.

4AllPass is part of the Netzwerkpunkt tool family. Voice workflows through KiraBridge keep the vault’s existing security boundaries. [Product page](https://4allpass.netzwerkpunkt.de/)

## License

**License: Netzwerkpunkt Personal Use License 1.0 — custom source-available terms.**

Private, non-business use is free, including installation, private modifications and private self-hosting. Internal business or professional use, resale and paid services require prior written permission or a separate license from the rightsholder. No general redistribution permission is granted. Historical license grants remain intact.

See the [full German license and English translation](LICENSE); the German text governs. This is not a standard open-source license and has not undergone legal review. Existing downloads and older releases may retain their original terms; this change does not retroactively relicense them.

### Existing 4AllPass installations

On macOS, close 4AllPass before updating. Use the direct download for your Mac’s processor. Keep a separate copy of the previous app and an encrypted backup of your data. Start only /Applications/4AllPass.app. The app preserves an existing local database and stops if both supported locations contain databases. See [deployment and recovery](deploy/LAYOUT.md) before updating an existing server.
