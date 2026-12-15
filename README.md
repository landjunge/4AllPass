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

<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/design/wordmarks/4AllPass-dark.svg"><img src="assets/design/wordmarks/4AllPass-light.svg" alt="4AllPass" width="280"></picture></p>

<!-- AUTO-DOWNLOADS:START -->
<p align="center">
  <a href="https://github.com/landjunge/4AllPass/releases/download/v0.1.2-rc.3/4AllPass_0.1.2-rc.3_aarch64.dmg" title="4AllPass_0.1.2-rc.3_aarch64.dmg herunterladen / download"><img src="assets/readme/download-macos-apple-silicon.svg" alt="Download macOS Apple Silicon 0.1.2-rc.3" width="190" height="52"></a>
  &nbsp;
  <a href="https://github.com/landjunge/4AllPass/releases/download/v0.1.2-rc.3/4AllPass_0.1.2-rc.3_x64.dmg" title="4AllPass_0.1.2-rc.3_x64.dmg herunterladen / download"><img src="assets/readme/download-macos-intel.svg" alt="Download macOS Intel 0.1.2-rc.3" width="190" height="52"></a>
  &nbsp;
  <a href="https://github.com/landjunge/4AllPass/releases/download/v0.1.2-rc.3/4AllPass_0.1.2-rc.3_x64-setup.exe" title="4AllPass_0.1.2-rc.3_x64-setup.exe herunterladen / download"><img src="assets/readme/download-windows.svg" alt="Download Windows 0.1.2-rc.3" width="190" height="52"></a>
  &nbsp;
  <a href="https://github.com/landjunge/4AllPass/releases/download/v0.1.2-rc.3/4AllPass_0.1.2-rc.3_amd64.AppImage" title="4AllPass_0.1.2-rc.3_amd64.AppImage herunterladen / download"><img src="assets/readme/download-linux.svg" alt="Download Linux 0.1.2-rc.3" width="190" height="52"></a>
</p>
<!-- AUTO-DOWNLOADS:END -->

