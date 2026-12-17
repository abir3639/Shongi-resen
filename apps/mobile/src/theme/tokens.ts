/**
 * Shongi Mobile Design Tokens — faithful to the established Shongi visual identity:
 * Crisp white surfaces, vivid Shongi orange (#FF5900), soft peach accents (#FFF1E6),
 * dark graphite ink (#191919 / #626262), subtle neutral tracks (#F4F4F4), and
 * semantic SOS red reserved strictly for genuine emergencies.
 */

export interface ShongiPalette {
  bg: string;
  surface: string;
  surfaceMuted: string;
  surfacePeach: string;
  surfacePeachStrong: string;
  border: string;
  borderStrong: string;
  ink: string;
  inkSecondary: string;
  inkMuted: string;
  orange: string;
  orangeHover: string;
  orangeMid: string;
  orangePeach: string;
  orangeOnSolid: string;
  sosRed: string;
  sosRedBg: string;
  sosRedBorder: string;
  confirmedGreen: string;
  confirmedGreenBg: string;
  confirmedGreenBorder: string;
  pendingAmber: string;
  pendingAmberBg: string;
  pendingAmberBorder: string;
  infoBlue: string;
  infoBlueBg: string;
  shadow: string;
}

export const SHONGI_LIGHT_PALETTE: ShongiPalette = {
  bg: "#FFFFFF",
  surface: "#FFFFFF",
  surfaceMuted: "#F4F4F4",
  surfacePeach: "#FFF7F1",
  surfacePeachStrong: "#FFF1E6",
  border: "#EAEAEA",
  borderStrong: "#D4D4D4",
  ink: "#191919",
  inkSecondary: "#525252",
  inkMuted: "#6B6B6B",
  orange: "#FF5900",
  orangeHover: "#E04E00",
  orangeMid: "#FF8A42",
  orangePeach: "#FFBB82",
  orangeOnSolid: "#FFFFFF",
  sosRed: "#D92D20",
  sosRedBg: "#FEF3F2",
  sosRedBorder: "#FECDCA",
  confirmedGreen: "#067647",
  confirmedGreenBg: "#ECFDF3",
  confirmedGreenBorder: "#ABEFC6",
  pendingAmber: "#B54708",
  pendingAmberBg: "#FFFAEB",
  pendingAmberBorder: "#FEDF89",
  infoBlue: "#175CD3",
  infoBlueBg: "#EFF8FF",
  shadow: "rgba(25, 25, 25, 0.08)",
};

export const SHONGI_HIGH_CONTRAST_PALETTE: ShongiPalette = {
  ...SHONGI_LIGHT_PALETTE,
  bg: "#FFFFFF",
  surface: "#FFFFFF",
  surfaceMuted: "#EFEFEF",
  surfacePeach: "#FFF3E8",
  surfacePeachStrong: "#FFE6D0",
  border: "#595959",
  borderStrong: "#191919",
  ink: "#000000",
  inkSecondary: "#1F1F1F",
  inkMuted: "#333333",
  orange: "#C94200",
  orangeHover: "#A83700",
  orangeOnSolid: "#FFFFFF",
  sosRed: "#B42318",
  confirmedGreen: "#055A36",
  pendingAmber: "#93370D",
};

export const SHONGI_SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const SHONGI_RADII = {
  sm: 10,
  md: 16,
  lg: 22,
  xl: 26,
  pill: 999,
} as const;

export const SHONGI_TOUCH = {
  minimum: 48,
  parentPrimary: 58,
  parentHero: 64,
} as const;

export const BENGALI_FONT_FAMILY = "NotoSansBengali-Regular";

/**
 * Returns Bengali-safe line height so Bangla conjuncts, matras, and vowels
 * (কার, ফলা, রেফ) never clip vertically on Android or iOS.
 */
export function safeLineHeight(fontSize: number, isBengali: boolean): number {
  const ratio = isBengali ? 1.52 : 1.38;
  return Math.ceil(fontSize * ratio);
}
