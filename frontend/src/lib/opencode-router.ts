import { emptyDraft, newEntryId, type VaultEntry } from "./entries.ts";

export function appendOpenCodeRouter(entries: VaultEntry[], key: string): VaultEntry[] | null {
  if (!/^sk-or-[A-Za-z0-9_-]{14,506}$/.test(key)) throw new Error("unavailable");
  if (entries.some((entry) => entry.password === key)) return null;
  const title = "OpenRouter · OpenCode";
  let label = title;
  for (let i = 2; entries.some((entry) => entry.title === label); i++) label = title + " " + i;
  return [...entries, { ...emptyDraft("api"), id: newEntryId(), deletedAt: null, updatedAt: new Date().toISOString(),
    title: label, provider: "OpenRouter", providerId: "openrouter", host: "openrouter.ai",
    account: "OpenCode", capabilities: "chat.completions", password: key }];
}
