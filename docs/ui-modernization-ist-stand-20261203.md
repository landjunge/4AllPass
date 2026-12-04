# 4AllPass UI-Modernisierung — Ist-Stand (Plan Punkt 01)

Stand: Revision `bae4cc28` (main), 2026-12-03. Quelle des Plans: ThreadDesk-Board „KiraBridge Arbeiten“ (`ba619be9cbf4`), Eintrag 551. Dies ist eine Bestandsaufnahme, keine Spec. Verbindlich bleiben [UI-SCHEMA](UI-SCHEMA.md) und [security-boundary](security-boundary.md).

## Struktur

- Shell: `frontend/src/App.tsx` (120 Z.), Produkt-Header aus der Familien-Appbar (`public/networkpunkt/*`), `desktop.css`, `networkpunkt.css`, `tokens.css` (34 Z., Adapter), `styles.css` (1394 Z.).
- Seiten: `pages/` Auth, CreateVault, RestoreVault, Unlock, Vault.
- Tresor: `pages/VaultPage.tsx` (196 Z.) mit `components/vault/*` (23 Dateien) und `hooks/vault/useVaultState.ts` (526 Z.).
- Fachmodule: `modules/` account, agent-access, app-shell, autofill, browser-profiles, desktop-adapter, device-management, devices, entries, feedback, import, recovery-management, settings, sharing, startup, vault-lifecycle.
- E2E: `frontend/e2e/local/` (vault-desk, shared-desktop, appbar-css-lang, import-review, …).

## Plan-Punkte gegen Bestand

| Punkt | Vorhanden (wiederverwenden) | Lücke |
| --- | --- | --- |
| 02 Grundlayout | Header mit Familienzeile; Vault: Liste 360 px + Editor, Suche sticky in der Liste (`desktop.css`) | Keine zwei einklappbaren Seitenleisten; Tauri-Titelleiste über Web-Header; Editor stapelt ≤820 px. Zielmaße 176–220 / ≥670 / 292–370 |
| 03 Linke Navigation | `VaultTabs` (Tresor, Browser, Zugriff, Einstellungen) als horizontale Tabs | Keine Navigation Alle/Favoriten/Tresore/Kategorien/Sicherheitsübersicht/Papierkorb. Papierkorb (`VaultTrashPanel`) und Sicherheitsübersicht (`VaultSecurityReviewPanel`) existieren nur unter Einstellungen. Kategorien und mehrere Tresore: kein Datenmodell im UI (nur Entry-Art) |
| 04 Eintragsliste | `VaultList`, `VaultSearchAndFilters` (Alle/Logins/API-Keys/Server/Kurz), Favoritenstern, Suche über Name/Benutzername/URL/Anbieter/Host | Keine Sortierung; Duplikatkennzeichnung nur als Logik (`utils/vault/password-reuse.ts`, `cleanup.ts`), nicht in der Liste |
| 05 Detailansicht | `VaultEntryForm` (649 Z.): Anzeigen, Anlegen, Bearbeiten, Kopieren, maskierte Felder; Autofill über `modules/autofill`, Browser-Extension | Detail ist eigene Spalte, nicht einklappbare rechte Seite |
| 06 Verwaltung | Import (`lib/import.ts`, `VaultImportReview`), Backup/Export (`VaultBackupPanel`, `lib/backup.ts`), `VaultSettings` | Import-Eingang liegt in der Listenkopfzeile; kein separates Verwaltungsmenü |
| 07 Sicherheitsbedienung | Sperren im Header, maskierte Felder mit explizitem Anzeigen, Kopieren-Schaltflächen | Zeitgesteuerte Zwischenablage ist im UI nicht als eigene Funktion belegt, vor Umsetzung gegen `security-boundary.md` prüfen |
| 08 Designstandard | `tokens.css` adaptiert `networkpunkt.css` (Radius 0, Body 14 px, Fokus 2 px/Offset 3 px, Control 40/44 px) | Produktfarbe Türkis und Mockups noch zu klären; Referenz: KiraBridge `docs/UI-SCHEMA.md` |
| 09 Barrierefreiheit | `nav` mit Label, Buttons nativ, `aria-pressed` bei Filtern/Favorit, `sr-only` Labels (20 `aria-*` in `components/vault`) | Aktive Tab-/Zeilenauswahl per CSS-Klasse statt `aria-current`/`aria-selected`; Fokus nach Auswahl in langer Liste bleibt oberhalb des Editors (UI-SCHEMA) |
| 10 Modulare Umsetzung | Bestehende Modul-/Komponentengrenzen, Unit-Tests neben Quellen, Playwright-Local-Suite | Pro Schritt: `typecheck`, `build`, gezielte Suites aus UI-SCHEMA „Verification“ |
| 11 Gesamtabnahme | Isolierte Local-Fixture, nativer WKWebView-Probe (`desktop-native-normal-probe.md`) | Frischer End-to-End-Nachweis mit Revision/Umgebung |

## Grenzen für die Umsetzung

Keine neuen Dependencies, keine Crypto-Änderungen, keine Secrets im Diff; Änderungen an Layout/Navigation/Fokus aktualisieren `UI-SCHEMA.md` im selben PR; Tresor nur über die Desk-App öffnen (`bash scripts/open-desktop.sh --desktop`), nie Browser auf `:8788`.
