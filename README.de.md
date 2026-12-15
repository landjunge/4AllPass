<!-- readme-header-v1: Kopf nach ThreadDesk docs/contracts/readme-header-v1.md. Nicht von Hand umgestalten; scripts/readme_header.py apply/check verwenden. -->

<!-- README-LANGUAGES -->
<p align="center"><a href="README.md">English</a> &nbsp;|&nbsp; <strong>Deutsch</strong></p>

<p align="center">
  <img src="assets/readme/normalized/4AllPass-large.svg" alt="4AllPass" width="256" height="256">
</p>

<p align="center">
  <a href="https://github.com/landjunge/KiraBridge/blob/main/README.de.md" title="KiraBridge"><img src="assets/readme/normalized/KiraBridge-small.svg" alt="KiraBridge" width="48" height="48"></a>
  &nbsp;
  <a href="https://github.com/landjunge/ThreadDesk/blob/main/README.de.md" title="ThreadDesk"><img src="assets/readme/normalized/ThreadDesk-small.svg" alt="ThreadDesk" width="48" height="48"></a>
  &nbsp;
  <a href="https://github.com/landjunge/TollGate/blob/main/README.de.md" title="TollGate"><img src="assets/readme/normalized/TollGate-small.svg" alt="TollGate" width="48" height="48"></a>
  &nbsp;
  <a href="https://github.com/landjunge/AgentAuthority/blob/master/README.de.md" title="Agent Authority"><img src="assets/readme/normalized/Agent-Authority-small.svg" alt="Agent Authority" width="48" height="48"></a>
  &nbsp;
  <a href="https://github.com/landjunge/BlockDesign/blob/main/README.de.md" title="BlockDesign"><img src="assets/readme/normalized/BlockDesign-small.svg" alt="BlockDesign" width="48" height="48"></a>
  &nbsp;
  <a href="https://github.com/landjunge/KirOS/blob/main/README.de.md" title="KirOS"><img src="assets/readme/normalized/KirOS-small.svg" alt="KirOS" width="48" height="48"></a>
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

### So startest du

**Vor dem Update** Lies den Sicherheitshinweis oben und sichere deinen Tresor verschlüsselt.

