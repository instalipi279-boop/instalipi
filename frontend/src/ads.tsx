import React from "react";
import { Platform, StyleSheet, Text, View } from "react-native";

// Loads the native AdMob module ONLY when we're on a real device build.
// On web or in Expo Go (no native module), all exports become safe no-ops so
// the app preview never crashes.
let GMAds: any = null;
let isAdsAvailable = false;
if (Platform.OS !== "web") {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    GMAds = require("react-native-google-mobile-ads");
    isAdsAvailable = typeof GMAds?.default === "function";
  } catch {
    GMAds = null;
    isAdsAvailable = false;
  }
}

let initialized = false;

export async function initAds(): Promise<void> {
  if (!isAdsAvailable || initialized) return;
  try {
    const mobileAds = GMAds.default;
    await mobileAds().initialize();
    initialized = true;
  } catch {
    /* ignore */
  }
}

type InterstitialHandle = {
  show: (onAfterAd?: () => void) => void;
  preload: () => void;
};

export function createInterstitial(): InterstitialHandle {
  if (!isAdsAvailable) {
    return {
      show: (onAfterAd?: () => void) => onAfterAd?.(),
      preload: () => {},
    };
  }
  try {
    const { InterstitialAd, AdEventType, TestIds } = GMAds;
    const ad = InterstitialAd.createForAdRequest(TestIds.INTERSTITIAL, {
      requestNonPersonalizedAdsOnly: true,
    });
    let loaded = false;
    ad.addAdEventListener(AdEventType.LOADED, () => { loaded = true; });
    ad.addAdEventListener(AdEventType.ERROR, () => { loaded = false; });
    ad.addAdEventListener(AdEventType.CLOSED, () => { loaded = false; ad.load(); });
    ad.load();
    return {
      preload: () => { try { ad.load(); } catch { /* ignore */ } },
      show: (onAfterAd?: () => void) => {
        if (loaded) {
          const remove = ad.addAdEventListener(AdEventType.CLOSED, () => {
            try { remove(); } catch { /* ignore */ }
            onAfterAd?.();
          });
          try { ad.show(); } catch { onAfterAd?.(); }
        } else {
          onAfterAd?.();
        }
      },
    };
  } catch {
    return {
      show: (onAfterAd?: () => void) => onAfterAd?.(),
      preload: () => {},
    };
  }
}

export function AdBanner({ testID }: { testID?: string }) {
  if (!isAdsAvailable) {
    return (
      <View style={styles.placeholder} testID={testID || "ad-banner-placeholder"}>
        <Text style={styles.placeholderText}>Ad space — visible in mobile builds</Text>
      </View>
    );
  }
  const { BannerAd, BannerAdSize, TestIds } = GMAds;
  return (
    <View style={styles.bannerWrap} testID={testID || "ad-banner"}>
      <BannerAd
        unitId={TestIds.BANNER}
        size={BannerAdSize.ADAPTIVE_BANNER}
        requestOptions={{ requestNonPersonalizedAdsOnly: true }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bannerWrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 4,
    backgroundColor: "#0A0B0E",
  },
  placeholder: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
    marginHorizontal: 12,
    marginTop: 12,
    borderRadius: 10,
    backgroundColor: "#16181D",
    borderWidth: 1,
    borderColor: "#2A2D35",
    borderStyle: "dashed",
  },
  placeholderText: { color: "#9CA3AF", fontSize: 11, fontWeight: "600", letterSpacing: 0.5 },
});
