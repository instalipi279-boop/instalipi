import { useFonts } from "expo-font";

// Real Google Fonts Telugu families served via jsDelivr (permissive CORS).
// Falls back to system if any URL fails — text still renders.
export const TELUGU_FONT_URLS = {
  NotoSansTelugu:
    "https://cdn.jsdelivr.net/npm/@fontsource/noto-sans-telugu/files/noto-sans-telugu-telugu-400-normal.ttf",
  NotoSansTeluguBold:
    "https://cdn.jsdelivr.net/npm/@fontsource/noto-sans-telugu/files/noto-sans-telugu-telugu-700-normal.ttf",
  Mandali:
    "https://cdn.jsdelivr.net/npm/@fontsource/mandali/files/mandali-telugu-400-normal.ttf",
  Mallanna:
    "https://cdn.jsdelivr.net/npm/@fontsource/mallanna/files/mallanna-telugu-400-normal.ttf",
  Suranna:
    "https://cdn.jsdelivr.net/npm/@fontsource/suranna/files/suranna-telugu-400-normal.ttf",
  TenaliRamakrishna:
    "https://cdn.jsdelivr.net/npm/@fontsource/tenali-ramakrishna/files/tenali-ramakrishna-telugu-400-normal.ttf",
  Timmana:
    "https://cdn.jsdelivr.net/npm/@fontsource/timmana/files/timmana-telugu-400-normal.ttf",
  Ramabhadra:
    "https://cdn.jsdelivr.net/npm/@fontsource/ramabhadra/files/ramabhadra-telugu-400-normal.ttf",
  Poppins:
    "https://cdn.jsdelivr.net/npm/@fontsource/poppins/files/poppins-latin-400-normal.ttf",
  PoppinsBold:
    "https://cdn.jsdelivr.net/npm/@fontsource/poppins/files/poppins-latin-700-normal.ttf",
};

export function useTeluguFonts() {
  return useFonts(TELUGU_FONT_URLS);
}
