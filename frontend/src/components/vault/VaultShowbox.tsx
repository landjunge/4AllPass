import { useEffect, useRef, useState, type ReactNode } from "react";
import { useCopy } from "../../state/copy-mode.tsx";
import { mountShowbox, type Campaign, type ShowboxController, type Side } from "../../showbox/showbox.mjs";
import "../../showbox/showbox.css";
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

export function VaultShowbox({ side }: { side: Side }): ReactNode {
  const { lang, t } = useCopy();
  const storageKey = `4allpass.showbox.${side}.enabled`;
  const [enabled, setEnabled] = useState(() => settingEnabled(storageKey));
  const [settings, setSettings] = useState(!enabled);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [selection, setSelection] = useState("");
  const [failure, setFailure] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const controller = useRef<ShowboxController | null>(null);
  const label = side === "links" ? t({ de: "Showbox links", en: "Showbox left" }) : t({ de: "Showbox rechts", en: "Showbox right" });
  const prefix = `vault-showbox-${side}`;

  useEffect(() => {
    if (!enabled || !host.current) return;
    const mounted: ShowboxController = mountShowbox(host.current, {
      app: "4allpass", seite: side, baseUrl: relayUrl(), locale: document.documentElement.lang,
      onStatus: ({ selection: selected }) => queueMicrotask(() => {
        if (controller.current !== mounted) return;
        setSelection(selected ?? "");
        setCampaigns(mounted.listCampaigns());
      }),
    });
    controller.current = mounted;
    return () => {
      controller.current = null;
      mounted.destroy();
    };
  }, [enabled, side]);

  useEffect(() => { controller.current?.setLocale(lang); }, [lang, enabled]);

  function changeEnabled(on: boolean) {
    try { localStorage.setItem(storageKey, String(on)); }
    catch { /* The preference remains usable for the current window. */ }
    setSettings(!on);
    setEnabled(on);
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
      <div className="vault-showbox-tabs" role="group" aria-label={label}>
        <button type="button" className="secondary" disabled={!enabled} aria-pressed={!settings}
          aria-controls={prefix+"-media"} onClick={() => setSettings(false)}>Showbox</button>
        <button type="button" className="secondary" aria-pressed={settings}
          aria-controls={prefix+"-settings"} onClick={() => setSettings(true)}>
          {t({de:"Anzeige", en:"Display"})}
        </button>
      </div>
      <div id={prefix+"-media"} className="vault-showbox-media" hidden={settings || !enabled}>
        <div ref={host} />
      </div>
      <div className="vault-showbox-preferences" id={prefix+"-settings"} hidden={!settings}>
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
      </div>
    </>
  );
}
