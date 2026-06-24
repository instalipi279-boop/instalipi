import { useFonts } from "expo-font";

// @fontsource serves WOFF2 for these Telugu / Latin Google Fonts via jsDelivr.
// Unversioned URLs resolve to the latest tagged release for each package.
// expo-font on web injects @font-face from these URLs; on native it falls back
// to the system font if the URL fails (acceptable).
const FS = (pkg: string, slug: string, weight = 400) =>
  `https://cdn.jsdelivr.net/npm/@fontsource/${pkg}/files/${pkg}-${slug}-${weight}-normal.woff2`;

export const TELUGU_FONT_URLS = {
  NotoSansTelugu: FS("noto-sans-telugu", "telugu", 400),
  NotoSansTeluguBold: FS("noto-sans-telugu", "telugu", 700),
  Mandali: FS("mandali", "telugu", 400),
  Mallanna: FS("mallanna", "telugu", 400),
  Suranna: FS("suranna", "telugu", 400),
  TenaliRamakrishna: FS("tenali-ramakrishna", "telugu", 400),
  Timmana: FS("timmana", "telugu", 400),
  Ramabhadra: FS("ramabhadra", "telugu", 400),
  Poppins: FS("poppins", "latin", 400),
  PoppinsBold: FS("poppins", "latin", 700),
};

export function useTeluguFonts() {
  return useFonts(TELUGU_FONT_URLS);
}