> **Sicherheitshinweis zu 0.1.2-rc.3 und älteren Vorabversionen:** [Das RC3-Release](https://github.com/landjunge/4AllPass/releases/tag/v0.1.2-rc.3)
> schloss den Maschinenzugriff: Jede Anfrage wurde abgelehnt, auch nach „Erlauben“. Betroffen sind 0.1.2-rc.2 und ältere
> Vorabversionen (v0.1.0, v0.1.1, desktop); dort gab der Maschinenzugriff nach
> „Erlauben“ das echte gespeicherte Geheimnis als `access_token` an das verbundene
> Programm weiter. Wer das dort erlaubt hat, sollte aktualisieren und den Zugang
> beim jeweiligen Anbieter ändern oder widerrufen. Ein Update holt bereits
> herausgegebene Kopien nicht zurück.
> [Details](docs/release-notes/0.1.2-rc.2-security-notice.md)
>
> **Security notice for 0.1.2-rc.3 and older previews:** [The RC3 release](https://github.com/landjunge/4AllPass/releases/tag/v0.1.2-rc.3)
> closed the machine-access path: every request was denied,
> including after "Allow". 0.1.2-rc.2 and older previews (v0.1.0, v0.1.1, desktop)
> are affected; there, after "Allow", machine access passed the actual stored
> secret to the connected program as `access_token`. If you allowed that, update
> and change or revoke the credential at its provider. Updating does not recall
> copies already handed out.
> [Details](docs/release-notes/0.1.2-rc.2-security-notice.md)

### How to get started

**Before updating** Read the security notice above and make an encrypted backup of your vault.

1. Choose the download for your computer above. On a Mac, **Apple menu → About This Mac** tells you whether you have Intel or Apple silicon.
2. Check the download as described under [Installation](#installation). On Mac, drag 4AllPass to **Applications**. On Windows, run Setup. On Linux, open the AppImage.
3. Open your vault or create one on first use. Check that your existing entries are there before making changes.

## For users

**4AllPass is a local vault for passwords, credentials and keys.** Install the desktop app, create a vault with its own vault password, and choose which credentials to import from your browser.

## Features

- **Manage logins.** Save credentials in an encrypted vault and find entries when you need them. Review imported items before committing them.
- **Use autofill when you choose.** With the browser extension configured, you can use saved logins in your browser. [Set up autofill](docs/autofill-extension.md)
- **Back up and recover entries.** Create an encrypted backup and keep recovery material separately. Save a backup before upgrading. [Recovery](docs/recovery.md)
- **Choose where data lives.** The vault can stay local. Encrypted sync is optional and needs a separate setup. There is currently no hosted service.

### Optional KiraBridge reference

An application can include `work_id` in a [local access request](docs/local-access-broker.md#work_id). The SDK and core accept `tw-` followed by exactly 32 lowercase hexadecimal digits. This is a caller-reported reference for that request only. It grants no access and starts no work. Existing requests can omit it. Machine access remains blocked.

**Reviewing a request in the development version.** Match the work reference to the task, then check the requesting application and requested access separately. Keep passwords, tokens and vault contents out of task references and project notes.

## Downloads

| Status | Availability |
| --- | --- |
| **Published preview** | The buttons above show available installers by platform. [Releases and checksums](https://github.com/landjunge/4AllPass/releases) |
| **Development source** | The current desktop source follows the KiraBridge layout and preserves the duplicate preview when you switch languages. The duplicate preview gives each group a distinct checkbox name for assistive technology. A change to the vault requires a fresh check. [UI schema](docs/UI-SCHEMA.md) |
| **In preparation** | Production protected machine access and protected browser sign-in remain unavailable. [Security boundaries](docs/security-boundary.md) |

RC3 package checks included sidecar startup and the machine-access denial cases. Independent security audit is still pending.

## Installation

1. If upgrading from an earlier preview, read the security notice above first. Create an encrypted backup before updating.
2. Download the appropriate package from the buttons above or the release and compare the SHA-256 checksum. Use the matching DMG on macOS, x64 Setup on Windows, or x64 AppImage on Linux. If macOS blocks the ad-hoc-signed app on first launch after you have verified its source and SHA-256 checksum, choose **System Settings → Privacy & Security → Open Anyway** for this app. [Apple instructions](https://support.apple.com/en-us/102445)
3. Open 4AllPass and create a local vault or open your existing vault. [Terminal installation and updates](docs/install-terminal.md)

## Documentation

- [RC3 release and checksums](https://github.com/landjunge/4AllPass/releases/tag/v0.1.2-rc.3) · [Older preview security notice](docs/release-notes/0.1.2-rc.2-security-notice.md)
- [Autofill](docs/autofill-extension.md) · [Recovery](docs/recovery.md) · [Optional sync](docs/browser-sync.md)
- [Technical documentation](docs/README.md) · [Security reporting](SECURITY.md) · [Report a bug](https://github.com/landjunge/4AllPass/issues)
- [Technical details and project history](docs/README-REFERENCE-20261130.md#für-entwickler)

### macOS window controls in this source branch

Select the KirOS icon or its name in the header to request a switch to KirOS. The local broker must have KirOS registered. If the target is missing, the switch fails or confirmation is lost, the header shows a notice for both icon and name selections. 4AllPass never retries the switch automatically. In this development branch, the macOS window bar centers Magnet next to the app version. Magnet lets the window move with the other family windows or independently and appears when the desktop host reports its state. Language and vault session controls are in the workspace toolbar below the Family header.

These controls describe the [source tree](docs/UI-SCHEMA.md). The linked Intel download (`0.1.2-rc.3`) has not been verified to include them.

4AllPass is part of the Netzwerkpunkt tool family. Voice workflows through KiraBridge keep the vault’s existing security boundaries. [Product page](https://4allpass.netzwerkpunkt.de/)

## License

**License: Netzwerkpunkt Personal Use License 1.0 — custom source-available terms.**

Private, non-business use is free, including installation, private modifications and private self-hosting. Internal business or professional use, resale and paid services require prior written permission or a separate license from the rightsholder. No general redistribution permission is granted. Historical license grants remain intact.

See the [full German license and English translation](LICENSE); the German text governs. This is not a standard open-source license and has not undergone legal review. Existing downloads and older releases may retain their original terms; this change does not retroactively relicense them.
