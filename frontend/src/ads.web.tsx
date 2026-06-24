import React from "react";
import { StyleSheet, Text, View } from "react-native";

// Web (and Expo Go) stub — react-native-google-mobile-ads is native-only.
// Banner shows a placeholder; interstitial is a no-op that just runs the callback.

export async function initAds(): Promise<void> {
  /* no-op on web */
}

export function createInterstitial() {
  return {
    show: (onAfterAd?: () => void) => onAfterAd?.(),
    preload: () => {},
  };
}

export function AdBanner({ testID }: { testID?: string }) {
  return (
    <View style={styles.placeholder} testID={testID || "ad-banner-placeholder"}>
      <Text style={styles.placeholderText}>Ad space — visible in mobile builds</Text>
    </View>
  );
}

const styles = StyleSheet.create({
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
