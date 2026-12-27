import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useCopy } from "../../state/copy-mode.tsx";
import { mountShowbox, type Campaign, type ShowboxController, type Side } from "../../showbox/showbox.mjs";
import { mountFamilyShowbox } from "../../showbox/showbox-family.mjs";
import "../../showbox/showbox.css";
import "../../showbox/showbox-family.css";
import "./vault-showbox.css";

function relayUrl(): string {
  return "__TAURI_INTERNALS__" in window
    ? "http://127.0.0.1:8788/api/showbox/v1/"
    : new URL("/api/showbox/v1/", window.location.origin).href;
}

function settingEnabled(key: string): boolean {
  try { return localStorage.getItem(key) !== "false"; }
  catch { return true; }
}

/** Each new `reveal` value brings the normal view back in front of the Showbox. */
export function VaultShowbox({ side, reveal = 0, children }: { side: Side; reveal?: number; children: ReactNode }): ReactNode {
  const { lang, t } = useCopy();
  const storageKey = `4allpass.showbox.${side}.enabled`;
  const [enabled, setEnabled] = useState(() => settingEnabled(storageKey));
  const [showing, setShowing] = useState(() => {
    try { return enabled && !reveal && !localStorage.getItem("family.story.v1.4allpass.seen"); }
    catch { return false; }
  });
  const latestReveal = useRef(reveal);
  latestReveal.current = reveal;
  const [revealed, setRevealed] = useState(reveal);
  if (reveal !== revealed) {
    setRevealed(reveal);
    setShowing(false);
  }
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [selection, setSelection] = useState("");
  const [failure, setFailure] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const controller = useRef<ShowboxController | null>(null);
  const preferences = useRef<HTMLDetailsElement>(null);
  const normalTab = useRef<HTMLButtonElement>(null);
  const showboxTab = useRef<HTMLButtonElement>(null);
  const label = side === "links" ? t({ de: "Showbox links", en: "Showbox left" }) : t({ de: "Showbox rechts", en: "Showbox right" });
  const normalLabel = side === "links" ? t({ de: "Einträge", en: "Entries" }) : t({ de: "Details", en: "Details" });
  const prefix = `vault-showbox-${side}`;

  useEffect(() => {
    if (!enabled || !host.current) return;
    let mounted: ShowboxController;
    // News and help ship with the app; the vault's network boundary stays as it is (ADR-017).
    const family = mountFamilyShowbox(host.current, {
      onChapter: () => { if (!latestReveal.current) setShowing(true); },
      app: "4allpass", side, relay: relayUrl(), locale: lang, assetBase: new URL("/showbox/", window.location.origin).href, weather: false,
      mountProgram: (container, programOpen) => {
        mounted = mountShowbox(container, {
          app: "4allpass", seite: side, baseUrl: relayUrl(), locale: lang,
          // Campaigns are read only while the program is on screen or its settings are in use.
          canSync: () => (programOpen() && container.getClientRects().length > 0)
            || Boolean(preferences.current?.matches(":focus-within")),
          onStatus: ({ selection: selected }) => queueMicrotask(() => {
            if (controller.current !== mounted) return;
            setSelection(selected ?? "");
            setCampaigns(mounted.listCampaigns());
          }),
        });
        controller.current = mounted;
        return mounted;
      },
    });
    return () => {
      controller.current = null;
      family.destroy();
    };
  }, [enabled, side, lang]);

  useEffect(() => {
    if (showing) void controller.current?.refresh();
  }, [showing]);

  function changeEnabled(on: boolean) {
    try { localStorage.setItem(storageKey, String(on)); }
    catch { /* The preference remains usable for the current window. */ }
    if (!on) setShowing(false);
    setEnabled(on);
  }

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" ? false : event.key === "End" ? true : !showing;
    setShowing(next);
    (next ? showboxTab : normalTab).current?.focus();
  }

  async function changeCampaign(change: (active: ShowboxController) => Promise<void>) {
    const current = controller.current;
    if (!current) return;
    setFailure(false);
    try { await change(current); }
    catch { if (controller.current === current) setFailure(true); }
  }

  return (
    <>
      {enabled ? (
        <div className="vault-showbox-tabs" role="tablist" aria-label={label} onKeyDown={navigate}>
          <button type="button" className="secondary" id={`${prefix}-normal-tab`} ref={normalTab} role="tab" aria-selected={!showing} aria-controls={`${prefix}-normal`} tabIndex={showing ? -1 : 0} onClick={() => setShowing(false)}>{normalLabel}</button>
          <button type="button" className="secondary" id={`${prefix}-media-tab`} ref={showboxTab} role="tab" aria-selected={showing} aria-controls={`${prefix}-media`} tabIndex={showing ? 0 : -1} onClick={() => setShowing(true)}>{label}</button>
        </div>
      ) : null}
      <div id={`${prefix}-normal`} className="vault-showbox-normal" role={enabled ? "tabpanel" : undefined} aria-labelledby={enabled ? `${prefix}-normal-tab` : undefined} hidden={showing}>{children}</div>
      {enabled ? (
        <div id={`${prefix}-media`} className="vault-showbox-media" role="tabpanel" aria-labelledby={`${prefix}-media-tab`} hidden={!showing}>
          <div ref={host} />
        </div>
      ) : null}
      <details className="vault-showbox-preferences" ref={preferences} onFocus={() => void controller.current?.refresh()}>
        <summary>{t({ de: `Anzeige ${label}`, en: `${label} settings` })}</summary>
        <label className="vault-showbox-toggle">
          <input type="checkbox" checked={enabled} onChange={(event) => changeEnabled(event.currentTarget.checked)} />
          {t({ de: `${label} anzeigen`, en: `Show ${label}` })}
        </label>
        {enabled ? (
          <>
            <label>{t({ de: "Kampagne", en: "Campaign" })}
              <select value={selection} onChange={(event) => {
                const next = event.currentTarget.value || null;
                void changeCampaign(active => active.selectCampaign(next));
              }}>
                <option value="">{t({ de: "Automatisch vom Server", en: "Automatic from server" })}</option>
                {campaigns.map(({ kampagne, version }) => <option key={kampagne} value={kampagne}>{kampagne} · {version}</option>)}
              </select>
            </label>
            <label>{t({ de: "Kampagne als ZIP importieren", en: "Import campaign ZIP" })}
              <input type="file" accept=".zip,application/zip" onChange={(event) => {
                const field = event.currentTarget;
                const file = field.files?.[0];
                field.value = "";
                if (file) void changeCampaign(active => active.importCampaign(file));
              }} />
            </label>
            {failure ? <p role="status">{t({ de: "Kampagne konnte nicht übernommen werden. Prüfe das ZIP-Paket.", en: "The campaign could not be saved. Check the ZIP package." })}</p> : null}
          </>
        ) : null}
      </details>
    </>
  );
}
