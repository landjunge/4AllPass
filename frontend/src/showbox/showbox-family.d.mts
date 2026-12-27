export interface FamilyShowboxOptions {
  app: string;
  side: "links" | "rechts";
  relay?: string;
  onChapter?: () => void;
  locale?: string;
  baseUrl?: string;
  assetBase?: string;
  helpUrl?: string;
  weather?: boolean;
  pointing?: boolean;
  mountProgram?: (container: HTMLElement, programOpen: () => boolean) => { destroy(): void; refresh?(): void };
}
export function mountFamilyShowbox(host: HTMLElement, options: FamilyShowboxOptions): { select(tab: string): void; destroy(): void };
