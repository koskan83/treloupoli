/** Closed palette from docs/STYLE.md (sRGB). */
export const P = {
  cream: 0xfff4e0, peach: 0xffd9b8, sand: 0xe8c9a0, wood: 0xc98f5b, woodDark: 0x9a6440,
  mint: 0xbfebdd, aqua: 0x7fd6cf, teal: 0x2fa7a0, tealDark: 0x1f6f78,
  sky: 0xbde3fa, blue: 0x5aa9e6, navy: 0x34507a,
  white: 0xfbfbf7, greyLight: 0xdce3ea, grey: 0xa9b5c2, greyDark: 0x5d6b7c,
  pink: 0xffb3c1, coral: 0xff7f6b, red: 0xe5484d, orange: 0xff9f45, yellow: 0xffd25e,
  green: 0x7cc96b, greenDark: 0x3f8f5b, lilac: 0xc9b6f2, purple: 0x8566c9,
} as const;
export type PaletteName = keyof typeof P;
export const css = (n: PaletteName): string => '#' + P[n].toString(16).padStart(6, '0');
