import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

const API = `${process.env.EXPO_PUBLIC_BACKEND_URL}/api`;

type Project = {
  id: string;
  name: string;
  cues: { index: number; start: number; end: number; text: string }[];
  style?: Record<string, unknown>;
  title?: string;
  created_at: string;
};

const T = {
  bg: "#0A0B0E",
  surf: "#16181D",
  surf2: "#22252D",
  text: "#F2F3F7",
  mute: "#9CA3AF",
  brand: "#FF4500",
  border: "#2A2D35",
  success: "#10B981",
};

function fmtDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return iso;
  }
}

export default function ProjectsScreen() {
  const [items, setItems] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch(`${API}/projects`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      setItems(data);
    } catch (e: any) {
      setError(e?.message || "Failed to load projects");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <SafeAreaView style={styles.root} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn} testID="back-btn">
          <Ionicons name="chevron-back" size={20} color={T.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Recent Projects</Text>
          <Text style={styles.sub}>{items.length} saved</Text>
        </View>
        <Pressable onPress={load} style={styles.refreshBtn} testID="refresh-btn">
          <Ionicons name="refresh" size={16} color={T.text} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: 12 }} showsVerticalScrollIndicator={false}>
        {loading && (
          <View style={{ paddingVertical: 40, alignItems: "center" }}>
            <ActivityIndicator color={T.brand} />
            <Text style={[styles.mute, { marginTop: 10 }]}>Loading…</Text>
          </View>
        )}

        {!loading && error && (
          <View style={styles.errBox} testID="error-box">
            <Ionicons name="alert-circle-outline" size={16} color="#EF4444" />
            <Text style={styles.errText}>{error}</Text>
          </View>
        )}

        {!loading && !error && items.length === 0 && (
          <View style={styles.empty} testID="empty-state">
            <Ionicons name="folder-open-outline" size={48} color={T.mute} />
            <Text style={[styles.mute, { marginTop: 12, fontSize: 14 }]}>No saved projects yet</Text>
            <Text style={[styles.mute, { marginTop: 6, fontSize: 11, textAlign: "center" }]}>
              Tap &ldquo;Save Project&rdquo; on the workspace to keep your cues + style for later.
            </Text>
          </View>
        )}

        {!loading && items.map((p) => (
          <Pressable
            key={p.id}
            style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
            onPress={() => router.push({ pathname: "/", params: { projectId: p.id } })}
            testID={`project-${p.id}`}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle} numberOfLines={1}>{p.name || "Untitled"}</Text>
              {!!p.title && (
                <Text style={styles.cardSub} numberOfLines={1}>{p.title}</Text>
              )}
              <View style={{ flexDirection: "row", gap: 12, marginTop: 6 }}>
                <Text style={styles.meta}>{p.cues?.length || 0} cues</Text>
                <Text style={styles.meta}>{fmtDate(p.created_at)}</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={T.mute} />
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.bg },
  header: {
    flexDirection: "row", alignItems: "center", gap: 10,
    paddingHorizontal: 12, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: T.border,
  },
  backBtn: { width: 34, height: 34, borderRadius: 8, backgroundColor: T.surf, alignItems: "center", justifyContent: "center" },
  refreshBtn: { width: 34, height: 34, borderRadius: 8, backgroundColor: T.surf, alignItems: "center", justifyContent: "center" },
  title: { color: T.text, fontSize: 16, fontWeight: "800" },
  sub: { color: T.mute, fontSize: 11 },
  mute: { color: T.mute },
  card: {
    flexDirection: "row", alignItems: "center", gap: 10,
    backgroundColor: T.surf, borderWidth: 1, borderColor: T.border,
    padding: 14, borderRadius: 12, marginBottom: 8,
  },
  cardTitle: { color: T.text, fontSize: 14, fontWeight: "700" },
  cardSub: { color: "#FFC8A4", fontSize: 12, marginTop: 2 },
  meta: { color: T.mute, fontSize: 10 },
  empty: { paddingVertical: 60, alignItems: "center", justifyContent: "center" },
  errBox: {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: "#3F0F0F", borderWidth: 1, borderColor: "#EF4444",
    padding: 12, borderRadius: 8,
  },
  errText: { color: "#EF4444", fontSize: 12 },
});
