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

> **Sicherheitshinweis zu 0.1.2-rc.3 und älteren Vorabversionen:** 0.1.2-rc.3 ist
> zum Download verfügbar und schließt den Maschinenzugriff: Jede Anfrage wird
> abgelehnt, auch nach „Erlauben“. Betroffen sind 0.1.2-rc.2 und ältere
> Vorabversionen (v0.1.0, v0.1.1, desktop); dort gab der Maschinenzugriff nach
> „Erlauben“ das echte gespeicherte Geheimnis als `access_token` an das verbundene
> Programm weiter. Wer das dort erlaubt hat, sollte aktualisieren und den Zugang
> beim jeweiligen Anbieter ändern oder widerrufen. Ein Update holt bereits
> herausgegebene Kopien nicht zurück.
> [Details](docs/release-notes/0.1.2-rc.2-security-notice.md)
>
> **Security notice for 0.1.2-rc.3 and older previews:** 0.1.2-rc.3 is available
> for download and closes the machine-access path: every request is denied,
> including after "Allow". 0.1.2-rc.2 and older previews (v0.1.0, v0.1.1, desktop)
> are affected; there, after "Allow", machine access passed the actual stored
> secret to the connected program as `access_token`. If you allowed that, update
> and change or revoke the credential at its provider. Updating does not recall
> copies already handed out.
> [Details](docs/release-notes/0.1.2-rc.2-security-notice.md)

<p align="center"><strong>Ein digitaler Tresor, der wirklich dir gehört.</strong></p>

## Auf einen Blick / At a glance

**Deutsch:** 4AllPass ist ein lokaler Passwort-Tresor mit Desktop-Oberfläche, Browser-Import und Autofill. Die Vorabversion 0.1.2-rc.3 ist für macOS Apple Silicon, macOS Intel, Windows x64 und Linux x64 AppImage verfügbar und schließt den Maschinenzugriff: Jede Anfrage wird abgelehnt, auch nach „Erlauben“.

**English:** A local password vault with a desktop interface, browser import and autofill. Preview 0.1.2-rc.3 is available for macOS Apple Silicon, macOS Intel, Windows x64 and Linux x64 AppImage and closes the machine-access path: every request is denied, including after "Allow".

