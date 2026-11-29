# 4AllPass — agent instructions

For reviews, implementation, and “how do we improve this”, open
[`.grok/skills/4allpass/SKILL.md`](.grok/skills/4allpass/SKILL.md) first.
For „weiter / nächster Schritt / improve“ also open
[`.grok/skills/4allpass-next/SKILL.md`](.grok/skills/4allpass-next/SKILL.md).
For Tresor-UI / normale User: [`.grok/skills/4allpass-ui/SKILL.md`](.grok/skills/4allpass-ui/SKILL.md).

How a change comes about (slicing, ADR, verifying, merging):
[`docs/dev-workflow.md`](docs/dev-workflow.md), zum Abhaken
[`docs/checklists.md`](docs/checklists.md).

`docs/` is authoritative. `docs/security-boundary.md` describes what the
running backend and PWA actually enforce.

## 4AllPass Tresor-UI

Vor jeder Änderung am Tresor: lies
[`.grok/skills/4allpass-ui/SKILL.md`](.grok/skills/4allpass-ui/SKILL.md),
[`docs/ui-map.md`](docs/ui-map.md)
und die bestehenden Komponenten unter `frontend/src/components/vault/`.

- Wiederverwenden statt neu erfinden.
- Bei Änderungen an Layout, Navigation, Bedienelementen oder Fokus das [UI-Schema](docs/UI-SCHEMA.md) im selben PR aktualisieren.
- Palette: `frontend/src/tokens.css` adaptiert die gemeinsame `networkpunkt.css`-Bedienbasis; AP4 aus `brand/README.md` bleibt Produktlogo. Alte Blau-/Elster-Angaben sind historisch.
- Keine neuen Dependencies, keine Crypto-Änderungen.
- Typecheck + Tests im frontend-Workspace vor dem Commit.
- Keine Secrets im Diff.
- Committen und PR öffnen (`docs/git-workflow.md`). Nicht direkt auf `main`, außer der Maintainer sagt es.
- Menschlichen Tresor öffnen: `npm run desktop` / `bash scripts/open-desktop.sh --desktop`. Nie den Browser auf `:8788`. Die App verwaltet den Tresor, sie ist nicht der Tresor.
- Tresor des Maintainers: `bash scripts/open-desktop.sh --desktop`. Nie Browser auf `:8788`.
