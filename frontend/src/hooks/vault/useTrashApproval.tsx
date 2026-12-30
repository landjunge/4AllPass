import { useEffect, useRef, useState } from "react";
import { useCopy } from "../../state/copy-mode.tsx";
import type { TrashIntent } from "../../lib/trash-plan.ts";

type Answer = {method:"master"|"recovery"; secret:string};
type Request = {generation:number|null; accept:(answer:Answer)=>void; abort:()=>void};

export function useTrashApproval(scope: object|null, local: boolean) {
  const { t } = useCopy();
  const active = useRef<Request|null>(null);
  const [request, display] = useState<Request|null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => () => { active.current?.abort(); }, [scope]);
  useEffect(() => { if (request) dialog.current?.showModal(); }, [request]);
  const ask = (generation:number|null) => new Promise<Answer>((resolve,reject) => {
    if (!scope || active.current) { reject(new Error("conflicting action")); return; }
    function clear() {
      dialog.current?.querySelector("form")?.reset();
      dialog.current?.close();
      active.current = null;
      display(null);
    }
    const next = {generation, accept:(a:Answer) => { clear(); resolve(a); },
      abort:() => { clear(); reject(new Error("confirmation cancelled")); }};
    active.current = next;
    display(next);
  });
  const approval: TrashIntent = {
    confirmAccount:async () => local ? "" : (await ask(null)).secret,
    history:ask,
  };
  const confirmation = request && <dialog ref={dialog} onCancel={e => { e.preventDefault(); request.abort(); }}>
    <form autoComplete="off" onSubmit={e => {
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      const secret = String(form.get("credential") ?? "");
      if (secret) request.accept({secret,method:form.get("kit")?"recovery":"master"});
    }}>
      <h3>{request.generation === null ? t({de:"Papierkorb bestätigen",en:"Confirm trash update"})
        : t({de:"Frühere Version prüfen",en:"Verify earlier version"}) + " · " + request.generation}</h3>
      <p>{request.generation === null
        ? t({de:"Nach 14 Tagen wird der Eintrag auch aus früheren Datenbankständen entfernt. Externe Kopien bleiben ungeprüft.",
            en:"After 14 days the entry is also removed from previous database revisions. External copies remain unverified."})
        : t({de:"Nur lokal zum Prüfen der betroffenen Historie. Ohne Nachweis wird nichts geändert.",
            en:"Only used locally to verify affected history. Nothing changes without verification."})}</p>
      {request.generation !== null && <label><input type="checkbox" name="kit" />
        {t({de:"Früheren Wiederherstellungsschlüssel verwenden",en:"Use former recovery key"})}</label>}
      <label>{request.generation === null ? t({de:"Kontopasswort",en:"Account password"}) :
        t({de:"Damals gültiges Masterpasswort oder gewählter Schlüssel",en:"Previous master password or selected key"})}
        <input required type="password" autoComplete="off" name="credential" /></label>
      <button type="button" onClick={request.abort}>{t({de:"Abbrechen",en:"Cancel"})}</button>
      <button type="submit">{t({de:"Bestätigen",en:"Confirm"})}</button>
    </form>
  </dialog>;
  return {approval, confirmation};
}
