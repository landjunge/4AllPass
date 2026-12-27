# 4AllPass · Oberflächenprüfung vom 27. Dezember 2026

ThreadDesk `a17dde81a460` und `490af366ff24` · [UI-Karte](../../ui-map.md) · [Testauszug](checks.txt) · [Prüfsummen](SHA256SUMS)

Die drei Eltern von [9cb09bcf](https://github.com/landjunge/4AllPass/commit/9cb09bcf363aaf0dfbd34000dbbf56f9bbd7c260) sichern die Herkunft. Der [Folgecommit](https://github.com/landjunge/4AllPass/commit/95b692ae0e2e6143f5a206da00637d31775cf25a) korrigiert die Lesbarkeit der aktiven Register unter dem Mauszeiger.

| Stand | Übernommene Funktion |
| --- | --- |
| baa89100 | main b643c098, Versionszeile und Magnet 145e22c8, synchronisierte Family-Story 289d6f73 |
| 750d5fc7 | Schlüsselprüfung 99a4c66b, bewusster Import a887a94c, Übergabe im entsperrten Tresor an den Broker |
| 45c11706 | Mac-Fenster, Bedienleiste, Tresorkarten und Quellenauswahl einschließlich fc3ce4b5 |

553 Frontend-Tests, 120 Rust-Tests, acht Backend-Tests, sechs Broker-Tests und neun Browserprüfungen bestanden. Ein expliziter Rust-Livetest blieb ausgenommen.

## Was sich sichtbar geändert hat

| Befund | Korrektur und erneute Prüfung |
| --- | --- |
| [940 px zuvor](before-940.png) · Das Raster streckte die rechten Register auf 80 px. | [940 px danach](web-940.png) · Die Detailspalte beginnt oben. Beide Registergruppen sind gleich hoch. |
| [Anzeige zuvor](before-settings.png) · Die Checkbox beanspruchte die Eingabefeldbreite und brach die Beschriftung um. | [Anzeige danach](settings.png) · 18 px breite Checkbox, lesbarer Text, unabhängiges Programm rechts. |
| [390 px Zwischenstand](before-390.png) · Sprachwahl und Wortmarke überlappten trotz passender Seitenbreite. | [390 px danach](web-390.png) · Die Marke erhält eine feste Spalte. Der Test vergleicht die tatsächlichen Kanten und misst die Mitte der sechs Symbole auch bei [800 px](web-800.png). |
| [Hilfe zuvor](before-help.png) · Auf dem aktiven Register blieb beim Überfahren dunkle Schrift auf dunklem Hintergrund. | [Hilfe danach](help.png) · Die Auswahl behält helle Schrift und petrolfarbenen Hintergrund. Der Test liest beide Farben im Hover-Zustand aus. |

## Prüfumfang und Grenzen

Playwright bedient die gerenderte React-Oberfläche in Chromium. Die Bilder stammen aus isolierten Testläufen. Alle sichtbaren Tresor-Kurzkennungen gehören zu temporären Testdaten. Die Zwischenstände entstanden im selben Integrationszweig vor der jeweiligen Korrektur. Es wurden keine Aufnahmen aus dem persönlichen Tresor verwendet.

| Oberfläche und Eingabe | Beobachtung |
| --- | --- |
| [Mac-Start](start.png) · sechs Symbole per Maus, sechs Namen per Eingabetaste | Die fünf fremden Ziele erreichen jeweils den erwarteten Katalogeintrag im simulierten Tauri-Aufruf. 4AllPass fokussiert den eigenen Arbeitsbereich. Die frühere Messung ließ KirOS aus und meldete dadurch 24 px Versatz. |
| Titelleiste und Seitenleisten | Magnet beim Start aktiv, Mitte bei gerader und ungerader Breite geprüft, Klick ändert den Zustand. Versionszeile unter der Marke. Zwei Seiten bei 1256 px, [eine bei 1000 px](one-panel.png), [keine bei 820 px](compact.png). |
| Family-Showbox | Pfeiltasten wechseln Fokus und Auswahl durch sechs Register. Beide Programme laden getrennte Testkampagnen ohne Authorization-Header. Im Browser holt Bearbeiten die Details zurück. Sperren entfernt die eingebetteten Player. Die Mac-Seitenleisten bleiben öffentlich. |
| [Tresor](web-1360.png), Browser, Zugriff, [Sicherheit](security.png), Papierkorb | Navigation per Klick und Eingabetaste mit Zielprüfung, sichtbarer Tastaturfokus, DE/EN und gespeicherte Sprache nach Neuladen. [Schlüsselprüfung und Kosten](key-check.png) mit leerem Testtresor. |
| Einträge und Bereinigung | Beim Erststart verdeckt die Story zunächst die Liste. Nach dem Wechsel zu „Einträge“ funktionieren Anlegen, Favorit, Fokuswechsel und Abbrechen. Die Bereinigungsvorschau übersteht den Sprachwechsel und reagiert auf die bearbeitete Adresse. |
| Zwei Tresore im lokalen Testkonto | Die Übernahme bietet nur die andere Quelle an. Schließen und Kartenwechsel leeren die Passworteingabe. Entsperren zeigt die gewählte Karte. |

Die Mac-Ansicht verwendet das gebündelte HTML, die Tauri-CSP und simulierte Betriebssystemantworten einschließlich Testversion. Die Webtests verwenden den lokalen Python-Dienst mit separaten SQLite-Verzeichnissen. Die mitgelieferten deutschen Story- und Hilfetexte bleiben teilweise auch bei englischer Oberfläche deutsch.

Kein Nachweis für reale App-Wechsel, native Fensterkopplung, sämtliche Menüpunkte oder einen installierten neuen Stand. Die Broker- und Schlüsseltests nutzen Testdaten. Der explizite Live-Test für ein Besitzerangebot blieb deaktiviert. Kein Provider-Aufruf mit persönlichem Schlüssel, keine Buchung, kein Paketbau. Für die spätere Aktivierung gelten die [Bedingungen des Brokers](../../../protected_executor/KIROS.md).

## Wiederholung

Die lokalen Tests benötigen die reguläre Backend-Umgebung, Chromium und die Web-Assets. Das Ausgabeziel muss ein leeres Verzeichnis außerhalb des Produktivprofils sein. Test-Traces können Testpasswörter enthalten und gehören nicht in die Prüfablage.

```sh
npm run build
node scripts/test-family-header-version.mjs
cd frontend
export UI_EVIDENCE="$(mktemp -d)"
../node_modules/.bin/playwright test -c playwright.local.config.ts vault-desk-mac vault-desk-showbox vault-desk-cards appbar-css-lang wordmark-contrast 'vault-desk\.spec'
```