1. Wähle oben den Download für deinen Computer. Am Mac findest du unter **Apple-Menü → Über diesen Mac**, ob du Intel oder einen Apple Chip hast.
2. Prüfe den Download wie unter [Installation](#installation) beschrieben. Ziehe 4AllPass am Mac in **Programme**, starte unter Windows das Setup oder öffne unter Linux das AppImage.
3. Öffne deinen Tresor oder lege beim ersten Start einen an. Prüfe vor dem Weiterarbeiten, ob deine bisherigen Einträge da sind.

## Für Nutzer

**4AllPass ist ein lokaler Tresor für Passwörter, Zugänge und Schlüssel.** Installiere die Desktop-App, lege einen Tresor mit eigenem Tresorpasswort an und entscheide, welche Zugangsdaten du aus dem Browser übernimmst.

## Funktionen

- **Anmeldungen verwalten.** Lege Zugangsdaten im verschlüsselten Tresor ab und finde passende Einträge bei Bedarf wieder. Der Browser-Import lässt sich vor der Übernahme prüfen.
- **Autofill bewusst verwenden.** Richtest du die Browser-Erweiterung ein, kannst du gespeicherte Anmeldungen im Browser verwenden. [Autofill einrichten](docs/autofill-extension.md)
- **Daten sichern und wiederherstellen.** Lege ein verschlüsseltes Backup an und halte die Wiederherstellungsdaten getrennt bereit. Bewahre vor Aktualisierungen eine Sicherung auf. [Wiederherstellung](docs/recovery.md)
- **Speicher selbst wählen.** Der Tresor kann lokal bleiben. Verschlüsselte Synchronisierung ist optional und setzt eine eigene Einrichtung voraus. Ein gehosteter Dienst wird derzeit nicht angeboten.

### Optionaler KiraBridge-Bezug

Eine Anwendung kann bei einer [lokalen Zugriffsanfrage](docs/local-access-broker.md#work_id) eine `work_id` angeben. SDK und Core akzeptieren `tw-` gefolgt von genau 32 Hexziffern (0–9, a–f). Die Angabe gilt nur für diese Anfrage. Sie erteilt keine Berechtigung und startet keinen Auftrag. Alte Anfragen ohne das Feld bleiben gültig. Der Maschinenzugriff bleibt gesperrt.

**Anfrage im Entwicklungsstand prüfen.** Ordne die Kennung dem Auftrag zu und prüfe die anfragende Anwendung und den angeforderten Zugriff getrennt. Passwörter, Tokens und Tresorinhalte gehören weder in Auftragskennungen noch in Projektnotizen.

## Downloads

| Stand | Verfügbarkeit |
| --- | --- |
| **Veröffentlichte Vorabversion** | Die Schaltflächen oben zeigen verfügbare Installer je Plattform. [Releases und Prüfsummen](https://github.com/landjunge/4AllPass/releases) |
| **Entwicklungsstand** | Der aktuelle Quellstand richtet die Desktop-Ansicht an KiraBridge aus und erhält die Dubletten-Vorschau bei einem Sprachwechsel. In der Dubletten-Vorschau hat jedes Gruppen-Kontrollkästchen einen eindeutigen Namen für Hilfstechnologien. Ändert sich der Tresor, ist eine neue Prüfung nötig. [UI-Schema](docs/UI-SCHEMA.md) |
| **In Vorbereitung** | Produktiver, geschützter Maschinenzugriff und geschützte Browser-Anmeldung sind weiterhin nicht verfügbar. [Sicherheitsgrenzen](docs/security-boundary.md) |

Die Paketprüfungen für RC3 belegten unter anderem Sidecar-Start und die vorgesehenen Ablehnungen des Maschinenzugriffs. Eine vollständige unabhängige Sicherheitsprüfung steht aus.

## Installation

1. Lies bei einem Wechsel von einer älteren Vorabversion zuerst den Sicherheitshinweis oben. Lege vor der Aktualisierung eine verschlüsselte Sicherung an.
2. Lade das passende Paket über die Schaltflächen oben oder über das Release und vergleiche die SHA-256-Prüfsumme. Nutze auf macOS das passende DMG, auf Windows das x64-Setup und unter Linux das x64-AppImage. Wenn macOS die ad-hoc signierte App beim ersten Öffnen trotz geprüfter Quelle und SHA-256-Prüfsumme blockiert, wähle für diese App unter **Systemeinstellungen → Datenschutz & Sicherheit → Dennoch öffnen**. [Apple-Anleitung](https://support.apple.com/en-us/102445)
3. Öffne 4AllPass und lege einen lokalen Tresor an oder öffne deinen bestehenden Tresor. [Terminal-Installation und Aktualisierung](docs/install-terminal.md)

## Dokumentation

- [RC3-Release und Prüfsummen](https://github.com/landjunge/4AllPass/releases/tag/v0.1.2-rc.3) · [Details zu älteren Vorabversionen](docs/release-notes/0.1.2-rc.2-security-notice.md)
- [Autofill](docs/autofill-extension.md) · [Wiederherstellung](docs/recovery.md) · [Optionale Synchronisierung](docs/browser-sync.md)
- [Technischer Einstieg](docs/README.md) · [Sicherheitsprobleme melden](SECURITY.md) · [Fehler melden](https://github.com/landjunge/4AllPass/issues)
- [Technische Details und Projektverlauf](docs/README-REFERENCE-20261130.md#für-entwickler)

### Fenstersteuerung für macOS in diesem Quellstand

Ein Klick auf das KirOS-Symbol oder den Namen in der Kopfzeile fordert den Wechsel zu KirOS an. Dafür muss KirOS beim lokalen Broker registriert sein. Bei einem fehlenden Ziel, einem Fehler oder einer ausbleibenden Bestätigung zeigt die Kopfzeile nach einem Klick auf Symbol oder Namen einen Hinweis. 4AllPass wiederholt den Wechsel nicht automatisch. In diesem Entwicklungszweig sitzt der Magnet auf macOS mittig neben der App-Version in der Fensterleiste. Er bewegt das Fenster gemeinsam mit den anderen Fenstern der Familie oder einzeln und erscheint, wenn die Desktop-App seinen Status meldet. Sprache und Tresoraktionen stehen in der Arbeitsleiste unter dem Family-Kopf.

Diese Angaben beziehen sich auf den [Quellstand](docs/UI-SCHEMA.md). Für den verlinkten Intel-Download (`0.1.2-rc.3`) sind die Bedienelemente nicht bestätigt.

4AllPass gehört zur Netzwerkpunkt-Werkzeugfamilie. Sprachsteuerung über KiraBridge ändert die Sicherheitsgrenzen des Tresors nicht. [Produktseite](https://4allpass.netzwerkpunkt.de/)

## Lizenz

**Netzwerkpunkt Personal Use License 1.0 — individuelle Source-available-Lizenz.**

Private, nicht geschäftliche Nutzung ist kostenlos erlaubt, einschließlich Installation, eigener privater Anpassungen und privatem Self-Hosting. Interner Firmeneinsatz, berufliche Nutzung, Weiterverkauf und kostenpflichtige Dienste benötigen eine vorherige schriftliche Erlaubnis beziehungsweise gesonderte Lizenz des Rechteinhabers. Es gibt keine allgemeine Weiterverteilungserlaubnis. Bereits erteilte Rechte historischer Fassungen bleiben erhalten.

Maßgeblich ist die [vollständige Lizenz auf Deutsch mit englischer Übersetzung](LICENSE). Dies ist keine Open-Source-Standardlizenz. Eine anwaltliche Prüfung wurde nicht durchgeführt. Vorhandene Downloads und ältere Releases können noch unter ihren damaligen Bedingungen stehen; diese Änderung schreibt ihre Lizenz nicht rückwirkend um.
