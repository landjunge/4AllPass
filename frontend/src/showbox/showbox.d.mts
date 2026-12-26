export type Side = "links" | "rechts";
export type Campaign = { kampagne: string; version: string };
export type ShowboxStatus = { selection: string | null };

export interface ShowboxController {
  destroy(): void;
  refresh(): Promise<void>;
  setLocale(locale: string): void;
  listCampaigns(): Campaign[];
  selectCampaign(id: string | null): Promise<void>;
  importCampaign(file: File): Promise<void>;
}

export function mountShowbox(host: HTMLElement, options: {
  app: "4allpass";
  seite: Side;
  baseUrl: string;
  locale: string;
  canSync?(): boolean;
  onStatus(status: ShowboxStatus): void;
}): ShowboxController;