**Sicherheit / Security:** Die vier Download-Schaltflächen oben führen zu 0.1.2-rc.3. 0.1.2-rc.2 und ältere Vorabversionen (v0.1.0, v0.1.1, desktop) bleiben betroffen: Wer dort einem Programm Zugriff erlaubt hat, sollte aktualisieren und die Zugangsdaten beim jeweiligen Anbieter ändern oder widerrufen. / The four download buttons above point to 0.1.2-rc.3. 0.1.2-rc.2 and older previews (v0.1.0, v0.1.1, desktop) remain affected: if you allowed access there, update and change or revoke the credential at its provider. [Release-Übersicht / Releases](https://github.com/landjunge/4AllPass/releases)

## In einer Minute verstehen / In one minute

**Deutsch – konkreter Ablauf:** 4AllPass installieren, einen lokalen Tresor anlegen und mit einem eigenen Tresorpasswort entsperren. Zugangsdaten als Einträge verwalten; Browser-Import und Autofill stehen zur Verfügung. Der Speicher kann lokal bleiben, Synchronisation ist optional. Die aktuelle Vorabversion **v0.1.2-rc.3** hat installierbare Pakete für macOS (Intel/Apple Silicon), Windows x64 und Linux x64. Prüfe vor dem Einsatz den Sicherheitshinweis oben: Der Maschinenzugriff ist in RC3 vollständig gesperrt, nicht etwa bereits durch einen geschützten Agenten-Executor ersetzt.

**English – practical workflow:** Install 4AllPass, create a local vault and unlock it with a separate vault password. Manage saved credentials and use browser import or autofill; synchronization is optional. Preview **v0.1.2-rc.3** has downloadable installers for macOS (Intel/Apple Silicon), Windows x64 and Linux x64. Read the security notice above before use: machine-facing credential access is disabled in RC3, not replaced by a production-ready protected agent executor.

**Produktfamilie / Tool family:** KiraBridge ist die geplante sprachgesteuerte Verbindung zwischen den Werkzeugen. 4AllPass schützt Zugangsdaten; ThreadDesk hält Projekte und Arbeitsstände fest, TollGate überwacht Budgets und Agent Authority dokumentiert Handlungen. Gemeinsame Sprachabläufe sind das Entwicklungsziel und kein Versprechen, dass alle Integrationen bereits ausgeliefert werden.

**Vertrauen und Rückmeldung / Trust and feedback:** [Release und Prüfsummen / Release & checksums](https://github.com/landjunge/4AllPass/releases/tag/v0.1.2-rc.3) · [Sicherheitsmeldung / Security notice](docs/release-notes/0.1.2-rc.2-security-notice.md) · [Sicherheitskontakt / Security](SECURITY.md) · [Fehler melden / Report a bug](https://github.com/landjunge/4AllPass/issues) · [Funktionsgrenzen / Implementation limits](docs/security-boundary.md).

## Werkzeugfamilie: Zugang zur Computersteuerung sicher organisieren

**KiraBridge verbindet die NetzwerkPunkt-Werkzeugfamilie über ChatGPT mit Sprache, Chat und direkter Computersteuerung.** Dazu zählen unter passenden Berechtigungen das Öffnen von Programmen, Fensterwechsel, Notizen, direkte Texteingabe und Tastenkombinationen. **4AllPass hat darin eine andere, klar abgegrenzte Aufgabe:** Es verwaltet Zugänge, Schlüssel und Identitäten für angebundene Werkzeuge. Ein Sprachbefehl soll niemals schon deshalb Zugriff auf geheime Daten gewähren, weil er bequem formuliert wurde.

Zur Familie gehören **KiraBridge** (Verbindung und Computersteuerung), **ThreadDesk** (Projekte und Arbeitsstände), **4AllPass** (Zugänge und Schlüssel), **TollGate** (Nutzungsgrenzen und Budgets) und **Agent Authority** (nur Beobachtung und Nachweise). Jedes Werkzeug behält eigene Zuständigkeiten und Berechtigungen. Die gemeinsame sprachgesteuerte Bedienung ist das übergreifende Entwicklungsziel; einzelne Integrationen werden nur als verfügbar beschrieben, wenn sie tatsächlich nachgewiesen sind.

## Sichere Zugänge für sprachgesteuerte Abläufe

**Das gemeinsame Hauptziel ist, Computer und Werkzeuge über natürliche Sprache für alle Menschen bedienbar zu machen.** KiraBridge übernimmt die Sprach- und Computersteuerung; 4AllPass verwaltet die dafür benötigten Zugänge, Schlüssel und Identitäten nach eigenen Sicherheitsregeln. Sprachbefehle sollen Abläufe vereinfachen, aber niemals Berechtigungen, Authentifizierung oder bewusste Freigaben umgehen.

**Barrierefreiheit wird als wichtiger zusätzlicher Nutzen mitgedacht, nicht als alleinige Zielgruppe oder primärer Produktzweck.** Wer Schwierigkeiten mit Maus oder Tastatur hat, kann besonders von verständlichen, sprachgestützten Abläufen profitieren; auch freihändige und alltägliche Bedienung wird leichter. Sensible Freigaben und Geheimnisse bleiben geschützt. Bestehende Möglichkeiten, Risiken und geplante Verbesserungen sind klar zu trennen.

**Wichtig:** 0.1.2-rc.2 und ältere Vorabversionen (v0.1.0, v0.1.1, desktop) bleiben vom Maschinenzugriff betroffen: Dort kann ein freigegebener Zugriff das gespeicherte Geheimnis an das verbundene Programm weitergeben. 0.1.2-rc.3 schließt diesen Weg; wer dort einem Programm Zugriff erlaubt hat, sollte aktualisieren und den Zugang beim jeweiligen Anbieter ändern oder widerrufen. Die Sprachvision ändert nichts an dieser Grenze.

Lokaler Passwort-Manager. Autofill. Zero-Knowledge. KI-Zugriff ohne geschützten Nutzungsweg gesperrt.

Local-first password manager. Autofill. Zero-knowledge. AI access is blocked without a protected execution path.

4AllPass speichert Passwörter und Zugänge auf deinem Gerät. Ein Anbieter oder Server soll sie nicht lesen können. Das gilt für die **App auf dem Gerät**. Eine vom Storage-Server gelieferte PWA kann der Betreiber tauschen — das ist kein Zero-Knowledge gegen ihn.

### 👤 [Für Nutzer – herunterladen und loslegen](#für-nutzer)

### 🛠️ [Für Entwickler – Code, Tests und Spezifikationen](#für-entwickler)

---

> **Quellstand / Source status, 18.10.2026:** Der alte Maschinenweg gab nach Allow
> das echte Tresorgeheimnis als `access_token` zurück. In diesem Quellstand ist
> dieser Weg auf Core-, UI-, Client- und Relay-Ebene gesperrt. Ein geschützter
> API-Kern wird mit synthetischen Daten geprüft; produktive Geheimnisnutzung und
> geschützte Browser-Sitzungen sind noch nicht angeschlossen. / The legacy machine
> path returned the actual vault secret as `access_token` after Allow. This source
> disables that path across core, UI, client and relay. A protected API core is
> tested with synthetic data; production secret use and protected browser sessions
> are not connected. The now-published v0.1.2-rc.3 packages close the legacy
> machine-secret handoff; v0.1.2-rc.2 and older releases remain affected.
> See [boundary and evidence](docs/PROTECTED-ACCESS-20261018.md).
> Bedienbasis / UI foundation: Die vorhandene np-Gestaltung ist im Quellstand
> mit AP4 und bestehenden schmalen/Touch-Ansichten abgeglichen. / Source adopts
> the existing np foundation while preserving AP4 and narrow/touch behavior.
> [Design evidence](docs/DESIGN-ALIGNMENT-20261018.md); unchanged downloads remain
> separately pinned. Der [Bindungskern](protected_executor/README.md) verweigert
> fehlende Produktionshosts vor Zugriff; positive Proben bleiben explizit
> synthetisch. / The [binding core](protected_executor/README.md) denies missing
> production hosts before lookup; positive probes remain explicitly synthetic.

## Ältere Tresore aktualisieren / Updating older vaults

**Deutsch:** Ältere Tresore ohne Manifest bleiben lesbar. Ein Banner bietet
„Jetzt aktualisieren“ oder „Später“; ohne deine Bestätigung wird nichts migriert.
Vor dem Update legt 4AllPass eine verschlüsselte lokale Sicherung des alten
Stands ab. Der bisherige Serverstand lässt sich nicht nachträglich beweisen; das
Update versiegelt den aktuell geöffneten Inhalt für die Zukunft. Kann eine
ältere Version Metadaten nicht verlustfrei übernehmen, bricht die App vor dem
Senden ab und lässt den Tresor unverändert. Bleibt der Ausgang unklar, sendet die
App ohne positiven Beleg nichts weiter.

**English:** Older vaults without a manifest remain readable. A banner offers
“Update now” or “Later”; nothing is migrated without your confirmation. Before
updating, 4AllPass stores an encrypted local backup of the old state. The
previous server state cannot be proven retroactively; the update seals the
currently opened content for the future. If an older version cannot carry metadata
over losslessly, the app stops before sending and leaves the vault unchanged. If
the outcome becomes unknown, the app sends nothing further without positive proof.

**Desktop-Verbindung / Desktop connection:** Ist der lokale Kern kurzzeitig nicht
erreichbar, nutzt die App im bereits initialisierten oder gesperrten Kontext den
lokal geprüften Stand, sofern die Frische-/PIN-Prüfung besteht. Ein vollständiger
Offline-Neustart ist damit nicht zugesagt. / If the local core is briefly
unreachable, the app uses the locally verified state in an already initialized or
locked context when the freshness/pin check passes. A full offline restart is not
claimed.

**Offline im Browser / Browser offline:** Nach einer Online-Anmeldung kann ein
erneutes Laden desselben Browser-Tabs ohne erreichbaren Speicherserver die zuletzt
geladene Identität und Tresorliste aus gebundenen lokalen Metadaten anzeigen. Der
Tresor bleibt gesperrt, bis ein vorhandener verschlüsselter lokaler Stand mit dem
Tresor-Passwort geöffnet wird; offline sind keine Schreibvorgänge möglich. Das ist
weder eine Server-Anmeldung noch ein Offline-Neustart in einem neuen Browser-Tab. /
After signing in online, reloading the same browser tab while the storage server
is unreachable can restore the last loaded identity and vault list from bound
local metadata. The vault stays locked until an existing encrypted local snapshot
is opened with the vault password; writes are unavailable offline. This is neither
server authentication nor a fresh offline start in a new browser tab.

## Aktueller Funktionsstand / Current capabilities

**Deutsch:** 4AllPass ist ein lokaler Passwort-Tresor mit Desktop-App, Browser-Import und Autofill. Im aktuellen Quellstand ist die frühere Übergabe echter Tresorgeheimnisse an KI-Clients gesperrt. Ein begrenzter geschützter API-Kern und seine TollGate-Anbindung wurden mit synthetischen Daten geprüft. Produktive Geheimnisnutzung und geschützte KI-Browser-Sitzungen sind noch nicht angeschlossen. Signierte Schreibvorgänge (v2) sind derzeit nur als kanonische Kodierung vorbereitet und **nicht aktiv**; die bisherigen Schreib- und Revoke-Grenzen gelten unverändert.

**English:** 4AllPass is a local password vault with a desktop app, browser import and autofill. Current source blocks the former handoff of actual vault secrets to AI clients. A bounded protected API core and its TollGate adapter were tested with synthetic data. Production secret use and protected AI browser sessions are not connected yet. Signed vault writes (v2) are prepared only as a canonical encoding and are **not active**; the existing write and revoke boundaries still apply.

Quellstand und veröffentlichte Downloads bleiben zu unterscheiden: Die jetzt veröffentlichten v0.1.2-rc.3-Installationspakete sperren den alten Maschinenzugriff; v0.1.2-rc.2 und ältere Releases enthalten diese Korrektur nicht. / Source and distributed releases remain distinct: the published v0.1.2-rc.3 packages block the legacy machine-access path; v0.1.2-rc.2 and older releases do not contain this fix. [Nachweise und Grenzen / Evidence and limits](docs/PROTECTED-ACCESS-20261018.md).

## Für Nutzer

### Einfach erklärt

Bei vielen Passwort-Apps liegen deine Daten bei einer Firma in der Cloud.
Bei 4AllPass liegt das Entscheidende bei dir: auf deinem Gerät und verschlüsselt.

**Das Produkt ist die Desktop-App.**

Du installierst sie, legst deinen Tresor an und übernimmst deine Passwörter aus dem Browser. Danach hilft dir 4AllPass beim Anmelden – ohne ständiges Kopieren und Einfügen.

### Was du davon hast

- Passwörter und Zugänge bleiben unter deiner Kontrolle.
- Autofill erledigt den Login für dich.
- Es gibt keinen verpflichtenden Cloud-Dienst.
- Synchronisierung ist optional und soll mit einem Server deiner Wahl funktionieren.
- Das Notfall-Kit ermöglicht Wiederherstellung ohne Server-Reset.
- KI-Tools erhalten später nur einzeln erlaubte Zugänge – niemals den ganzen Tresor.

### In drei Schritten

1. **Installieren** – Desktop-App herunterladen und starten.
2. **Übernehmen** – Passwörter aus Chrome oder Firefox prüfen und importieren.
3. **Anmelden** – Autofill auf einer Webseite ausprobieren.

[Desktop-Version herunterladen](https://github.com/landjunge/4AllPass/releases/tag/v0.1.2-rc.3) · [Produktseite ansehen](https://4allpass.netzwerkpunkt.de/)

Vor dem Download von 0.1.2-rc.3: [Sicherheitshinweis zum Maschinenzugriff](docs/release-notes/0.1.2-rc.2-security-notice.md) lesen.

### Was wir bewusst nicht machen

Wir bauen nicht gleichzeitig Blockchain, eine eigene digitale Identität und zwanzig Zukunftsfunktionen.

Zuerst muss 4AllPass im Alltag einfach und zuverlässig funktionieren: installieren, importieren, anmelden und wiederherstellen. Erst danach kommt mehr.

### Was heute funktioniert – ehrlich

| Bereich | Aktueller Stand |
|---|---|
| Produkt | Desktop-App; Entsperren mit Tresor-Passwort |
| Ablage | Local-first; Synchronisierung optional; kein angebotener Hosted-Dienst |
| Import | Chrome und Firefox; Prüfung ohne sichtbare Passwörter in der Liste |
| Autofill | Chromium, Firefox und Safari-Wrapper; kein automatisches Absenden |
| KI-Zugriff | Im aktuellen Quellstand gesperrt; geschützter Produktionsweg fehlt |
| Recovery | Notfall-Kit; nach dem Öffnen mit dem Kit wird ein **neues Master-Passwort** gesetzt (frische Kit-Bestätigung, altes Passwort unbekannt), danach ein **separater** optionaler Geräte-Schritt; kein Zurücksetzen über den Server |
| Gerätewiderruf | Ein Metadaten-Revoke sperrt Schreibmutationen der betroffenen Session in genau diesem Vault; Lesen/Recovery bleiben. Der Guard läuft unter dem Vault-Lock und liest den Owner danach erneut; das Übernehmen eines lokalen Vaults prüft dieselbe Sperre, und ein paralleler Adopt endet ohne Teilübertragung (409). Ein aktives Gerät kann eine ID bewusst wieder eintragen; neue/legacy IDs bleiben bis zu signierten Writes offen. |
| Frühere Stände | Einstellungen → Sicherheit: ältere Stände ansehen und einen fehlenden Eintrag einzeln wiederherstellen; immer als neuer Stand, nie zurückgedreht |
| Papierkorb | Löschen eines Eintrags legt ihn nur in den Papierkorb (Einstellungen → Papierkorb), weiterhin verschlüsselt; dort einzeln wiederherstellen oder bewusst endgültig löschen (eigener Bestätigungsschritt). Optional: Aufbewahrungsfrist in Tagen, nach der der Papierkorb automatisch aufräumt — ohne gesetzte Frist bleibt alles liegen, bis du selbst entscheidest. |
| Aufräumen | Einstellungen → Sicherheit: zeigt nach ausdrücklichem Klick ähnliche Einträge und lange unveränderte Einträge mit ihrem Alter. Jeder Vorschlag ist einzeln abwählbar (kein Alles-oder-nichts), eine Zusammenfassung nennt die ausgewählte Zahl an Zusammenführungen/Verschiebungen, und ein eigener Übernehmen-Button löst die kontrollierte Übernahme aus: Dubletten werden zur vollständigeren/neueren Version zusammengeführt (die andere Seite wandert in den Papierkorb, nie stillschweigend verworfen), veraltete Einträge wandern ebenfalls in den Papierkorb — nie Hart-Löschen. Hat sich der Tresor seit der Prüfung verändert, wird die Übernahme abgelehnt statt blind angewendet; eine neue Prüfung ist dann nötig. |
| Verwendungsübersicht | Im Eintragsformular ein Freitextfeld „Verwendet von" (ein Werkzeug/Projekt pro Zeile): manuell eingetragen, welche lokalen Werkzeuge oder Projekte diesen Schlüssel verwenden. 4AllPass erkennt das nicht automatisch — es gibt keinen Einblick in fremde Prozesse, daher nur das, was du selbst hinterlegst. Steht eine Liste drin, erscheint beim Löschen (Verschieben in den Papierkorb) ein Hinweis mit den eingetragenen Namen; der Löschvorgang wird dadurch nicht blockiert, der Papierkorb bleibt die Sicherheitsnetz-Mechanik. |
| Sicherheitsprüfung der Tresor-Inhalte | Einstellungen → Sicherheit: eine Übersicht sammelt Doppelverwendung (exakt dasselbe Passwort bei zwei oder mehr unterschiedlichen Diensten, nicht nur „ähnlich" wie beim Health-Score) und bekannte Leaks (derselbe k-anonyme HIBP-Abgleich wie im Health-Score, keine neue Netzwerkabfrage) an einem Ort und bietet pro Fund „Jetzt bearbeiten" (öffnet den betroffenen Eintrag direkt). Zu „unnötigen Rechten“ bei API-Keys macht 4AllPass bewusst keine vorgetäuschte Bewertung — das kann es ohne echte Scope-Introspektion beim Anbieter nicht wissen; es verweist ehrlich auf den bereits bestehenden, rein informativen Scope-Hinweis aus „API-Schlüssel prüfen" (z. B. GitHubs `X-OAuth-Scopes`). |
| API-Schlüssel prüfen | Einstellungen → Sicherheit: GitHub-, OpenAI- und Stripe-Einträge einzeln oder mehrfach nach ausdrücklichem Klick direkt gegen den dokumentierten, kostenfreien Status-Endpunkt des Anbieters prüfen — gültig, ungültig/widerrufen, Berechtigung unzureichend, Quota/Billing erschöpft, Anbieter nicht erreichbar oder nicht prüfbar; der Schlüsselwert erscheint nie im Ergebnis. Weitere Anbieter (DeepSeek, OpenRouter, MiniMax, NVIDIA, Cloudflare) sind heute kein eigener Typ im Datenmodell und daher noch nicht abgedeckt. Bei einer gültigen GitHub-Prüfung zeigt das Ergebnis zusätzlich ein echtes Ablaufdatum, wenn GitHub eines für den geprüften Token meldet, inklusive lokal berechnetem Hinweis „läuft in N Tagen ab“/„abgelaufen“; OpenAI und Stripe melden über ihre API kein echtes Ablaufdatum, daher steht dort ehrlich „unbekannt“ statt einer geschätzten Laufzeit. |
| Neuen Schlüssel erstellen | Beim Anlegen eines neuen API-Eintrags: GitHub, OpenAI oder Stripe wählen, die offizielle Schlüsselerstellungsseite im externen Standardbrowser öffnen (nie im App-Fenster), dann für höchstens 90 Sekunden bewusst eine Zwischenablage-Erfassung starten — kein dauerhaftes Mithören. Nur ein Inhalt, der plausibel wie ein Schlüssel des gewählten Anbieters aussieht, wird übernommen; Providerwechsel oder Tresorsperre während der Erfassung brechen sie sofort mit Hinweis ab. Eine bereits gespeicherte Dublette wird benannt statt stillschweigend überschrieben. Die Zwischenablage wird nach der Übernahme nur bereinigt, wenn sie seither unverändert ist. |
| Schlüsselrotation | Beim Bearbeiten eines bestehenden GitHub-, OpenAI- oder Stripe-API-Eintrags begleitet 4AllPass die manuelle Erneuerung beim Anbieter: dieselbe Seite öffnen, dieselbe bewusste, zeitlich begrenzte Zwischenablage-Erfassung wie bei „Neuen Schlüssel erstellen“ — nur dass der erfasste Wert in den geöffneten Eintrag selbst zurückfließt, nie einen zweiten Eintrag anlegt. Erst der bestehende Speichern-Button übernimmt die Änderung; danach bleibt der vorherige Schlüssel unter „Frühere Stände“ abrufbar, weil jedes Speichern ohnehin einen neuen Tresor-Stand schreibt. Identisch zum bisherigen Wert erfasst oder bei einem anderen Eintrag bereits gespeichert? Beides wird benannt, nie stillschweigend übernommen. Für andere Anbieter bleibt es bei einer Anleitung ohne Automatik. Unterstützte Rotations-APIs beim Anbieter folgen später. |
| Kosten/Limits | Einstellungen → Sicherheit: erklärt, dass Anbieter-Kontingente und Kosten für API-Key-Einträge das separate, eigenständige Werkzeug TollGate verwaltet, nicht 4AllPass; ein Button öffnet TollGates Dashboard (`http://127.0.0.1:8787`) im externen Standardbrowser. Kein Live-Datenabruf aus 4AllPass heraus, kein Tresorschlüssel oder Passwort geht an TollGate, und die Durchsetzung von Limits bleibt bei TollGate. |
| Sicherung | Verschlüsselte Gesamtsicherung als Datei (nur Chiffretext) mit Integritätsprüfung und Wiederherstellung als neuer Stand; nach dem Einlesen zeigt eine Liste Titel/Host der enthaltenen Einträge (nie Passwörter) zur Wahl zwischen ganzer Sicherung oder gezielt einem einzelnen Eintrag — ein bereits vorhandener Eintrag wird dabei abgewiesen, nie überschrieben; auf einem anderen Gerät braucht es Master-Passwort oder Recovery-Kit |
| Produktleiste | Fünf-Produkt-Appbar im Kopf (eigene Wortmarke, mittige Original-Icons, DE/EN); Wechsel ruft den nativen `family_switch`-Host nur mit Katalog-ID auf — im Browser ehrlich deaktiviert, „App geöffnet“ ist nicht „verbunden“. Die Appbar lädt ihr vorhandenes Modul-CSS: 44×44-Bedienziele, Hilfstexte visuell verborgen, aber für Screenreader verfügbar; die Wahl DE/EN setzt auch das Dokument-Sprachmerkmal `<html lang>`. |
| WebAuthn PRF | Im Protokoll beschrieben; in der Desktop-Webview noch nicht bewiesen |
| Apple | Notarisierung wegen jährlicher Kosten pausiert |
| Sicherheitsprüfung | Noch kein unabhängiges Drittaudit |

**Darstellung:** Die Desktop-App hat eine feste dunkle Oberfläche. Deshalb zeigt ihr Kopfbereich immer die für dunklen Grund gezeichnete Wortmarke – unabhängig davon, ob das Betriebssystem hell oder dunkel eingestellt ist. README, Produktseite und Browser-Symbole wählen weiterhin passend zum System; die App selbst wechselt ihr Erscheinungsbild nicht.

Wichtig: 4AllPass ist noch eine Alpha-Version. Für wichtige Zugangsdaten braucht es weiterhin Vorsicht und ein sicheres Backup.

### Lizenz

**Netzwerkpunkt Personal Use License 1.0 — individuelle Source-available-Lizenz.**

Private, nicht geschäftliche Nutzung ist kostenlos erlaubt, einschließlich Installation, eigener privater Anpassungen und privatem Self-Hosting. Interner Firmeneinsatz, berufliche Nutzung, Weiterverkauf und kostenpflichtige Dienste benötigen eine vorherige schriftliche Erlaubnis beziehungsweise gesonderte Lizenz des Rechteinhabers. Es gibt keine allgemeine Weiterverteilungserlaubnis. Bereits erteilte Rechte historischer Fassungen bleiben erhalten.

Maßgeblich ist die [vollständige Lizenz auf Deutsch mit englischer Übersetzung](LICENSE). Dies ist keine Open-Source-Standardlizenz. Eine anwaltliche Prüfung wurde nicht durchgeführt. Vorhandene Downloads und ältere Releases können noch unter ihren damaligen Bedingungen stehen; diese Änderung schreibt ihre Lizenz nicht rückwirkend um.


---

## Installation

### macOS und Linux

~~~sh
curl -fsSL https://raw.githubusercontent.com/landjunge/4AllPass/main/scripts/install.sh | sh
~~~

### Windows

~~~powershell
irm https://raw.githubusercontent.com/landjunge/4AllPass/main/scripts/install.ps1 | iex
~~~

Dafür brauchst du kein Node, Python, Docker oder Postgres. Der Installer verwendet den GitHub-Tag **v0.1.2-rc.3** und prüft SHA-256. Der Tresor-Ordner wird nicht gelöscht. Für diese Version gilt der [Sicherheitshinweis zum Maschinenzugriff](docs/release-notes/0.1.2-rc.2-security-notice.md).

Die macOS-App ist noch nicht notariert. Deshalb kann beim ersten Start **Rechtsklick → Öffnen** nötig sein.

---

## Für Entwickler

4AllPass ist ein local-first Passwort-Manager mit Desktop-App, Browser-Erweiterungen und optionalem verschlüsseltem Speicher.

Der Server sieht keinen Klartext, kein Tresor-Passwort und keinen Vault Key. Was die Software tatsächlich erzwingt, steht in [Security Boundary](docs/security-boundary.md).

Ein Gerätewiderruf blockiert Schreibmutationen der betroffenen Session in genau diesem Vault; Lesen und Recovery bleiben möglich, und das Übernehmen eines lokalen Vaults ist durch dieselbe Prüfung geschützt. Ein revoziertes Gerät kann nach erneutem Login weiterhin einen anderen Vault beschreiben; eine neu behauptete oder Legacy-ID ohne Gerätezeile schreibt weiterhin, bis signierte Writes existieren.

**Signierte Schreibvorgänge (v2, serverseitig, standardmäßig aus):** Der Server kann Schreibvorgänge für neue v2-Vaults mit Ed25519 prüfen, Receipts idempotent speichern und Rotationen atomar anwenden. Aktiviert wird das nur über `FOURALLPASS_SIGNED_WRITES_ENABLED`; bestehende v1-Vaults werden nicht umgestellt. Ein neuer v2-Vault verlangt eine Passwort-Bestätigung und einen einmaligen Creation Grant für die erste Geräteregistrierung. Destruktiver Revoke und Recovery-Lesen bleiben absichtlich ohne Vault-Key-Signatur erreichbar. Details: [backend/README.md](backend/README.md#signed-writes-v2-default-off).

### Wie dieses Projekt entsteht

**System Designer & Product Architect: Daniel Filipek (landjunge)**

Produktvision, gewünschtes Verhalten, Grenzen und Prioritäten kommen von mir. KI unterstützt mich bei Implementierung, Tests und Dokumentation.

Ich bin kein klassischer Softwareentwickler und kein Security-Spezialist. Deshalb müssen Code, Spezifikationen und Tests überprüfbar bleiben.

Ich behaupte nicht, dass die Kryptografie sicher ist. Es gibt noch kein unabhängiges Drittaudit. Reviews, Tests und Versuche, das System zu brechen, sind ausdrücklich willkommen.

### Entwicklungsumgebung

Die folgenden Werkzeuge brauchst du nur für den Source-Build:

~~~sh
git clone https://github.com/landjunge/4AllPass.git
cd 4AllPass
npm install
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
cd ..
npm run build:extension
npm run tauri:dev
~~~

### Prüfen

~~~sh
npm test
npm run typecheck
cd backend && pytest
cd frontend && npm run test:e2e:user-watch
~~~

`test:e2e:user-watch` is opt-in, headed or screenshot-only, dummy vault — not the real Desk vault. See [docs/UI_TEST_SUITE.md](docs/UI_TEST_SUITE.md).

### Technische Dokumentation

- [Dokumentationsübersicht](docs/README.md)
- [UI-Schema / UI implementation contract](docs/UI-SCHEMA.md)
- [Sicherheitsgrenze](docs/security-boundary.md)
- [Bedrohungsmodell](docs/threat-model.md)
- [Vault-Protokoll](docs/vault-protocol.md)
- [Recovery](docs/recovery.md)
- [Produktreife](docs/product-maturity.md)
- [Beitragen](CONTRIBUTING.md)
- [Sicherheitsprobleme melden](SECURITY.md)

Der Vault Key ist zufällig und wird niemals direkt aus dem Tresor-Passwort abgeleitet.

---

## English

4AllPass is a local-first desktop password manager. Autofill. Zero-knowledge. AI access is blocked without a protected execution path.

Import passwords from Chrome or Firefox, keep the vault on your device, and optionally self-host sync. Under Settings → Security, earlier states can be viewed and a missing entry restored individually (always as a new state), a cleanup preview lists similar and long-unchanged entries where every suggestion can be deselected individually before a separate Apply step merges selected duplicates onto the more complete/newer entry and moves selected stale entries to trash — never a hard delete, and the apply is rejected instead of applied blindly if the vault changed since the preview, GitHub/OpenAI/Stripe API key entries can be checked one at a time or in a batch — after an explicit click — straight against the provider's own documented, free status endpoint (valid, invalid/revoked, insufficient permission, quota/billing exhausted, provider unreachable, or not checkable; the key value never appears in the result; a valid GitHub check also shows a real expiry date when GitHub reports one for that token, with a locally computed "expires in N days"/"expired" reminder — OpenAI and Stripe report no real key expiry through their API, so that field honestly reads "unknown" there instead of a guessed lifetime), and an encrypted full backup can be created and restored (ciphertext only; another device needs the master password or recovery kit) — after reading a backup file, a list of its titles/hosts (never passwords) lets you restore the whole backup or pick just one entry, and a pick that already exists in the vault is refused rather than overwritten. Deleting an entry only moves it to the trash under Settings → Trash — still encrypted — where it can be restored individually or deleted for good through its own confirmation step; an optional retention period (in days) can auto-clear it later, and with none set nothing is removed automatically. When creating a new API entry, picking GitHub, OpenAI, or Stripe opens that provider's official key-creation page in the external default browser (never inside the app window), and a deliberate, at-most-90-second clipboard capture — never a standing watcher — takes over only clipboard content that plausibly matches the chosen provider's key shape; a provider switch or a vault lock during capture cancels it with a clear notice, and an already-saved duplicate is named rather than silently overwritten. Editing an existing GitHub, OpenAI, or Stripe API entry offers the matching rotation flow: the same page-open and the same deliberate, bounded clipboard capture, except the captured value flows back into the entry already open rather than creating a second one — the existing Save button is still what commits it, and because every save writes a new vault revision, the pre-rotation key stays reachable under "Earlier states" with no separate history mechanism needed; a capture identical to the current key, or already saved on another entry, is named rather than silently applied. Other providers get guidance text only, no automation; calling a provider's own rotation API is intentionally left for later. The entry form has a free-text "Used by" field (one tool/project per line) where you manually note which local tools or projects use that key — 4AllPass has no visibility into other processes and does not detect this automatically, so only what you enter there is shown; if that list is non-empty, deleting the entry (moving it to trash) shows a notice naming them, without blocking the delete — trash stays the safety net. Under Settings → Security, a security review collects exact password reuse (the literal same password at two or more different services, stricter than the "similar" signal behind the health score) and known leaks (the same k-anonymous HIBP lookup already behind the health score, no new network call) in one place, each finding with its own "Edit now" action that opens that entry directly; for API-key permissions it honestly does not fake a judgement it cannot make without real provider-side scope introspection, and instead points at the already-existing, purely informational scope hint already shown in "Check API keys" (e.g. GitHub's `X-OAuth-Scopes`). Provider quotas and cost for API key entries are managed by the separate, self-contained tool TollGate, not by 4AllPass: a panel under Settings → Security explains this honestly and a button opens TollGate's local dashboard (`http://127.0.0.1:8787`) in the external default browser — no live data is fetched from inside 4AllPass, no vault key or password ever reaches TollGate, and enforcing limits stays TollGate's job. There is no hosted cloud service. This is still alpha — there is no independent third-party audit yet.

Revoking a device blocks mutations from that device's session in that vault; reads and recovery remain, and adopting a local vault is guarded by the same check. Signed writes (v2) can be verified server-side for new vaults: Ed25519 over the canonical preimage, an idempotent receipt and atomic rotation. They stay behind `FOURALLPASS_SIGNED_WRITES_ENABLED` (default off), never upgrade an existing vault, and destructive revoke/recovery reads remain intentionally unsigned. Ownership is re-read under the lock: an old-owner session gets 404 after a transfer, and a concurrent adopt ends without partial transfer (409). A revoked device can still write another vault after logging in again; a newly claimed or legacy device id without a row still writes until signed writes exist. Those boundaries stay explicit.

The five-product appbar loads its existing module CSS (44×44 targets, helper text visually hidden but available to screen readers), and the DE/EN choice also sets the document language (`<html lang>`). Switching a product calls the native `family_switch` host with the catalog id only; in the browser it stays honestly disabled, and “App opened” is not “connected”.

The desktop app keeps a fixed dark surface, so its header always shows the wordmark drawn for that background — independent of the operating system's light or dark setting. README, product page and browser favicons still adapt to the system; the app itself does not switch themes.

Start with the [desktop release](https://github.com/landjunge/4AllPass/releases/tag/v0.1.2-rc.3); read its [machine-access security notice](docs/release-notes/0.1.2-rc.2-security-notice.md) first. Product page: [4allpass.netzwerkpunkt.de](https://4allpass.netzwerkpunkt.de/). Technical details are in the [documentation index](docs/README.md).

**License: Netzwerkpunkt Personal Use License 1.0 — custom source-available terms.**

Private, non-business use is free, including installation, private modifications and private self-hosting. Internal business or professional use, resale and paid services require prior written permission or a separate license from the rightsholder. No general redistribution permission is granted. Historical license grants remain intact.

See the [full German license and English translation](LICENSE); the German text governs. This is not a standard open-source license and has not undergone legal review. Existing downloads and older releases may retain their original terms; this change does not retroactively relicense them.


---

**4AllPass beantwortet eine Frage: Darf ich zugreifen?**
Teil von [Netzwerkpunkt](https://netzwerkpunkt.de/) – eigenständig, local-first und unter deiner Kontrolle.
