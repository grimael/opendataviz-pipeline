/**
 * Official source logos used by the live source ticker and the footer.
 * Files live in `public/logos` and keep their original colours so they stay
 * legible on the light chips used in the footer.
 */
export const SOURCE_LOGOS: Record<string, string> = {
  worldbank: "/logos/worldbank.svg",
  imf: "/logos/imf.svg",
  unicef: "/logos/unicef.svg",
  ilostat: "/logos/ilo.svg",
  faostat: "/logos/fao.svg",
  who: "/logos/who.svg",
  itu: "/logos/itu.svg",
  unesco: "/logos/unesco.svg",
  comtrade: "/logos/un.svg",
  afdb: "/logos/afdb.svg",
};

export function sourceLogo(key: string): string | null {
  return SOURCE_LOGOS[key] ?? null;
}

/** Compact labels for the footer lockup (logo + name stays readable at 18px). */
const SOURCE_SHORT_NAMES: Record<string, string> = {
  worldbank: "Banque mondiale",
  imf: "FMI",
  unicef: "UNICEF",
  ilostat: "OIT",
  faostat: "FAO",
  who: "OMS",
  itu: "UIT",
  unesco: "UNESCO",
  comtrade: "UN Comtrade",
  afdb: "BAD",
};

export function sourceShortName(key: string, fallback: string): string {
  return SOURCE_SHORT_NAMES[key] ?? fallback;
}
