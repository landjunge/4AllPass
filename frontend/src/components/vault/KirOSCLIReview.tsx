import {useEffect, useRef, useState} from "react";
import {useApp} from "../../state/app-state.tsx";
import {useCopy} from "../../state/copy-mode.tsx";
import {brokerCLIReview, brokerCLIFinish, brokerCLICancel, type KirOSCLIOffer} from "../../modules/desktop-adapter/index.ts";
import {openRouterAccountRef} from "../../lib/provider-key-check.ts";

export function KirOSCLIReview({entry, account}: {entry: string; account: string}) {
  const {vault, currentVault} = useApp();
  const {t} = useCopy();
  const [requestId, setRequestId] = useState("");
  const [offer, setOffer] = useState<KirOSCLIOffer | null>(null);
  const [status, report] = useState("");
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1;
    setOffer(null);
    report("");
    return () => {generation.current += 1;};
  }, [vault, entry, account]);

  async function review() {
    if (!vault || !/^[0-9a-f]{32}$/.test(requestId)) return;
    const token = ++generation.current;
    setBusy(true);
    setOffer(null);
    report("");
    try {
      const ref = await openRouterAccountRef(vault.vaultId, vault.revision, entry, "valid", "openrouter");
      if (ref !== account || currentVault() !== vault) throw new Error("stale");
      const next = await brokerCLIReview(account, requestId);
      if (generation.current !== token || currentVault() !== vault ||
          next.request.id !== requestId || (next.request.model === "deepseek/deepseek-v4.1-flash"
            ? next.request.version !== "kiros-cli-flash-v2"
            : next.request.version !== "kiros-cli-owner-v1")) throw new Error("stale");
      setOffer(next);
    } catch { if (generation.current === token) report("blocked"); }
    finally { setBusy(false); }
  }

  async function approve() {
    if (!offer || !vault || busy) return;
    const token = ++generation.current;
    const approved = offer;
    setOffer(null);
    setBusy(true);
    try {
      const ref = await openRouterAccountRef(vault.vaultId, vault.revision, entry, "valid", "openrouter");
      if (generation.current !== token || ref !== account || currentVault() !== vault) throw new Error("stale");
      const row = currentVault()?.entries.find(e => e.id === entry && !e.deletedAt);
      if (!row?.password.startsWith("sk-or-")) throw new Error("locked");
      const result = await brokerCLIFinish(account, approved.offer, row.password);
      if (generation.current !== token || result !== "settled") throw new Error("unknown");
      report("settled");
    } catch { if (generation.current === token) report("blocked"); }
    finally { setBusy(false); }
  }

  if (!vault || !("__TAURI_INTERNALS__" in window) || !navigator.platform.startsWith("Mac")) return null;
  return <section>
    <h3>{t({de:"KirOS CLI – Einzelauftrag",en:"KirOS CLI – single request"})}</h3>
    <p>{t({de:"Nur der angezeigte Textauftrag wird freigegeben.",
      en:"Only the displayed text request is approved."})}</p>
    <label>{t({de:"Auftrags-ID",en:"Request ID"})}
      <input value={requestId} disabled={busy || !!offer} maxLength={32}
        onChange={event => setRequestId(event.target.value)} />
    </label>
    <button type="button" disabled={busy || !!offer || !/^[0-9a-f]{32}$/.test(requestId)} onClick={() => void review()}>
      {t({de:"Auftrag ansehen",en:"Review request"})}
    </button>
    {offer ? <div>
      <p>{offer.request.model}</p>
      <p>{offer.request.version === "kiros-cli-flash-v2"
        ? t({de:"TollGate · höchstens 0,0005 USD",en:"TollGate · at most USD 0.0005"})
        : t({de:"Kostenlos · 0 USD",en:"Free · USD 0"})}</p>
      <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{offer.request.prompt}</pre>
      <button type="button" disabled={busy} onClick={() => void approve()}>
        {t({de:"Genau diesen Auftrag ausführen",en:"Run this exact request"})}
      </button>
      <button type="button" onClick={() => {generation.current += 1; setOffer(null); void brokerCLICancel(account, offer.offer).catch(() => undefined);}}>
        {t({de:"Nicht freigeben",en:"Do not approve"})}
      </button>
    </div> : null}
    {status ? <p role="status">{status === "settled" ?
      t({de:"Abgerechnet und beantwortet. Ergebnis in KirOS abrufbar.",en:"Settled and answered. Read the result in KirOS."}) :
      t({de:"Nicht bestätigt. Status in KirOS und TollGate prüfen.",en:"Unconfirmed. Check KirOS and TollGate status."})}</p> : null}
  </section>;
}
