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

<!-- README-MEDIA:START -->
## Einblicke

Echte macOS-Aufnahmen vom 26. Dezember 2026. Ein Klick öffnet das Original in voller Größe. Die Bilder werden bei UI-Updates ersetzt.

_Aufnahmen aus einem Beispieltresor folgen; keine privaten Tresordaten werden gezeigt._

<!-- README-MEDIA:END -->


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

<!-- family-discovery-v1 -->
## Einstieg

**Ein lokaler Passworttresor für heute. Freigaben pro KI-Auftrag sind das Ziel.**

Wenn du 1Password oder Bitwarden kennst, kennst du den Ausgangspunkt: Passwörter und andere Zugangsdaten kommen in einen Tresor und sind bei Bedarf griffbereit. Dieser Entwicklungsstand lässt am lokalen Tresor nur gekoppelte Desktop-Clients zu. Falls du eine ältere Vorabversion genutzt hast, lies den Sicherheitshinweis oben.

Zusammen mit [KiraBridge](https://github.com/landjunge/KiraBridge/blob/main/README.de.md) sollst du künftig einen Zugang für einen bestimmten Auftrag freigeben können, ohne dass die KI den Schlüssel zu sehen bekommt. Dieser geschützte Zugriff ist noch nicht für den produktiven Einsatz verfügbar. Eine unabhängige Sicherheitsprüfung steht noch aus.

[KiraBridge Family: Übersicht](https://github.com/landjunge/KiraBridge-Family#readme)

**Mitmachen:** [Offene Aufgaben und Fehler ansehen](https://github.com/landjunge/4AllPass/issues).

**Erste Aufgaben zum Mitmachen:** [Ersten Testtresor anlegen](https://github.com/landjunge/4AllPass/issues/343) · [Neuinstallation und Updates trennen](https://github.com/landjunge/4AllPass/issues/344).

## Für Nutzer

**4AllPass ist ein lokaler Tresor für Passwörter, Zugänge und Schlüssel.** Installiere die Desktop-App, lege einen Tresor mit eigenem Tresorpasswort an und entscheide, welche Zugangsdaten du aus dem Browser übernimmst.

## Funktionen

Die optionalen Showboxen links und rechts können unterschiedliche Hilfen am
Tresor-Schreibtisch anzeigen. Browser und Mac-App verwenden dieselbe Wiedergabe
und halten die zuletzt geprüften Medien bei einer unterbrochenen Aktualisierung bereit.

- **Anmeldungen verwalten.** Lege Zugangsdaten im verschlüsselten Tresor ab und finde passende Einträge bei Bedarf wieder. Der Browser-Import lässt sich vor der Übernahme prüfen.
- **Autofill bewusst verwenden.** Die gespeicherte Webadresse muss in Protokoll, Host und Port übereinstimmen. Ungekoppelte lokale Erweiterungen bleiben gesperrt. [Autofill einrichten](docs/autofill-extension.md)
- **Daten sichern und wiederherstellen.** Lege ein verschlüsseltes Backup an und halte die Wiederherstellungsdaten getrennt bereit. Bewahre vor Aktualisierungen eine Sicherung auf. [Wiederherstellung](docs/recovery.md)
- **Speicher selbst wählen.** Der Tresor kann lokal bleiben. Verschlüsselte Synchronisierung ist optional und setzt eine eigene Einrichtung voraus. Ein gehosteter Dienst wird derzeit nicht angeboten.

Unter macOS speichert die Desktop-App verschlüsselte Backups und Freigabedateien in `~/Documents/KiraBridge Family/4AllPass/`. Das Recovery-Kit nutzt weiterhin den normalen Downloadweg.

### Entwicklungsstand und bestehende Daten

Dieser Prüfstand ist für ein separates Profil mit synthetischen Testdaten vorgesehen. Die Servermigration benötigt passende Clients. In der Produktionskonfiguration muss die Registrierung ausdrücklich aktiviert werden. Die unten aufgeführten Downloads enthalten diese Änderungen noch nicht.

Neue Papierkorbeinträge und ganze v1-Tresore sind 14 Tage lang wiederherstellbar. Manuelles Leeren startet die Datenbankbereinigung sofort. Für einzelne Einträge muss der Tresor geöffnet sein und alle betroffenen Revisionen müssen lesbar sein. Bei Konten ist außerdem das Kontopasswort erforderlich. Offline-Kopien, Exporte und Sicherungen können erhalten bleiben. [Prüfgrenzen und Wiederherstellung](docs/trash-and-recovery.md)

## Downloads

Der Kandidat 0.1.2-rc.4 basiert auf [#354](https://github.com/landjunge/4AllPass/pull/354). Jedes Paket muss seine Freigabeprüfungen einzeln bestehen. Beide macOS-Pakete benötigen eine Notarisierung, Windows eine bestätigte Herausgebersignatur.

**Private Testpakete:** Installierte Entwicklungsstände können aktueller sein als die öffentlichen Downloads. Private Pakete sind keine öffentlichen Releases.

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

Beim Serverwechsel meldet dich die App zuerst am bisherigen Server ab. Bei einer Sitzung ohne gespeicherte Serverzuordnung musst du dich erneut anmelden.

Nach einem bestätigten Schlüsselwechsel kann die App den ausstehenden Geräteentzug anhand eines lokalen Zwischenstands fortsetzen. Prüfe vorher die Geräte-ID. Beim Löschen der Browserdaten geht der Zwischenstand verloren.

## Dokumentation

- [RC3-Release und Prüfsummen](https://github.com/landjunge/4AllPass/releases/tag/v0.1.2-rc.3) · [Details zu älteren Vorabversionen](docs/release-notes/0.1.2-rc.2-security-notice.md)
- [Autofill](docs/autofill-extension.md) · [Wiederherstellung](docs/recovery.md) · [Optionale Synchronisierung](docs/browser-sync.md)
- [Technischer Einstieg](docs/README.md) · [Sicherheitsprobleme melden](SECURITY.md) · [Fehler melden](https://github.com/landjunge/4AllPass/issues)
- [Technische Details und Projektverlauf](docs/README-REFERENCE-20261130.md#für-entwickler)

### Fenstersteuerung für macOS in diesem Quellstand

Auf dem Mac wechselst du über die SwiftUI-Leiste zwischen Tresor, Browser, Zugriff und Einstellungen. Dort kannst du auch den Tresor sperren. Bei wenig Platz öffnet sich der ausgewählte Eintrag anstelle der Liste. Mit „Abbrechen“ kommst du zurück. Die Showboxen links und rechts lassen sich einzeln einblenden. „Aktualisieren“ prüft den lokalen Dienst, ohne das Formular zu schließen.

In der Kopfzeile wechseln Symbol und Name zur jeweiligen App. Auf dem Mac öffnet Launch Services die installierte App. Wenn der Wechsel fehlschlägt, zeigt 4AllPass einen Hinweis und wiederholt den Versuch nicht automatisch. Mit dem Magneten in der Titelleiste bewegst du die Familienfenster gemeinsam oder einzeln. Die beiden Showboxen lassen sich auch bei gesperrtem Tresor einblenden. Sie zeigen ausschließlich öffentliche Inhalte.

Diese Angaben beziehen sich auf den [Quellstand](docs/UI-SCHEMA.md). Für den verlinkten Intel-Download (`0.1.2-rc.3`) sind die Bedienelemente nicht bestätigt.

4AllPass gehört zur Netzwerkpunkt-Werkzeugfamilie. Sprachsteuerung über KiraBridge ändert die Sicherheitsgrenzen des Tresors nicht. [Produktseite](https://4allpass.netzwerkpunkt.de/)

## Lizenz

**Netzwerkpunkt Personal Use License 1.0 — individuelle Source-available-Lizenz.**

Private, nicht geschäftliche Nutzung ist kostenlos erlaubt, einschließlich Installation, eigener privater Anpassungen und privatem Self-Hosting. Interner Firmeneinsatz, berufliche Nutzung, Weiterverkauf und kostenpflichtige Dienste benötigen eine vorherige schriftliche Erlaubnis beziehungsweise gesonderte Lizenz des Rechteinhabers. Es gibt keine allgemeine Weiterverteilungserlaubnis. Bereits erteilte Rechte historischer Fassungen bleiben erhalten.

Maßgeblich ist die [vollständige Lizenz auf Deutsch mit englischer Übersetzung](LICENSE). Dies ist keine Open-Source-Standardlizenz. Eine anwaltliche Prüfung wurde nicht durchgeführt. Vorhandene Downloads und ältere Releases können noch unter ihren damaligen Bedingungen stehen; diese Änderung schreibt ihre Lizenz nicht rückwirkend um.

### Bestehende 4AllPass-Installationen

Vor dem Update auf dem Mac 4AllPass schließen. Der Terminal-Installer benötigt Python 3 und Schreibzugriff auf /Applications. Er prüft das Paket und sichert die bisherige App privat. Nur /Applications/4AllPass.app starten. Bei zwei Datenbanken in den unterstützten Verzeichnissen stoppt die App zur Klärung. Vor Serverupdates die [Hinweise zu Installation und Rückweg](deploy/LAYOUT.md) beachten.
