import {createContext, useContext, useEffect, useRef, useState, type ReactNode} from "react";
import {useApp} from "../../state/app-state.tsx";
import {useCopy} from "../../state/copy-mode.tsx";
import {brokerReview} from "../../modules/desktop-adapter/index.ts";
import {openRouterAccountRef} from "../../lib/provider-key-check.ts";

type Selection = {entry: string; account: string};
type Review = {selection: Selection | null; set: (s: Selection | null) => void; status: string};
const Context = createContext<Review | null>(null);

export function ReviewHost({children}: {children: ReactNode}) {
  const {vault, currentVault} = useApp();
  const {t} = useCopy();
  const [selection, select] = useState<Selection | null>(null);
  const [status, report] = useState("");
  const live = useRef<Selection | null>(null);
  const allowedVault = useRef<typeof vault>(null);
  function set(s: Selection | null) { allowedVault.current = s ? vault : null; live.current = s; select(s); report(""); }
  useEffect(() => {
    if (!vault || !selection) return;
    if (allowedVault.current !== vault) { set(null); return; }
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const valid = () => !stopped && live.current === selection && currentVault() === vault;
    async function check() {
      if (!valid()) return;
      try {
        const {entry,account} = selection!;
        const ref = await openRouterAccountRef(vault!.vaultId, vault!.revision, entry, "valid", "openrouter");
        if (!valid() || ref !== account) throw new Error("stale");
        const result = await brokerReview(account, () => {
          if (!valid()) return;
          const row = currentVault()?.entries.find(e => e.id === entry && !e.deletedAt);
          return row?.password.startsWith("sk-or-") ? row.password : undefined;
        });
        if (!valid()) return;
        if (result !== "idle" && result !== "done" && result !== "settled") throw new Error("unknown");
        report(result);
        timer = setTimeout(() => void check(), result === "idle" ? 900000 : 3600000);
      } catch {
        if (valid()) { live.current = null; select(null); report("blocked"); }
      }
    }
    timer = setTimeout(() => void check(), 0);
    return () => { stopped = true; clearTimeout(timer); };
  }, [selection, vault, currentVault]);
  return <Context.Provider value={{selection,set,status}}>
    {selection || status === "blocked" ? <div className="card" role="status">
      {status === "blocked" ? t({de:"Hausmeister pausiert. Vor dem Fortsetzen TollGate und den Auftragsbeleg prüfen.",en:"Housekeeper paused. Check TollGate and the order receipt before resuming."}) :
       status === "settled" || status === "done" ? t({de:"Hausmeister · Tagesauftrag abgerechnet und beantwortet.",en:"Housekeeper · Daily review settled and answered."}) :
       t({de:"Hausmeister · Wartet auf Tagesauftrag oder Antwort.",en:"Housekeeper · Waiting for a daily order or reply."})}
      <button type="button" onClick={()=>set(null)}>{selection ? t({de:"Weitere Aufträge pausieren",en:"Pause future orders"}) : t({de:"Schließen",en:"Close"})}</button>
    </div> : null}
    {children}
  </Context.Provider>;
}

export function ReviewControl({entry,account}: Selection) {
  const context = useContext(Context);
  const {t}=useCopy();
  if (!context || !("__TAURI_INTERNALS__" in window) || !navigator.platform.startsWith("Mac")) return null;
  return <section>
    <p>{t({de:"KirOS darf bis zur Sperre oder Änderung des Tresors einmal täglich den TollGate-Preisvergleich prüfen. DeepSeek V4.1 Flash über OpenRouter, höchstens 0,0005 USD pro Auftrag im bestehenden Budget. Nur das Ergebnis des Preisvergleichs wird als Frage gesendet.",
      en:"Until the vault locks or changes, KirOS may review the TollGate price comparison once daily. DeepSeek V4.1 Flash via OpenRouter, at most USD 0.0005 per review within the existing budget. Only the comparison outcome is sent as a question."})}</p>
    <button type="button" disabled={!!context.selection} onClick={()=>context.set({entry,account})}>
    {t({de:"Tagesprüfung mit diesem Zugang erlauben",en:"Allow daily review with this account"})}</button>
  </section>;
}
