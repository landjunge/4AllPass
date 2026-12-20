const palette = ["#79cbd5", "#e8a77c", "#b3a5f4", "#e99abe", "#9fc6ff", "#86cea0", "#e3c571", "#94b2ed"];
export function vaultColor(id: string): string {
  let hash = 2166136261;
  for (const byte of new TextEncoder().encode("vault:" + id)) hash = Math.imul(hash ^ byte, 16777619);
  return palette[(hash >>> 0) % palette.length]!;
}
export function vaultLabel(id: string, de: boolean): string {
  return (de ? "Tresor " : "Vault ") + id.slice(0, 8).toUpperCase();
}
