import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { createFamilyOpener } from "./family-header.ts";
import { FAMILY_NAMES } from "./family-names.ts";

type Port = { postMessage: (state: string) => void };
export function supportsSwiftPresentation(location: Pick<Location, "protocol" | "hostname">) {
  return location.protocol === "tauri:" && location.hostname === "localhost";
}
function port(): Port | undefined {
  if (!supportsSwiftPresentation(window.location)) return;
  return (window as Window & { webkit?: { messageHandlers?: { ap4Presentation?: Port } } })
    .webkit?.messageHandlers?.ap4Presentation;
}
const sections = ["entries", "browser", "access", "settings"];
const sides = ["links", "rechts"];
const button = (selector: string) => document.querySelector<HTMLButtonElement>(selector);
const modal = () => Boolean(document.querySelector('[aria-modal="true"],dialog[open]'));
const magnet = ".family-window-bar .family-magnet-toggle";
function panel(side: string) {
  const media = button('#family-' + side + ' button[aria-controls="vault-showbox-' + side + '-media"]');
  return {
    visible: Boolean(media),
    enabled: Boolean(media && !media.disabled),
    playing: media?.getAttribute("aria-pressed") === "true",
  };
}

// A closed set of presentation controls. Never serialize text, input values,
// account information, vault identifiers, or a component's application state.
export function useSwiftDesktop(mac: boolean, english: boolean) {
  const [active, setActive] = useState(false);
  useEffect(() => {
    if (!mac) return;
    const mount = () => { if (port()) setActive(true); };
    window.addEventListener("ap4-mounted", mount);
    mount();
    return () => window.removeEventListener("ap4-mounted", mount);
  }, [mac]);
  useEffect(() => {
    const target = port();
    if (!active || !target) return;
    let disposed = false, busy = false, failed = false;
    let local: boolean | null = null;
    let previous = "";
    const publish = () => {
      if (disposed) return;
      const link = button(magnet);
      const state = JSON.stringify({
        english, busy, local, failed, modal: modal(),
        magnet: link ? link.getAttribute("aria-pressed") === "true" : null,
        tab: sections.find(id => button("#fourallpass-section-" + id)?.getAttribute("aria-current") === "page") ?? null,
        left: panel("links"), right: panel("rechts"),
      });
      if (previous !== state) {
        target.postMessage(state);
        previous = state;
      }
    };
    const open = createFamilyOpener(notice => { failed = Boolean(notice); publish(); }, undefined,
      () => document.getElementById("fourallpass-workspace")?.focus());
    async function refresh() {
      if (busy || disposed) return;
      busy = true;
      publish();
      try {
        const reply = await invoke<{ status: number; body: string }>("sidecar_http",
          { method: "GET", path: "/api/v1/health", headers: {}, body: null });
        local = reply.status === 200 && JSON.parse(reply.body).status === "ok";
      } catch { local = false; }
      finally { busy = false; publish(); }
    }
    const action = (event: Event) => {
      const key: unknown = (event as CustomEvent).detail;
      if (typeof key !== "string" || modal()) return;
      if (key === "refresh") return void refresh();
      if (key === "magnet") return button(magnet)?.click();
      if (key === "lock") return button("#fourallpass-vault-lock-action")?.click();
      const product = FAMILY_NAMES.find(item => key === "app-" + item.id);
      if (product) return void open(product.id);
      for (const id of sections) {
        if (key === "tab-" + id) {
          button("#fourallpass-section-" + id)?.click();
          document.getElementById("fourallpass-workspace")?.focus();
          return;
        }
      }
      for (const side of sides) {
        if (key === side) return button('.family-panel-buttons [aria-controls="family-' + side + '"]')?.click();
        for (const mode of ["media", "settings"]) {
          if (key === side + "-" + mode)
            return button('#family-' + side + ' button[aria-controls="vault-showbox-' + key + '"]')?.click();
        }
      }
    };
    const observer = new MutationObserver(publish);
    observer.observe(document.body, { childList: true, subtree: true,
      attributeFilter: ["aria-current", "aria-pressed", "aria-modal", "disabled", "open"] });
    window.addEventListener("ap4-action", action);
    void refresh();
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 60000);
    return () => {
      disposed = true;
      observer.disconnect();
      window.clearInterval(timer);
      window.removeEventListener("ap4-action", action);
    };
  }, [active, english]);
  return active;
}
