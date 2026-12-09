import raw from "../../config/style.tokens.json";

export const TOKENS = raw;
export const PALETTE = raw.palette;
export const VIDEO = raw.video;
export const CAPTION = raw.caption;

/** Mix two #RRGGBB colours. t=0 → a, t=1 → b. */
export const mixHex = (a: string, b: string, t: number): string => {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (p: number, s: number) => (p >> s) & 255;
  const m = (s: number) => Math.round(ch(pa, s) + (ch(pb, s) - ch(pa, s)) * t);
  return `#${((1 << 24) | (m(16) << 16) | (m(8) << 8) | m(0)).toString(16).slice(1)}`;
};

/** Derived, non-locked environment shades built only from the locked palette. */
export const SHADES = {
  night: PALETTE.midnight,
  nightSky: mixHex(PALETTE.midnight, PALETTE.forest, 0.45),
  wallExterior: mixHex(PALETTE.midnight, PALETTE.forest, 0.7),
  wallInterior: mixHex(PALETTE.forest, PALETTE.midnight, 0.35),
  floorDark: mixHex(PALETTE.midnight, PALETTE.earth, 0.45),
  floorWood: mixHex(PALETTE.earth, PALETTE.midnight, 0.45),
  trim: mixHex(PALETTE.earth, PALETTE.midnight, 0.25),
  doorWood: mixHex(PALETTE.earth, PALETTE.midnight, 0.4),
  fabric: mixHex(PALETTE.earth, PALETTE.forest, 0.5),
  warmGlass: PALETTE.light,
  coolGlass: mixHex(mixHex(PALETTE.midnight, PALETTE.forest, 0.6), PALETTE.ivory, 0.12),
};
