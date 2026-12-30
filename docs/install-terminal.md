# Installation über das Terminal / Terminal installation

## Deutsch

Für die öffentliche Mac-Vorabversion RC4 gelten die Direktdownloads in der
[deutschen README](../README.de.md). Wähle die passende Prozessorarchitektur
und vergleiche die SHA-256-Prüfsumme mit dem veröffentlichten Manifest.
Beide PKGs sind unsigniert. Die Apps sind ad hoc signiert und nicht
notarisiert. Wenn macOS die Installation blockiert, brich ab. Lass die
Schutzfunktionen des Betriebssystems aktiv.

Das [Terminalskript](../scripts/install.sh) wählt standardmäßig
`v0.1.2-rc.3`. Auf dem Mac akzeptiert es ausschließlich ein passendes,
von macOS zur Installation zugelassenes PKG. Ohne solches Paket bricht es
ab. Es gibt keinen Rückgriff auf andere Formate, Versionen oder Architekturen.
Die Parameter `--print-channel`, `--suffix-only` und `--dry-run` installieren nichts.

Für ein Update zuerst 4AllPass schließen. Lege eine verschlüsselte
Datensicherung und getrennt davon eine Kopie der App an. Der Mac-Pfad
benötigt Python 3.8 oder neuer und verwendet das macOS-Installationsprogramm.
Vor dem Öffnen prüft das Skript Paket, Ziel, Architektur und die vorhandene App.
Es legt eine private App-Kopie unter
`~/Library/Application Support/4AllPass-Rollback/` an. Nach dem Beenden
des Installationsprogramms prüft es die Dateien unter
`/Applications/4AllPass.app`. Bei einem Fehler die App geschlossen lassen
und die geprüfte Kopie vor einem Rückwechsel mit der Datenversion abgleichen.
Das Skript stellt keine Profile oder Tresore wieder her.

Unter Linux bleibt das AppImage in `~/.local/bin/4allpass`. Für Windows gilt
weiterhin das [PowerShell-Skript](../scripts/install.ps1). Vor dem Ausführen
heruntergeladene Skripte und gewählte Version prüfen.

## English

Use the [README downloads](../README.md) for the public RC4 preview. Check
the processor and SHA-256 against the matching PKG manifest. Both Mac
installers are unsigned. The apps have ad hoc signatures and no Apple
notarization. Stop if macOS blocks installation.

The shell script defaults to `v0.1.2-rc.3`. On Mac it requires Python 3.8+
and a matching PKG accepted by macOS. A missing package stops the update.
Use `--print-channel`, `--suffix-only` or `--dry-run` for inspection.
Close 4AllPass before updating. Keep an encrypted backup of the data and
a separate app copy. The script checks the previous app and makes a private
rollback copy before opening macOS Installer. It compares the final bundle
in `/Applications` with the payload. On failure keep the app closed and
check compatibility before restoring the saved app. Profiles and vaults
are outside this procedure. The Linux AppImage and Windows PowerShell
paths are unchanged.

## Maintainers

- Use the Intel Mac in an assigned slot. Use the reviewed tooling checkout
  with a clean product checkout. After verifying the approved app hashes,
  run `python3.12 -B "$TOOLS/scripts/local_intel_pkg.py" --help` for the
  required source, tooling, parent, core and fresh output arguments.
  The product checkout needs its matching bundled app, build tools,
  notices and preflight binary. The script does not compile another app.
- For Apple Silicon dispatch `desktop.yml` on main with target `macOS`.
  Only the explicit RC4 Apple option checks out the pinned RC4 product
  separately from the reviewed packaging tools. Never dispatch all targets
  for a Mac build. Use `MAC_PKG_POLICY=preview-rc4` locally only for that pin.
- Signing is the default. Use separate Developer ID Application and Installer
  identities from the same team. The latter uses APPLE_INSTALLER_IDENTITY,
  APPLE_INSTALLER_CERTIFICATE and APPLE_INSTALLER_CERTIFICATE_PASSWORD.
  Require notarization, a stapled ticket and successful system assessments.
- Verify the PKG and BOM, then test an ordinary-user launch with a disposable
  profile separately. A packaged core check alone does not establish a working
  desktop. Record source, packaging commit, SHA-256, installation and signing
  status in the release evidence. Recheck pruning before any upload.
- The RC4 Apple supplement requires the exact reviewed workflow on main,
  the matching run and existing release manifests, and an explicit unsigned
  installer warning. Upload without replacing existing assets. Only add
  exact names and digests to REVIEWED_PKGS after anonymous readback.
