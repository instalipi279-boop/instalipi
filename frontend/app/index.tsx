import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { useVideoPlayer, VideoView } from "expo-video";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import Slider from "@react-native-community/slider";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";

import { useTeluguFonts } from "@/src/hooks/use-telugu-fonts";
import { storage } from "@/src/utils/storage";
import { AdBanner, createInterstitial, initAds } from "@/src/ads";

const API = `${process.env.EXPO_PUBLIC_BACKEND_URL}/api`;
const AUTOSAVE_KEY = "tg_autosave_v1";

function ff(name: string): any {
  if (name === "System") return undefined;
  if (name === "Serif") return Platform.select({ ios: "Times New Roman", default: "serif" });
  if (name === "Monospace") return Platform.select({ ios: "Courier", default: "monospace" });
  return name; // matches the key registered with expo-font
}

// --- Theme tokens ---
const T = {
  bg: "#0A0B0E",
  surf: "#16181D",
  surf2: "#22252D",
  text: "#F2F3F7",
  mute: "#9CA3AF",
  brand: "#FF4500",
  brand2: "#FF7A40",
  success: "#10B981",
  warn: "#F59E0B",
  err: "#EF4444",
  border: "#2A2D35",
};

type Cue = { index: number; start: number; end: number; text: string };
type Aspect =
  | { id: "free"; label: "Free" }
  | { id: "9:16"; label: "9:16" }
  | { id: "1:1"; label: "1:1" }
  | { id: "16:9"; label: "16:9" }
  | { id: "2.39:1"; label: "Cinema" }
  | { id: "custom"; label: "Custom" };

const ASPECTS: Aspect[] = [
  { id: "free", label: "Free" },
  { id: "9:16", label: "9:16" },
  { id: "1:1", label: "1:1" },
  { id: "16:9", label: "16:9" },
  { id: "2.39:1", label: "Cinema" },
  { id: "custom", label: "Custom" },
];

const FONTS = [
  "System",
  "NotoSansTelugu",
  "Mandali",
  "Mallanna",
  "Suranna",
  "TenaliRamakrishna",
  "Timmana",
  "Ramabhadra",
  "Poppins",
  "Serif",
  "Monospace",
];
const FONT_LABELS: Record<string, string> = {
  System: "System",
  NotoSansTelugu: "Noto Sans",
  Mandali: "Mandali",
  Mallanna: "Mallanna",
  Suranna: "Suranna",
  TenaliRamakrishna: "Tenali",
  Timmana: "Timmana",
  Ramabhadra: "Ramabhadra",
  Poppins: "Poppins",
  Serif: "Serif",
  Monospace: "Mono",
};
const ANIMS = [
  "none",
  "fade",
  "slide-up",
  "bounce",
  "shake",
  "blur-in",
  "zoom",
  "flip",
  "typewriter",
  "neon-flicker",
  "rainbow-shift",
  "wave",
  "glitch",
  "swing",
  "pop",
  "drift",
  "tilt",
  "pulse",
  "color-cycle",
];
const EFFECTS = [
  "none",
  "soft-shadow",
  "long-shadow",
  "outline",
  "thick-outline",
  "neon-glow",
  "3d-extrude",
  "rainbow-gradient",
  "glassy-emboss",
  "double-shadow",
  "retro-chrome",
  "bevel",
  "comic-pop",
  "holographic",
  "fire-glow",
];
const WRAPS = ["wrap", "no-wrap", "balance", "pretty", "stable"];
const ALIGNS = ["left", "center", "right"] as const;

const PALETTE = [
  "#FFFFFF",
  "#000000",
  "#FF4500",
  "#FFC107",
  "#FACC15",
  "#10B981",
  "#22D3EE",
  "#3B82F6",
  "#A855F7",
  "#EC4899",
];

type QuickStyle = {
  id: string;
  label: string;
  color: string;
  bgEnabled: boolean;
  bgA: string;
  bgB: string;
  gradAngle: number;
  font: string;
  fontSize: number;
  animation: string;
  effect: string;
};

const QUICK_STYLES: QuickStyle[] = [
  { id: "cinematic", label: "Cinematic", color: "#FFFFFF", bgEnabled: true,  bgA: "#000000", bgB: "#1a1a1a", gradAngle: 90,  font: "Suranna",          fontSize: 22, animation: "slide-up",      effect: "soft-shadow" },
  { id: "karaoke",   label: "Karaoke",   color: "#FACC15", bgEnabled: true,  bgA: "#FF4500", bgB: "#EC4899", gradAngle: 45,  font: "Ramabhadra",       fontSize: 24, animation: "bounce",        effect: "neon-glow" },
  { id: "meme",      label: "Meme",      color: "#FFFFFF", bgEnabled: false, bgA: "#000000", bgB: "#000000", gradAngle: 0,   font: "Mallanna",         fontSize: 20, animation: "none",          effect: "thick-outline" },
  { id: "vlog",      label: "Vlog",      color: "#FFFFFF", bgEnabled: true,  bgA: "#EC4899", bgB: "#A855F7", gradAngle: 135, font: "Mandali",          fontSize: 18, animation: "fade",          effect: "soft-shadow" },
  { id: "news",      label: "News",      color: "#FFFFFF", bgEnabled: true,  bgA: "#1E3A8A", bgB: "#3B82F6", gradAngle: 90,  font: "NotoSansTelugu",   fontSize: 18, animation: "none",          effect: "soft-shadow" },
  { id: "reel",      label: "Reel",      color: "#FFFFFF", bgEnabled: true,  bgA: "#EC4899", bgB: "#FF4500", gradAngle: 90,  font: "TenaliRamakrishna",fontSize: 22, animation: "zoom",          effect: "rainbow-gradient" },
  { id: "neon",      label: "Neon",      color: "#22D3EE", bgEnabled: true,  bgA: "#0F172A", bgB: "#000000", gradAngle: 90,  font: "Timmana",          fontSize: 22, animation: "neon-flicker",  effect: "neon-glow" },
  { id: "minimal",   label: "Minimal",   color: "#FFFFFF", bgEnabled: false, bgA: "#000000", bgB: "#000000", gradAngle: 0,   font: "Poppins",          fontSize: 18, animation: "fade",          effect: "none" },
];

const SOCIAL_PRESETS = [
  { id: "whatsapp", label: "WhatsApp", icon: "logo-whatsapp", color: "#25D366", ratio: "9:16" },
  { id: "reels", label: "Reels", icon: "logo-instagram", color: "#E1306C", ratio: "9:16" },
  { id: "square", label: "Square", icon: "square-outline", color: "#A855F7", ratio: "1:1" },
  { id: "youtube", label: "YouTube", icon: "logo-youtube", color: "#FF0000", ratio: "16:9" },
];

function fmtTs(s: number): string {
  if (!isFinite(s) || s < 0) s = 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const ms = Math.floor((s - Math.floor(s)) * 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

function cuesToSrt(cues: Cue[]): string {
  return cues
    .map((c, i) => `${i + 1}\n${fmtTs(c.start)} --> ${fmtTs(c.end)}\n${c.text}\n`)
    .join("\n");
}

function teluguSyllableCount(t: string): number {
  // approximate: count consonants (excluding viramas) + standalone vowels
  const consonants = (t.match(/[\u0C15-\u0C39\u0C58-\u0C5A]/g) || []).length;
  const vowels = (t.match(/[\u0C05-\u0C14\u0C60\u0C61]/g) || []).length;
  return Math.max(1, consonants + vowels);
}

type QAEntry = {
  index: number;
  start: number;
  end: number;
  duration: number;
  chars: number;
  syllables: number;
  cps: number;
  sps: number;
  gap_to_next: number;
  severity: "ok" | "warn" | "bad";
  issues: string[];
  text: string;
};

function buildQA(cues: Cue[]): QAEntry[] {
  return cues.map((c, i) => {
    const next = cues[i + 1];
    const duration = Math.max(0, c.end - c.start);
    const chars = c.text.replace(/\s/g, "").length;
    const syllables = teluguSyllableCount(c.text);
    const cps = duration > 0 ? chars / duration : 0;
    const sps = duration > 0 ? syllables / duration : 0;
    const gap = next ? next.start - c.end : 0;
    const issues: string[] = [];
    if (duration < 0.6) issues.push("too short");
    if (duration > 6) issues.push("too long");
    if (cps > 25) issues.push("too fast");
    if (cps > 0 && cps < 4) issues.push("too slow");
    if (gap < 0) issues.push("overlap");
    if (gap >= 0 && gap < 0.04 && next) issues.push("tight gap");
    const severity: QAEntry["severity"] =
      issues.includes("overlap") || issues.includes("too fast") || issues.includes("too long")
        ? "bad"
        : issues.length > 0
        ? "warn"
        : "ok";
    return {
      index: i + 1,
      start: c.start,
      end: c.end,
      duration,
      chars,
      syllables,
      cps: Number(cps.toFixed(2)),
      sps: Number(sps.toFixed(2)),
      gap_to_next: Number(gap.toFixed(2)),
      severity,
      issues,
      text: c.text,
    };
  });
}

function qaToCsv(qa: QAEntry[]): string {
  const header = "index,start,end,duration,chars,syllables,cps,sps,gap_to_next,severity,issues,text";
  const rows = qa.map((q) =>
    [
      q.index,
      q.start.toFixed(3),
      q.end.toFixed(3),
      q.duration.toFixed(3),
      q.chars,
      q.syllables,
      q.cps,
      q.sps,
      q.gap_to_next,
      q.severity,
      `"${q.issues.join("|")}"`,
      `"${q.text.replace(/"/g, '""')}"`,
    ].join(","),
  );
  return [header, ...rows].join("\n");
}

const SAMPLE_TIME = { start: 0, end: 3 };

export default function Index() {
  useSafeAreaInsets();
  useTeluguFonts();
  const params = useLocalSearchParams<{ projectId?: string }>();
  const [videoUri, setVideoUri] = useState<string | null>(null);
  const [videoId, setVideoId] = useState<string | null>(null);
  const [cues, setCues] = useState<Cue[]>([]);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [titleFont, setTitleFont] = useState("System");
  const [titleColor, setTitleColor] = useState("#FFFFFF");

  // style
  const [color, setColor] = useState("#FFFFFF");
  const [bgEnabled, setBgEnabled] = useState(true);
  const [bgA, setBgA] = useState("#000000");
  const [bgB, setBgB] = useState("#FF4500");
  const [gradAngle, setGradAngle] = useState(90);
  const [font, setFont] = useState("System");
  const [fontSize, setFontSize] = useState(20);
  const [blockAlign, setBlockAlign] = useState<"left" | "center" | "right">("center");
  const [lineAlign, setLineAlign] = useState<"left" | "center" | "right">("center");
  const [wrap, setWrap] = useState("wrap");
  const [animation, setAnimation] = useState("fade");
  const [effect, setEffect] = useState("soft-shadow");
  const [bold, setBold] = useState(true);
  const [italic, setItalic] = useState(false);

  // title styling
  const [titleBold, setTitleBold] = useState(true);
  const [titleItalic, setTitleItalic] = useState(false);

  // safe area overlay
  const [aspect, setAspect] = useState<Aspect["id"]>("9:16");
  const [customRatio, setCustomRatio] = useState("3:2");
  const [safeMargin, setSafeMargin] = useState(5);

  // playback
  const [t, setT] = useState(0); // current time
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);

  // bottom sheets / modals
  const [showStyle, setShowStyle] = useState(false);
  const [showTitleSheet, setShowTitleSheet] = useState(false);
  const [showQA, setShowQA] = useState(false);

  // transliteration
  const [translitInput, setTranslitInput] = useState("");
  const [translitSuggestions, setTranslitSuggestions] = useState<string[]>([]);
  const [translitLoading, setTranslitLoading] = useState(false);

  // active quick style
  const [activeQuickStyle, setActiveQuickStyle] = useState<string | null>(null);

  // video adjustments
  const [videoFit, setVideoFit] = useState<"cover" | "contain" | "fill">("contain");
  const [videoSpeed, setVideoSpeed] = useState(1);
  const [videoMuted, setVideoMuted] = useState(false);
  const [videoBrightness, setVideoBrightness] = useState(1); // 0.4 .. 1.6
  const [videoContrast, setVideoContrast] = useState(1);     // 0.4 .. 1.6

  // edit + autosave
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [autoSavedAt, setAutoSavedAt] = useState<number | null>(null);
  const [hydrated, setHydrated] = useState(false);

  // user-editable preview text (replaces hardcoded sample)
  const [previewText, setPreviewText] = useState("");

  // user-uploadable logo (data URI) + position
  const [userLogo, setUserLogo] = useState<string | null>(null);
  const [logoCorner, setLogoCorner] = useState<"tl" | "tr" | "bl" | "br">("tr");
  const [logoSize, setLogoSize] = useState(60);

  const pickLogo = useCallback(async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setGenError("Permission required to pick a logo image");
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        base64: true,
        quality: 0.8,
      });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      if (asset.base64) {
        setUserLogo(`data:image/png;base64,${asset.base64}`);
      } else if (asset.uri) {
        setUserLogo(asset.uri);
      }
    } catch (e: any) {
      setGenError(`Logo pick failed: ${e?.message || e}`);
    }
  }, []);

  // Initialize AdMob once on mount and create an interstitial we can show after generation
  const interstitialRef = React.useRef<ReturnType<typeof createInterstitial> | null>(null);
  useEffect(() => {
    initAds();
    interstitialRef.current = createInterstitial();
  }, []);

  // download resolution
  const [dlRes, setDlRes] = useState<"Auto" | "1080" | "720" | "480" | "Original">("Auto");

  const applyQuickStyle = useCallback((qs: QuickStyle) => {
    setColor(qs.color);
    setBgEnabled(qs.bgEnabled);
    setBgA(qs.bgA);
    setBgB(qs.bgB);
    setGradAngle(qs.gradAngle);
    setFont(qs.font);
    setFontSize(qs.fontSize);
    setAnimation(qs.animation);
    setEffect(qs.effect);
    setActiveQuickStyle(qs.id);
  }, []);

  const player = useVideoPlayer(videoUri || "", (p) => {
    p.muted = false;
    p.loop = false;
  });

  useEffect(() => {
    if (!videoUri) return;
    try {
      (player as any).playbackRate = videoSpeed;
      (player as any).muted = videoMuted;
    } catch {}
  }, [videoSpeed, videoMuted, videoUri, player]);

  // Hydrate from autosave on mount
  useEffect(() => {
    (async () => {
      const raw = await storage.getItem(AUTOSAVE_KEY, "");
      if (raw && typeof raw === "string") {
        try {
          const d = JSON.parse(raw);
          if (Array.isArray(d.cues)) setCues(d.cues);
          if (typeof d.title === "string") setTitle(d.title);
          if (d.style) {
            if (d.style.color) setColor(d.style.color);
            if (typeof d.style.bgEnabled === "boolean") setBgEnabled(d.style.bgEnabled);
            if (d.style.bgA) setBgA(d.style.bgA);
            if (d.style.bgB) setBgB(d.style.bgB);
            if (typeof d.style.gradAngle === "number") setGradAngle(d.style.gradAngle);
            if (d.style.font) setFont(d.style.font);
            if (typeof d.style.fontSize === "number") setFontSize(d.style.fontSize);
            if (typeof d.style.bold === "boolean") setBold(d.style.bold);
            if (typeof d.style.italic === "boolean") setItalic(d.style.italic);
            if (d.style.animation) setAnimation(d.style.animation);
            if (d.style.effect) setEffect(d.style.effect);
          }
          if (d.dlRes) setDlRes(d.dlRes);
          if (typeof d.previewText === "string") setPreviewText(d.previewText);
        } catch {}
      }
      setHydrated(true);
    })();
  }, []);

  // Debounced autosave
  useEffect(() => {
    if (!hydrated) return;
    const handle = setTimeout(() => {
      const payload = {
        cues,
        title,
        style: { color, bgEnabled, bgA, bgB, gradAngle, font, fontSize, bold, italic, animation, effect },
        dlRes,
        previewText,
        savedAt: Date.now(),
      };
      storage.setItem(AUTOSAVE_KEY, JSON.stringify(payload)).then((ok) => {
        if (ok) setAutoSavedAt(Date.now());
      });
    }, 500);
    return () => clearTimeout(handle);
  }, [hydrated, cues, title, color, bgEnabled, bgA, bgB, gradAngle, font, fontSize, bold, italic, animation, effect, dlRes, previewText]);

  const updateCueText = useCallback((idx: number, text: string) => {
    setCues((prev) => prev.map((c, i) => (i === idx ? { ...c, text } : c)));
  }, []);

  const insertCueAfter = useCallback((idx: number) => {
    setCues((prev) => {
      const c = prev[idx];
      if (!c) return prev;
      const newCue: Cue = {
        index: prev.length + 1,
        start: c.end,
        end: c.end + 2,
        text: "కొత్త పంక్తి",
      };
      const next = [...prev];
      next.splice(idx + 1, 0, newCue);
      return next.map((cu, i) => ({ ...cu, index: i + 1 }));
    });
  }, []);

  const deleteCue = useCallback((idx: number) => {
    setCues((prev) => prev.filter((_, i) => i !== idx).map((c, i) => ({ ...c, index: i + 1 })));
  }, []);

  // Time polling
  useEffect(() => {
    if (!videoUri) return;
    const id = setInterval(() => {
      try {
        setT(player.currentTime || 0);
        setDuration(player.duration || 0);
        setPlaying(player.playing || false);
      } catch {}
    }, 200);
    return () => clearInterval(id);
  }, [videoUri, player]);

  const activeCue = useMemo(() => {
    if (!cues.length) return null;
    return cues.find((c) => t >= c.start && t <= c.end) || null;
  }, [cues, t]);

  const previewCue: Cue = activeCue
    ? activeCue
    : { index: 0, start: SAMPLE_TIME.start, end: SAMPLE_TIME.end, text: previewText };

  const pickVideo = useCallback(async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setGenError("Permission required to pick a video");
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Videos,
        quality: 1,
      });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      setVideoUri(asset.uri);
      setCues([]);
      setGenError(null);
    } catch (e: any) {
      setGenError(e?.message || "Pick failed");
    }
  }, []);

  const generate = useCallback(async () => {
    if (!videoUri) return;
    setGenerating(true);
    setGenError(null);
    try {
      const form = new FormData();
      const fileName = videoUri.split("/").pop() || "video.mp4";
      const ext = fileName.split(".").pop()?.toLowerCase() || "mp4";
      const mime = ext === "mov" ? "video/quicktime" : `video/${ext === "m4v" ? "mp4" : ext}`;

      if (Platform.OS === "web") {
        const r = await fetch(videoUri);
        const blob = await r.blob();
        form.append("file", blob, fileName);
      } else {
        // @ts-ignore RN FormData file shape
        form.append("file", { uri: videoUri, name: fileName, type: mime });
      }

      const r = await fetch(`${API}/subtitles/generate`, {
        method: "POST",
        body: form,
      });
      if (!r.ok) {
        const txt = await r.text();
        throw new Error(`HTTP ${r.status}: ${txt.slice(0, 200)}`);
      }
      const data = await r.json();
      setVideoId(data.video_id || null);
      setCues(data.cues || []);
      if (data.cues?.length) {
        try { interstitialRef.current?.show(); } catch { /* ignore */ }
      }
      if (!data.cues || data.cues.length === 0) {
        setGenError("No subtitles detected. Try another video.");
      }
    } catch (e: any) {
      setGenError(e?.message || "Generation failed");
    } finally {
      setGenerating(false);
    }
  }, [videoUri]);

  const askTranslit = useCallback(async (text: string) => {
    if (!text.trim()) {
      setTranslitSuggestions([]);
      return;
    }
    setTranslitLoading(true);
    try {
      const r = await fetch(`${API}/translit/telugu`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = await r.json();
      setTranslitSuggestions(data.suggestions || []);
    } catch {
      setTranslitSuggestions([]);
    } finally {
      setTranslitLoading(false);
    }
  }, []);

  const exportFile = useCallback(
    async (name: string, content: string, mime: string) => {
      try {
        if (Platform.OS === "web") {
          const blob = new Blob([content], { type: mime });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = name;
          a.rel = "noopener";
          a.style.display = "none";
          document.body.appendChild(a);
          a.click();
          // Delay revoke so browsers like Safari actually complete the download
          setTimeout(() => {
            URL.revokeObjectURL(url);
            try { document.body.removeChild(a); } catch { /* ignore */ }
          }, 1500);
          return;
        }
        const path = `${FileSystem.cacheDirectory}${name}`;
        await FileSystem.writeAsStringAsync(path, content);
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(path, { mimeType: mime, dialogTitle: name });
        }
      } catch (e: any) {
        setGenError(`Export failed: ${e?.message || e}`);
      }
    },
    [],
  );

  const [burning, setBurning] = useState(false);
  const [lastBurnUrl, setLastBurnUrl] = useState<string | null>(null);

  const burnIn = useCallback(async () => {
    if (!videoId) {
      setGenError("Generate subtitles first so the server has a copy of the video.");
      return;
    }
    if (cues.length === 0) {
      setGenError("No cues to burn in. Generate subtitles or edit them first.");
      return;
    }
    setBurning(true);
    setGenError(null);
    try {
      const r = await fetch(`${API}/burnin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          video_id: videoId,
          cues,
          resolution: dlRes,
          title: title || null,
          font_size: fontSize + 4,
          color: color.replace("#", "") || "FFFFFFFF",
        }),
      });
      if (!r.ok) {
        const txt = await r.text();
        throw new Error(`HTTP ${r.status}: ${txt.slice(0, 200)}`);
      }
      const data = await r.json();
      const full = `${process.env.EXPO_PUBLIC_BACKEND_URL}${data.download_url}`;
      setLastBurnUrl(full);
      if (Platform.OS === "web") {
        const a = document.createElement("a");
        a.href = full;
        a.download = "subtitled.mp4";
        a.target = "_blank";
        a.rel = "noopener";
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { try { document.body.removeChild(a); } catch { /* ignore */ } }, 1500);
      } else {
        // Native: open in browser to trigger download / preview
        try { await Linking.openURL(full); } catch { /* ignore */ }
      }
    } catch (e: any) {
      setGenError(`Burn-in failed: ${e?.message || e}`);
    } finally {
      setBurning(false);
    }
  }, [videoId, cues, dlRes, title, fontSize, color]);

  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const saveProject = useCallback(async () => {
    setSaving(true);
    try {
      const name = title || `Project ${new Date().toLocaleString()}`;
      const r = await fetch(`${API}/projects`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          video_id: videoId,
          cues,
          title,
          style: { color, bgEnabled, bgA, bgB, gradAngle, font, fontSize, bold, italic, animation, effect, dlRes },
        }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setSavedAt(Date.now());
    } catch (e: any) {
      setGenError(`Save failed: ${e?.message || e}`);
    } finally {
      setSaving(false);
    }
  }, [title, videoId, cues, color, bgEnabled, bgA, bgB, gradAngle, font, fontSize, bold, italic, animation, effect, dlRes]);

  // Load a saved project when ?projectId is provided
  useEffect(() => {
    const pid = params.projectId;
    if (!pid || typeof pid !== "string") return;
    (async () => {
      try {
        const r = await fetch(`${API}/projects/${pid}`);
        if (!r.ok) return;
        const p = await r.json();
        if (Array.isArray(p.cues)) setCues(p.cues);
        if (p.title) setTitle(p.title);
        if (p.video_id) setVideoId(p.video_id);
        if (p.style) {
          const s = p.style;
          if (s.color) setColor(s.color);
          if (typeof s.bgEnabled === "boolean") setBgEnabled(s.bgEnabled);
          if (s.bgA) setBgA(s.bgA);
          if (s.bgB) setBgB(s.bgB);
          if (typeof s.gradAngle === "number") setGradAngle(s.gradAngle);
          if (s.font) setFont(s.font);
          if (typeof s.fontSize === "number") setFontSize(s.fontSize);
          if (typeof s.bold === "boolean") setBold(s.bold);
          if (typeof s.italic === "boolean") setItalic(s.italic);
          if (s.animation) setAnimation(s.animation);
          if (s.effect) setEffect(s.effect);
          if (s.dlRes) setDlRes(s.dlRes);
        }
      } catch {}
    })();
  }, [params.projectId]);

  const qa = useMemo(() => buildQA(cues), [cues]);

  const shareTo = useCallback(async (platform: string) => {
    const url = lastBurnUrl || "";
    const txt = "Check out this Telugu-subtitled video I made with TeluguSync Pro!";
    const enc = encodeURIComponent;
    if (!url && platform !== "native") {
      setGenError("Burn-in MP4 first to share the video link.");
      return;
    }
    try {
      if (platform === "copy") {
        if (Platform.OS === "web" && navigator?.clipboard) {
          await navigator.clipboard.writeText(url);
        }
        setGenError(null);
        return;
      }
      if (platform === "native") {
        if (Platform.OS === "web") {
          if ((navigator as any).share) {
            await (navigator as any).share({ title: "TeluguSync Pro", text: txt, url });
          } else if (navigator?.clipboard) {
            await navigator.clipboard.writeText(url);
          }
        } else {
          if (await Sharing.isAvailableAsync()) {
            await Sharing.shareAsync(url);
          }
        }
        return;
      }
      const targets: Record<string, string> = {
        whatsapp: `https://api.whatsapp.com/send?text=${enc(`${txt} ${url}`)}`,
        telegram: `https://t.me/share/url?url=${enc(url)}&text=${enc(txt)}`,
        twitter: `https://twitter.com/intent/tweet?text=${enc(txt)}&url=${enc(url)}`,
        facebook: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`,
      };
      const dest = targets[platform];
      if (!dest) return;
      if (Platform.OS === "web") {
        window.open(dest, "_blank", "noopener");
      } else {
        await Linking.openURL(dest);
      }
    } catch (e: any) {
      setGenError(`Share failed: ${e?.message || e}`);
    }
  }, [lastBurnUrl]);

  const aspectRatio = useMemo(() => {
    if (aspect === "free") return null;
    if (aspect === "custom") {
      const parts = customRatio.replace(/\s/g, "").split(":");
      if (parts.length === 2) {
        const a = parseFloat(parts[0]);
        const b = parseFloat(parts[1]);
        if (a > 0 && b > 0) return a / b;
      }
      const n = parseFloat(customRatio);
      if (n > 0) return n;
      return null;
    }
    const [a, b] = aspect.split(":").map(Number);
    return a / b;
  }, [aspect, customRatio]);

  // Compute letterbox box inside the preview container
  const PREVIEW_HEIGHT = 360;

  // Preview container measure
  const [previewW, setPreviewW] = useState(0);
  const [previewH, setPreviewH] = useState(0);

  const frame = useMemo(() => {
    if (!previewW || !previewH) return null;
    if (!aspectRatio) return { x: 0, y: 0, w: previewW, h: previewH };
    const containerRatio = previewW / previewH;
    let w = previewW;
    let h = previewH;
    if (containerRatio > aspectRatio) {
      h = previewH;
      w = h * aspectRatio;
    } else {
      w = previewW;
      h = w / aspectRatio;
    }
    return { x: (previewW - w) / 2, y: (previewH - h) / 2, w, h };
  }, [aspectRatio, previewW, previewH]);

  const safeArea = useMemo(() => {
    if (!frame) return null;
    const m = safeMargin / 100;
    return {
      x: frame.x + frame.w * m,
      y: frame.y + frame.h * m,
      w: frame.w * (1 - 2 * m),
      h: frame.h * (1 - 2 * m),
    };
  }, [frame, safeMargin]);

  const effectStyle = useMemo((): any => effectStyleFor(effect), [effect]);

  // Animation pulse — simple opacity flicker for "animation" indicator
  const [pulse, setPulse] = useState(1);
  useEffect(() => {
    if (animation === "none") return;
    let v = 1;
    const id = setInterval(() => {
      v = animation === "neon-flicker" ? (Math.random() * 0.5 + 0.5) : 1;
      setPulse(v);
    }, 200);
    return () => clearInterval(id);
  }, [animation]);

  return (
    <SafeAreaView style={styles.root} edges={["top", "left", "right"]}>
      <View style={styles.header} testID="app-header">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={styles.logoBadge} testID="app-logo-badge">
            <LinearGradient
              colors={["#FF4500", "#EC4899"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <Text style={styles.logoLetter}>IL</Text>
          </View>
          <View>
            <Text style={styles.headerTitle} testID="app-name">INSTA LIPI</Text>
            <Text style={styles.headerSub}>ఇన్‌స్టా లిపి · తెలుగు subtitles</Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {autoSavedAt && (
            <View style={styles.autoSaveBadge} testID="autosave-badge">
              <Ionicons name="cloud-done-outline" size={11} color={T.success} />
              <Text style={styles.autoSaveText}>Auto-saved</Text>
            </View>
          )}
          <Pressable
            onPress={() => router.push("/projects")}
            style={styles.iconBtn}
            testID="open-projects-btn"
          >
            <Ionicons name="folder-outline" size={16} color={T.text} />
          </Pressable>
          <Pressable
            onPress={saveProject}
            disabled={saving}
            style={styles.iconBtn}
            testID="save-project-btn"
          >
            {saving ? (
              <ActivityIndicator color={T.text} size={14} />
            ) : (
              <Ionicons name="save-outline" size={16} color={savedAt ? T.success : T.text} />
            )}
          </Pressable>
          <Pressable
            onPress={pickVideo}
            style={({ pressed }) => [styles.headerCta, { opacity: pressed ? 0.8 : 1 }]}
            testID="header-upload-btn"
          >
            <Ionicons name="cloud-upload-outline" size={16} color="#fff" />
            <Text style={styles.headerCtaText}>Upload</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        {/* Preview */}
        <View
          style={[styles.previewWrap, { height: PREVIEW_HEIGHT }]}
          onLayout={(e) => {
            setPreviewW(e.nativeEvent.layout.width);
            setPreviewH(e.nativeEvent.layout.height);
          }}
          testID="preview-area"
        >
          {videoUri ? (
            <View
              style={[
                StyleSheet.absoluteFill,
                Platform.OS === "web"
                  ? ({ filter: `brightness(${videoBrightness}) contrast(${videoContrast})` } as any)
                  : null,
              ]}
            >
              <VideoView
                style={StyleSheet.absoluteFill}
                player={player}
                contentFit={videoFit}
                nativeControls={false}
              />
            </View>
          ) : (
            <View style={StyleSheet.absoluteFill} testID="preview-placeholder">
              <LinearGradient
                colors={["#11141A", "#0A0B0E"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="cloud-upload-outline" size={42} color={T.mute} />
                <Text style={{ color: T.mute, fontSize: 12, marginTop: 10 }}>Upload a video to begin</Text>
              </View>
            </View>
          )}

          {/* Letterbox dim */}
          {frame && aspectRatio && (
            <>
              {/* top dim */}
              <View
                style={{
                  pointerEvents: "none",
                  position: "absolute",
                  left: 0,
                  top: 0,
                  width: "100%",
                  height: frame.y,
                  backgroundColor: "rgba(0,0,0,0.75)",
                }}
              />
              <View
                style={{
                  pointerEvents: "none",
                  position: "absolute",
                  left: 0,
                  bottom: 0,
                  width: "100%",
                  height: previewH - frame.y - frame.h,
                  backgroundColor: "rgba(0,0,0,0.75)",
                }}
              />
              <View
                style={{
                  pointerEvents: "none",
                  position: "absolute",
                  top: frame.y,
                  left: 0,
                  width: frame.x,
                  height: frame.h,
                  backgroundColor: "rgba(0,0,0,0.75)",
                }}
              />
              <View
                style={{
                  pointerEvents: "none",
                  position: "absolute",
                  top: frame.y,
                  right: 0,
                  width: previewW - frame.x - frame.w,
                  height: frame.h,
                  backgroundColor: "rgba(0,0,0,0.75)",
                }}
              />

              {/* amber frame ring */}
              <View
                style={{
                  pointerEvents: "none",
                  position: "absolute",
                  left: frame.x,
                  top: frame.y,
                  width: frame.w,
                  height: frame.h,
                  borderWidth: 1.5,
                  borderColor: T.warn,
                }}
              />
            </>
          )}

          {/* safe area dashed */}
          {safeArea && (
            <View
              style={{
                pointerEvents: "none",
                position: "absolute",
                left: safeArea.x,
                top: safeArea.y,
                width: safeArea.w,
                height: safeArea.h,
                borderWidth: 1,
                borderColor: T.success,
                borderStyle: "dashed",
              }}
            />
          )}

          {/* Title burn-in */}
          {!!title && safeArea && (
            <View
              style={{
                pointerEvents: "none",
                position: "absolute",
                left: safeArea.x,
                top: safeArea.y + 6,
                width: safeArea.w,
                alignItems: blockAlign === "left" ? "flex-start" : blockAlign === "right" ? "flex-end" : "center",
              }}
            >
              <Text
                numberOfLines={2}
                style={[
                  {
                    color: titleColor,
                    fontFamily: ff(titleFont),
                    fontSize: 22,
                    fontWeight: titleBold ? "900" : "600",
                    fontStyle: titleItalic ? "italic" : "normal",
                    textAlign: lineAlign,
                    maxWidth: safeArea.w,
                  },
                  effectStyle,
                ]}
                testID="title-burnin"
              >
                {title}
              </Text>
            </View>
          )}

          {/* Subtitle cue */}
          {safeArea && !!previewCue.text && (
            <View
              style={{
                pointerEvents: "none",
                position: "absolute",
                left: safeArea.x,
                top: safeArea.y,
                width: safeArea.w,
                height: safeArea.h,
                justifyContent: "flex-end",
                alignItems: blockAlign === "left" ? "flex-start" : blockAlign === "right" ? "flex-end" : "center",
                opacity: pulse,
              }}
            >
              <View
                style={{
                  maxWidth: safeArea.w,
                  borderRadius: 8,
                  overflow: "hidden",
                }}
              >
                {bgEnabled ? (
                  <LinearGradient
                    colors={[bgA, bgB]}
                    start={{ x: 0, y: 0 }}
                    end={{
                      x: Math.cos(((gradAngle - 90) * Math.PI) / 180) * 0.5 + 0.5,
                      y: Math.sin(((gradAngle - 90) * Math.PI) / 180) * 0.5 + 0.5,
                    }}
                    style={{ paddingHorizontal: 10, paddingVertical: 6 }}
                  >
                    <Text
                      numberOfLines={wrap === "no-wrap" ? 1 : 3}
                      style={[
                        {
                          color,
                          fontSize,
                          fontWeight: bold ? "900" : "500",
                          fontStyle: italic ? "italic" : "normal",
                          textAlign: lineAlign,
                          fontFamily: ff(font),
                        },
                        effectStyle,
                      ]}
                      testID="subtitle-text"
                    >
                      {previewCue.text}
                    </Text>
                  </LinearGradient>
                ) : (
                  <View style={{ paddingHorizontal: 10, paddingVertical: 6 }}>
                    <Text
                      numberOfLines={wrap === "no-wrap" ? 1 : 3}
                      style={[
                        {
                          color,
                          fontSize,
                          fontWeight: bold ? "900" : "500",
                          fontStyle: italic ? "italic" : "normal",
                          textAlign: lineAlign,
                          fontFamily: ff(font),
                        },
                        effectStyle,
                      ]}
                      testID="subtitle-text-nobg"
                    >
                      {previewCue.text}
                    </Text>
                  </View>
                )}
              </View>
            </View>
          )}
          {/* User logo overlay */}
          {userLogo && (
            <Image
              source={{ uri: userLogo }}
              style={[
                {
                  position: "absolute",
                  width: logoSize,
                  height: logoSize,
                  resizeMode: "contain",
                  opacity: 0.95,
                },
                logoCorner === "tl" && { top: 8, left: 8 },
                logoCorner === "tr" && { top: 8, right: 8 },
                logoCorner === "bl" && { bottom: 8, left: 8 },
                logoCorner === "br" && { bottom: 8, right: 8 },
              ]}
              testID="user-logo-overlay"
            />
          )}
        </View>

        {/* Playback controls */}
        <View style={styles.transport}>
          <Pressable
            onPress={() => {
              if (!videoUri) return;
              if (playing) player.pause();
              else player.play();
            }}
            style={({ pressed }) => [styles.playBtn, { opacity: pressed ? 0.8 : 1, backgroundColor: videoUri ? T.brand : T.surf2 }]}
            testID="play-btn"
          >
            <Ionicons name={playing ? "pause" : "play"} size={18} color="#fff" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Slider
              minimumValue={0}
              maximumValue={Math.max(duration, 0.001)}
              value={t}
              onSlidingComplete={(v) => {
                if (!videoUri) return;
                try { player.currentTime = v; } catch {}
              }}
              minimumTrackTintColor={T.brand}
              maximumTrackTintColor={T.surf2}
              thumbTintColor={T.brand}
              testID="timeline-slider"
            />
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={styles.tsText}>{fmtTs(t).slice(0, 8)}</Text>
              <Text style={styles.tsText}>{fmtTs(duration).slice(0, 8)}</Text>
            </View>
          </View>
        </View>

        {/* Action row */}
        <View style={styles.actionRow}>
          <Pressable
            onPress={generate}
            disabled={!videoUri || generating}
            style={({ pressed }) => [styles.primaryBtn, { opacity: !videoUri || generating ? 0.5 : pressed ? 0.85 : 1 }]}
            testID="generate-btn"
          >
            {generating ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <MaterialCommunityIcons name="auto-fix" size={18} color="#fff" />
                <Text style={styles.primaryBtnText}>Transcribe & Translate to Telugu</Text>
              </>
            )}
          </Pressable>
        </View>

        {!!genError && (
          <View style={styles.errorBox} testID="gen-error">
            <Text style={styles.errorText}>{genError}</Text>
          </View>
        )}

        {/* Preview text — user types their own (only used when no real cues are active) */}
        {!activeCue && (
          <View style={styles.previewTextCard} testID="preview-text-card">
            <Text style={styles.previewTextLabel}>Preview text (తెలుగు)</Text>
            <TextInput
              value={previewText}
              onChangeText={setPreviewText}
              placeholder="Type any Telugu / English text to preview your style…"
              placeholderTextColor={T.mute}
              style={[styles.input, { fontSize: 14, fontFamily: ff(font) }]}
              testID="preview-text-input"
              multiline
            />
            {!!previewText && (
              <Pressable
                onPress={() => setPreviewText("")}
                style={styles.clearPreviewBtn}
                testID="clear-preview-text"
              >
                <Ionicons name="close-circle" size={14} color={T.mute} />
                <Text style={styles.clearPreviewText}>Clear preview</Text>
              </Pressable>
            )}
          </View>
        )}

        {/* Logo overlay card */}
        <Text style={styles.sectionLabel}>Logo overlay</Text>
        <View style={styles.logoCard} testID="logo-card">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Pressable
              onPress={pickLogo}
              style={styles.logoPickBtn}
              testID="pick-logo-btn"
            >
              {userLogo ? (
                <Image source={{ uri: userLogo }} style={{ width: 48, height: 48, borderRadius: 6 }} resizeMode="contain" />
              ) : (
                <Ionicons name="image-outline" size={24} color={T.mute} />
              )}
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={styles.logoCardTitle}>
                {userLogo ? "Logo applied" : "Add a logo"}
              </Text>
              <Text style={styles.logoCardSub}>
                {userLogo ? "Tap the image to replace" : "Brand your video with your own watermark"}
              </Text>
            </View>
            {userLogo && (
              <Pressable
                onPress={() => setUserLogo(null)}
                style={styles.iconBtn}
                testID="remove-logo-btn"
              >
                <Ionicons name="trash-outline" size={14} color={T.err} />
              </Pressable>
            )}
          </View>
          {userLogo && (
            <>
              <View style={{ flexDirection: "row", gap: 6, marginTop: 12 }}>
                {([
                  { id: "tl", label: "Top-L" },
                  { id: "tr", label: "Top-R" },
                  { id: "bl", label: "Bot-L" },
                  { id: "br", label: "Bot-R" },
                ] as const).map((c) => (
                  <Pressable
                    key={c.id}
                    onPress={() => setLogoCorner(c.id)}
                    style={[styles.fitChip, logoCorner === c.id && styles.fitChipActive]}
                    testID={`logo-corner-${c.id}`}
                  >
                    <Text style={[styles.fitChipText, logoCorner === c.id && { color: "#fff" }]}>{c.label}</Text>
                  </Pressable>
                ))}
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", marginTop: 8 }}>
                <Text style={[styles.muted, { width: 80 }]}>Size {logoSize}</Text>
                <Slider
                  style={{ flex: 1 }}
                  minimumValue={32}
                  maximumValue={120}
                  step={2}
                  value={logoSize}
                  onValueChange={setLogoSize}
                  minimumTrackTintColor={T.brand}
                  maximumTrackTintColor={T.surf2}
                  thumbTintColor={T.brand}
                  testID="logo-size-slider"
                />
              </View>
            </>
          )}
        </View>

        {/* Quick Styles strip */}
        <Text style={styles.sectionLabel}>Quick Styles</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
          testID="quick-styles-row"
        >
          {QUICK_STYLES.map((qs) => (
            <Pressable
              key={qs.id}
              onPress={() => applyQuickStyle(qs)}
              style={[
                styles.quickStyleTile,
                activeQuickStyle === qs.id && { borderColor: T.brand, borderWidth: 2 },
              ]}
              testID={`quick-style-${qs.id}`}
            >
              {qs.bgEnabled ? (
                <LinearGradient
                  colors={[qs.bgA, qs.bgB]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.quickStylePreview}
                >
                  <Text
                    numberOfLines={1}
                    style={{ color: qs.color, fontSize: 13, fontWeight: "800" }}
                  >
                    Aa అ
                  </Text>
                </LinearGradient>
              ) : (
                <View style={[styles.quickStylePreview, { backgroundColor: "#0F1116" }]}>
                  <Text
                    numberOfLines={1}
                    style={{ color: qs.color, fontSize: 13, fontWeight: "800" }}
                  >
                    Aa అ
                  </Text>
                </View>
              )}
              <Text style={styles.quickStyleLabel}>{qs.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {/* Video Adjustments */}
        <Text style={styles.sectionLabel}>Video Adjustments</Text>
        <View style={styles.adjustCard} testID="video-adjustments">
          <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 10 }}>
            <Text style={styles.muted}>Fit </Text>
            <View style={{ flexDirection: "row", gap: 6, marginLeft: 8 }}>
              {(["contain", "cover", "fill"] as const).map((f) => (
                <Pressable
                  key={f}
                  onPress={() => setVideoFit(f)}
                  style={[styles.fitChip, videoFit === f && styles.fitChipActive]}
                  testID={`fit-${f}`}
                >
                  <Text style={[styles.fitChipText, videoFit === f && { color: "#fff" }]}>{f}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 10 }}>
            <Text style={styles.muted}>Speed</Text>
            <View style={{ flexDirection: "row", gap: 6, marginLeft: 8 }}>
              {[0.5, 1, 1.25, 1.5, 2].map((s) => (
                <Pressable
                  key={s}
                  onPress={() => setVideoSpeed(s)}
                  style={[styles.fitChip, videoSpeed === s && styles.fitChipActive]}
                  testID={`speed-${s}x`}
                >
                  <Text style={[styles.fitChipText, videoSpeed === s && { color: "#fff" }]}>{s}x</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 10 }}>
            <Text style={[styles.muted, { width: 80 }]}>Brightness</Text>
            <Slider
              style={{ flex: 1 }}
              minimumValue={0.4}
              maximumValue={1.6}
              step={0.05}
              value={videoBrightness}
              onValueChange={setVideoBrightness}
              minimumTrackTintColor={T.brand}
              maximumTrackTintColor={T.surf2}
              thumbTintColor={T.brand}
              testID="brightness-slider"
            />
            <Text style={[styles.muted, { width: 38, textAlign: "right" }]}>{videoBrightness.toFixed(2)}</Text>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 10 }}>
            <Text style={[styles.muted, { width: 80 }]}>Contrast</Text>
            <Slider
              style={{ flex: 1 }}
              minimumValue={0.4}
              maximumValue={1.6}
              step={0.05}
              value={videoContrast}
              onValueChange={setVideoContrast}
              minimumTrackTintColor={T.brand}
              maximumTrackTintColor={T.surf2}
              thumbTintColor={T.brand}
              testID="contrast-slider"
            />
            <Text style={[styles.muted, { width: 38, textAlign: "right" }]}>{videoContrast.toFixed(2)}</Text>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={styles.muted}>Mute audio</Text>
            <Switch value={videoMuted} onValueChange={setVideoMuted} testID="mute-toggle" />
          </View>

          <Pressable
            onPress={() => {
              setVideoFit("contain");
              setVideoSpeed(1);
              setVideoMuted(false);
              setVideoBrightness(1);
              setVideoContrast(1);
            }}
            style={styles.resetBtn}
            testID="reset-adjustments"
          >
            <Ionicons name="refresh" size={14} color={T.text} />
            <Text style={styles.resetBtnText}>Reset adjustments</Text>
          </Pressable>
        </View>

        {/* Chip rows */}
        <Text style={styles.sectionLabel}>Safe-area frame</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {ASPECTS.map((a) => (
            <Pressable
              key={a.id}
              onPress={() => setAspect(a.id)}
              style={[styles.chip, aspect === a.id && styles.chipActive]}
              testID={`aspect-${a.id}`}
            >
              <Text style={[styles.chipText, aspect === a.id && styles.chipTextActive]}>{a.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {aspect === "custom" && (
          <View style={styles.customRow}>
            <Text style={styles.muted}>Ratio</Text>
            <TextInput
              value={customRatio}
              onChangeText={setCustomRatio}
              placeholder="3:2"
              placeholderTextColor={T.mute}
              style={styles.input}
              testID="custom-ratio-input"
            />
            <Text style={styles.muted}>Safe % {safeMargin}</Text>
            <Slider
              style={{ flex: 1 }}
              minimumValue={0}
              maximumValue={20}
              step={1}
              value={safeMargin}
              onValueChange={setSafeMargin}
              minimumTrackTintColor={T.brand}
              maximumTrackTintColor={T.surf2}
              thumbTintColor={T.brand}
              testID="safe-margin-slider"
            />
          </View>
        )}

        {/* Quick controls */}
        <View style={styles.quickRow}>
          <Pressable style={styles.quickBtn} onPress={() => setShowStyle(true)} testID="open-style-sheet">
            <MaterialCommunityIcons name="palette" size={16} color={T.text} />
            <Text style={styles.quickText}>Style</Text>
          </Pressable>
          <Pressable style={styles.quickBtn} onPress={() => setShowTitleSheet(true)} testID="open-title-sheet">
            <MaterialCommunityIcons name="format-title" size={16} color={T.text} />
            <Text style={styles.quickText}>Title</Text>
          </Pressable>
          <Pressable
            style={[styles.quickBtn, showQA && { borderColor: T.brand }]}
            onPress={() => setShowQA((v) => !v)}
            testID="toggle-qa"
          >
            <MaterialCommunityIcons name="wave" size={16} color={showQA ? T.brand : T.text} />
            <Text style={[styles.quickText, showQA && { color: T.brand }]}>Lip-sync QA</Text>
          </Pressable>
        </View>

        {/* Export row */}
        <Text style={styles.sectionLabel}>Export</Text>
        <View style={[styles.exportRow, { marginBottom: 8, flexWrap: "wrap" }]} testID="resolution-row">
          {(["Auto", "1080", "720", "480", "Original"] as const).map((r) => (
            <Pressable
              key={r}
              onPress={() => setDlRes(r)}
              style={[styles.fitChip, dlRes === r && styles.fitChipActive]}
              testID={`res-${r}`}
            >
              <Text style={[styles.fitChipText, dlRes === r && { color: "#fff" }]}>{r === "Auto" ? "Auto" : r === "Original" ? "Original" : `${r}p`}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.exportRow}>
          <Pressable
            style={[styles.exportBtn, cues.length === 0 && { opacity: 0.5 }]}
            disabled={cues.length === 0}
            onPress={() => {
              const header = `; TeluguSync Pro — target resolution: ${dlRes === "Auto" ? "auto (match source)" : dlRes === "Original" ? "original" : dlRes + "p"}\n`;
              exportFile("subtitles.srt", header + cuesToSrt(cues), "application/x-subrip");
            }}
            testID="export-srt-btn"
          >
            <Text style={styles.exportText}>.SRT</Text>
          </Pressable>
          <Pressable
            style={[
              styles.exportBtn,
              { backgroundColor: T.brand, borderColor: T.brand },
              (!videoId || cues.length === 0 || burning) && { opacity: 0.5 },
            ]}
            disabled={!videoId || cues.length === 0 || burning}
            onPress={burnIn}
            testID="burnin-mp4-btn"
          >
            {burning ? (
              <ActivityIndicator color="#fff" size={14} />
            ) : (
              <Text style={[styles.exportText, { color: "#fff" }]}>Burn-in MP4</Text>
            )}
          </Pressable>
          {showQA && (
            <>
              <Pressable
                style={[styles.exportBtn, cues.length === 0 && { opacity: 0.5 }]}
                disabled={cues.length === 0}
                onPress={() => exportFile("lipsync_qa.json", JSON.stringify({ resolution: dlRes, qa }, null, 2), "application/json")}
                testID="export-json-btn"
              >
                <Text style={styles.exportText}>JSON</Text>
              </Pressable>
              <Pressable
                style={[styles.exportBtn, cues.length === 0 && { opacity: 0.5 }]}
                disabled={cues.length === 0}
                onPress={() => exportFile("lipsync_qa.csv", qaToCsv(qa), "text/csv")}
                testID="export-csv-btn"
              >
                <Text style={styles.exportText}>CSV</Text>
              </Pressable>
            </>
          )}
        </View>

        {/* QA strip */}
        {showQA && qa.length > 0 && (
          <View style={styles.qaWrap} testID="qa-strip">
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {qa.map((q) => {
                const c = q.severity === "ok" ? T.success : q.severity === "warn" ? T.warn : T.err;
                const active = activeCue && activeCue.index === q.index;
                return (
                  <Pressable
                    key={q.index}
                    onPress={() => {
                      try { player.currentTime = q.start; } catch {}
                    }}
                    style={[
                      styles.qaBlock,
                      { borderColor: c, backgroundColor: c + "22" },
                      active && { borderWidth: 2 },
                    ]}
                    testID={`qa-block-${q.index}`}
                  >
                    <Text style={[styles.qaIdx, { color: c }]}>#{q.index}</Text>
                    <View style={{ flexDirection: "row", marginVertical: 2 }}>
                      {Array.from({ length: Math.min(q.syllables, 12) }).map((_, i) => (
                        <View key={i} style={{ width: 3, height: 8, marginRight: 1, backgroundColor: c }} />
                      ))}
                    </View>
                    <Text style={styles.qaMeta}>{q.duration.toFixed(1)}s</Text>
                    <Text style={styles.qaMeta}>{q.cps.toFixed(1)} cps</Text>
                    {q.issues.length > 0 && (
                      <Text style={[styles.qaMeta, { color: c }]} numberOfLines={1}>
                        {q.issues.join(", ")}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* Cues list */}
        {cues.length > 0 && (
          <View style={styles.cuesList} testID="cues-list">
            <Text style={styles.sectionLabel}>Cues ({cues.length})  ·  tap to edit</Text>
            {cues.map((c, idx) => {
              const isEditing = editingIdx === idx;
              return (
                <View
                  key={c.index}
                  style={[styles.cueRow, activeCue?.index === c.index && { borderColor: T.brand }]}
                  testID={`cue-row-${c.index}`}
                >
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Pressable onPress={() => { try { player.currentTime = c.start; } catch {} }}>
                      <Text style={styles.cueTime}>
                        {fmtTs(c.start).slice(3, 8)} → {fmtTs(c.end).slice(3, 8)}
                      </Text>
                    </Pressable>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      {!isEditing && (
                        <Pressable
                          onPress={() => { setEditingIdx(idx); setEditDraft(c.text); }}
                          style={styles.iconBtn}
                          testID={`cue-edit-${c.index}`}
                        >
                          <Ionicons name="create-outline" size={14} color={T.text} />
                        </Pressable>
                      )}
                      <Pressable
                        onPress={() => insertCueAfter(idx)}
                        style={styles.iconBtn}
                        testID={`cue-add-${c.index}`}
                      >
                        <Ionicons name="add" size={14} color={T.text} />
                      </Pressable>
                      <Pressable
                        onPress={() => { if (editingIdx === idx) setEditingIdx(null); deleteCue(idx); }}
                        style={styles.iconBtn}
                        testID={`cue-delete-${c.index}`}
                      >
                        <Ionicons name="trash-outline" size={14} color={T.err} />
                      </Pressable>
                    </View>
                  </View>
                  {isEditing ? (
                    <View style={{ marginTop: 6 }}>
                      <TextInput
                        value={editDraft}
                        onChangeText={setEditDraft}
                        multiline
                        autoFocus
                        style={[styles.input, { fontSize: 14, minHeight: 60, fontFamily: ff(font) }]}
                        testID={`cue-input-${c.index}`}
                      />
                      <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
                        <Pressable
                          style={styles.savePill}
                          onPress={() => { updateCueText(idx, editDraft); setEditingIdx(null); }}
                          testID={`cue-save-${c.index}`}
                        >
                          <Ionicons name="checkmark" size={14} color="#fff" />
                          <Text style={styles.savePillText}>Save</Text>
                        </Pressable>
                        <Pressable
                          style={styles.cancelPill}
                          onPress={() => setEditingIdx(null)}
                          testID={`cue-cancel-${c.index}`}
                        >
                          <Text style={styles.cancelPillText}>Cancel</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <Pressable onPress={() => { setEditingIdx(idx); setEditDraft(c.text); }}>
                      <Text style={styles.cueText}>{c.text}</Text>
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
        )}

        {/* Share row */}
        <Text style={styles.sectionLabel}>Share preset</Text>
        <View style={styles.shareRow}>
          {SOCIAL_PRESETS.map((p) => (
            <Pressable
              key={p.id}
              onPress={() => setAspect(p.ratio as any)}
              style={[styles.shareBtn, { borderColor: p.color + "55" }]}
              testID={`share-${p.id}`}
            >
              <Ionicons name={p.icon as any} size={20} color={p.color} />
              <Text style={styles.shareText}>{p.label}</Text>
              <Text style={styles.shareSub}>{p.ratio}</Text>
            </Pressable>
          ))}
        </View>

        {/* Social Share Row */}
        <Text style={styles.sectionLabel}>Share to social</Text>
        <View style={styles.socialRow} testID="social-share-row">
          {([
            { id: "whatsapp", icon: "logo-whatsapp", color: "#25D366", label: "WhatsApp" },
            { id: "telegram", icon: "paper-plane", color: "#229ED9", label: "Telegram" },
            { id: "twitter", icon: "logo-twitter", color: "#1DA1F2", label: "Twitter / X" },
            { id: "facebook", icon: "logo-facebook", color: "#1877F2", label: "Facebook" },
            { id: "copy", icon: "copy-outline", color: "#A855F7", label: "Copy link" },
            { id: "native", icon: "share-outline", color: T.brand, label: "More" },
          ] as const).map((s) => (
            <Pressable
              key={s.id}
              onPress={() => shareTo(s.id)}
              style={[styles.socialBtn, !lastBurnUrl && { opacity: 0.55 }]}
              testID={`share-social-${s.id}`}
            >
              <Ionicons name={s.icon as any} size={20} color={s.color} />
              <Text style={styles.socialLabel} numberOfLines={1}>{s.label}</Text>
            </Pressable>
          ))}
        </View>
        {!lastBurnUrl ? (
          <Text style={styles.socialHint}>Burn-in MP4 first to share the subtitled video link.</Text>
        ) : (
          <View style={styles.shareUrlRow}>
            <Text style={styles.shareUrlLabel}>Link ready:</Text>
            <Text style={styles.shareUrl} numberOfLines={1} selectable testID="last-burn-url">{lastBurnUrl}</Text>
          </View>
        )}

        {/* AdMob banner (placeholder on web/Expo Go, real ad in dev/prod builds) */}
        <AdBanner testID="bottom-ad-banner" />
      </ScrollView>

      {/* Style Modal */}
      <StyleSheet_Modal
        visible={showStyle}
        onClose={() => setShowStyle(false)}
        color={color}
        setColor={setColor}
        bgEnabled={bgEnabled}
        setBgEnabled={setBgEnabled}
        bgA={bgA}
        setBgA={setBgA}
        bgB={bgB}
        setBgB={setBgB}
        gradAngle={gradAngle}
        setGradAngle={setGradAngle}
        font={font}
        setFont={setFont}
        fontSize={fontSize}
        setFontSize={setFontSize}
        bold={bold}
        setBold={setBold}
        italic={italic}
        setItalic={setItalic}
        blockAlign={blockAlign}
        setBlockAlign={setBlockAlign}
        lineAlign={lineAlign}
        setLineAlign={setLineAlign}
        wrap={wrap}
        setWrap={setWrap}
        animation={animation}
        setAnimation={setAnimation}
        effect={effect}
        setEffect={setEffect}
      />

      {/* Title Modal */}
      <TitleSheet
        visible={showTitleSheet}
        onClose={() => setShowTitleSheet(false)}
        title={title}
        setTitle={setTitle}
        titleFont={titleFont}
        setTitleFont={setTitleFont}
        titleColor={titleColor}
        setTitleColor={setTitleColor}
        titleBold={titleBold}
        setTitleBold={setTitleBold}
        titleItalic={titleItalic}
        setTitleItalic={setTitleItalic}
        translitInput={translitInput}
        setTranslitInput={(v: string) => {
          setTranslitInput(v);
          askTranslit(v);
        }}
        translitSuggestions={translitSuggestions}
        translitLoading={translitLoading}
        applySuggestion={(s: string) => setTitle((title ? title + " " : "") + s)}
      />
    </SafeAreaView>
  );
}

// --- Style modal component ---
function StyleSheet_Modal(props: any) {
  const {
    visible, onClose, color, setColor, bgEnabled, setBgEnabled, bgA, setBgA, bgB, setBgB,
    gradAngle, setGradAngle, font, setFont, fontSize, setFontSize,
    bold, setBold, italic, setItalic,
    blockAlign, setBlockAlign, lineAlign, setLineAlign, wrap, setWrap, animation, setAnimation, effect, setEffect,
  } = props;
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalBg}>
        <View style={styles.modalCard} testID="style-sheet">
          <View style={styles.modalHead}>
            <Text style={styles.modalTitle}>Subtitle Style</Text>
            <Pressable onPress={onClose} testID="close-style-sheet">
              <Ionicons name="close" size={22} color={T.text} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            <Row label="Text color">
              <ColorRow value={color} onChange={setColor} testIDPrefix="text-color" />
            </Row>

            <Row label="Background">
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={styles.muted}>Gradient bg</Text>
                <Switch value={bgEnabled} onValueChange={setBgEnabled} testID="bg-switch" />
              </View>
            </Row>
            {bgEnabled && (
              <>
                <Row label="Gradient color A">
                  <ColorRow value={bgA} onChange={setBgA} testIDPrefix="bgA" />
                </Row>
                <Row label="Gradient color B">
                  <ColorRow value={bgB} onChange={setBgB} testIDPrefix="bgB" />
                </Row>
                <Row label={`Angle ${gradAngle}°`}>
                  <Slider
                    minimumValue={0}
                    maximumValue={360}
                    step={5}
                    value={gradAngle}
                    onValueChange={setGradAngle}
                    minimumTrackTintColor={T.brand}
                    maximumTrackTintColor={T.surf2}
                    thumbTintColor={T.brand}
                    testID="angle-slider"
                  />
                </Row>
              </>
            )}

            <Row label="Font">
              <FontPickerRow value={font} onChange={setFont} testIDPrefix="font" />
            </Row>
            <Row label="Weight & style">
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Pressable
                  onPress={() => setBold(!bold)}
                  style={[styles.toggleBtn, bold && styles.toggleBtnOn]}
                  testID="bold-toggle"
                >
                  <Text style={[styles.toggleText, { fontWeight: "900" }, bold && { color: "#fff" }]}>B</Text>
                </Pressable>
                <Pressable
                  onPress={() => setItalic(!italic)}
                  style={[styles.toggleBtn, italic && styles.toggleBtnOn]}
                  testID="italic-toggle"
                >
                  <Text style={[styles.toggleText, { fontStyle: "italic", fontWeight: "700" }, italic && { color: "#fff" }]}>I</Text>
                </Pressable>
              </View>
            </Row>
            <Row label={`Size ${fontSize}`}>
              <Slider
                minimumValue={12}
                maximumValue={36}
                step={1}
                value={fontSize}
                onValueChange={setFontSize}
                minimumTrackTintColor={T.brand}
                maximumTrackTintColor={T.surf2}
                thumbTintColor={T.brand}
                testID="size-slider"
              />
            </Row>

            <Row label="Block alignment">
              <ChipsRow items={ALIGNS as any} value={blockAlign} onChange={setBlockAlign} testIDPrefix="block-align" />
            </Row>
            <Row label="Line alignment">
              <ChipsRow items={ALIGNS as any} value={lineAlign} onChange={setLineAlign} testIDPrefix="line-align" />
            </Row>
            <Row label="Wrap">
              <ChipsRow items={WRAPS} value={wrap} onChange={setWrap} testIDPrefix="wrap" />
            </Row>
            <Row label="Animation">
              <AnimatedTileRow items={ANIMS} value={animation} onChange={setAnimation} testIDPrefix="anim" kind="animation" />
            </Row>
            <Row label="Text effect">
              <AnimatedTileRow items={EFFECTS} value={effect} onChange={setEffect} testIDPrefix="effect" kind="effect" />
            </Row>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function TitleSheet(props: any) {
  const {
    visible, onClose, title, setTitle, titleFont, setTitleFont, titleColor, setTitleColor,
    titleBold, setTitleBold, titleItalic, setTitleItalic,
    translitInput, setTranslitInput, translitSuggestions, translitLoading, applySuggestion,
  } = props;
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalBg}>
        <View style={styles.modalCard} testID="title-sheet">
          <View style={styles.modalHead}>
            <Text style={styles.modalTitle}>Custom Telugu Title</Text>
            <Pressable onPress={onClose} testID="close-title-sheet">
              <Ionicons name="close" size={22} color={T.text} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            <Row label="Title (తెలుగు)">
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="మీ శీర్షిక"
                placeholderTextColor={T.mute}
                style={[
                  styles.input,
                  {
                    fontSize: 18,
                    fontFamily: ff(titleFont),
                    fontWeight: titleBold ? "900" : "500",
                    fontStyle: titleItalic ? "italic" : "normal",
                  },
                ]}
                testID="title-input"
              />
            </Row>
            <Row label="Google Input Tools — type English phonetic">
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 }}>
                <View style={styles.googleBadge}>
                  <Text style={styles.googleBadgeText}>G</Text>
                </View>
                <Text style={styles.muted}>Live transliteration</Text>
              </View>
              <TextInput
                value={translitInput}
                onChangeText={setTranslitInput}
                placeholder="e.g. namaskaram"
                placeholderTextColor={T.mute}
                style={styles.input}
                testID="translit-input"
                autoCapitalize="none"
                autoCorrect={false}
              />
              {translitLoading && <ActivityIndicator color={T.brand} style={{ marginTop: 6 }} />}
              {!translitLoading && translitSuggestions.length > 0 && (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                  {translitSuggestions.map((s: string, i: number) => (
                    <Pressable
                      key={i}
                      onPress={() => applySuggestion(s)}
                      style={styles.suggChip}
                      testID={`translit-sugg-${i}`}
                    >
                      <Text style={styles.suggText}>{s}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </Row>
            <Row label="Title font">
              <FontPickerRow value={titleFont} onChange={setTitleFont} testIDPrefix="tfont" />
            </Row>
            <Row label="Title weight & style">
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Pressable
                  onPress={() => setTitleBold(!titleBold)}
                  style={[styles.toggleBtn, titleBold && styles.toggleBtnOn]}
                  testID="title-bold-toggle"
                >
                  <Text style={[styles.toggleText, { fontWeight: "900" }, titleBold && { color: "#fff" }]}>B</Text>
                </Pressable>
                <Pressable
                  onPress={() => setTitleItalic(!titleItalic)}
                  style={[styles.toggleBtn, titleItalic && styles.toggleBtnOn]}
                  testID="title-italic-toggle"
                >
                  <Text style={[styles.toggleText, { fontStyle: "italic", fontWeight: "700" }, titleItalic && { color: "#fff" }]}>I</Text>
                </Pressable>
              </View>
            </Row>
            <Row label="Title color">
              <ColorRow value={titleColor} onChange={setTitleColor} testIDPrefix="title-color" />
            </Row>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.rowLabel}>{label}</Text>
      {children}
    </View>
  );
}

function ColorRow({ value, onChange, testIDPrefix }: { value: string; onChange: (v: string) => void; testIDPrefix: string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {PALETTE.map((c) => (
        <Pressable
          key={c}
          onPress={() => onChange(c)}
          style={[styles.swatch, { backgroundColor: c, borderColor: value === c ? T.brand : T.border }]}
          testID={`${testIDPrefix}-swatch-${c}`}
        />
      ))}
    </ScrollView>
  );
}

function ChipsRow({ items, value, onChange, testIDPrefix }: { items: string[]; value: string; onChange: (v: any) => void; testIDPrefix: string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {items.map((it) => (
        <Pressable
          key={it}
          onPress={() => onChange(it)}
          style={[styles.chipSm, value === it && styles.chipSmActive]}
          testID={`${testIDPrefix}-${it}`}
        >
          <Text style={[styles.chipSmText, value === it && { color: "#fff" }]}>{it}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function FontPickerRow({ value, onChange, testIDPrefix }: { value: string; onChange: (v: string) => void; testIDPrefix: string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
      {FONTS.map((name) => (
        <Pressable
          key={name}
          onPress={() => onChange(name)}
          style={[styles.fontTile, value === name && styles.fontTileActive]}
          testID={`${testIDPrefix}-${name}`}
        >
          <Text style={[{ color: T.text, fontSize: 16, fontWeight: "700", fontFamily: ff(name) }, value === name && { color: "#fff" }]} numberOfLines={1}>
            అ Aa
          </Text>
          <Text style={[{ color: T.mute, fontSize: 9, marginTop: 2 }, value === name && { color: "#fff" }]} numberOfLines={1}>
            {FONT_LABELS[name] || name}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function effectStyleFor(effect: string): any {
  switch (effect) {
    case "soft-shadow":
      return { textShadowColor: "rgba(0,0,0,0.7)", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 4 };
    case "long-shadow":
      return { textShadowColor: "rgba(0,0,0,0.9)", textShadowOffset: { width: 4, height: 4 }, textShadowRadius: 0 };
    case "outline":
      return { textShadowColor: "#000", textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 2 };
    case "thick-outline":
      return { textShadowColor: "#000", textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 6 };
    case "neon-glow":
      return { textShadowColor: T.brand, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 12 };
    case "3d-extrude":
      return { textShadowColor: "#666", textShadowOffset: { width: 3, height: 3 }, textShadowRadius: 0 };
    case "glassy-emboss":
      return { textShadowColor: "rgba(255,255,255,0.4)", textShadowOffset: { width: 1, height: 1 }, textShadowRadius: 2 };
    case "rainbow-gradient":
      return { color: "#FF4500", textShadowColor: "#A855F7", textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 6 };
    case "double-shadow":
      return { textShadowColor: "#22D3EE", textShadowOffset: { width: -2, height: -2 }, textShadowRadius: 4 };
    case "retro-chrome":
      return { color: "#E5E7EB", textShadowColor: "#3B82F6", textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 1 };
    case "bevel":
      return { textShadowColor: "rgba(0,0,0,0.6)", textShadowOffset: { width: 2, height: 2 }, textShadowRadius: 0 };
    case "comic-pop":
      return { textShadowColor: "#FFC107", textShadowOffset: { width: 3, height: 3 }, textShadowRadius: 0 };
    case "holographic":
      return { color: "#A855F7", textShadowColor: "#22D3EE", textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 8 };
    case "fire-glow":
      return { color: "#FACC15", textShadowColor: "#FF4500", textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 14 };
    default:
      return {};
  }
}

function AnimatedTile({ item, kind, active }: { item: string; kind: "animation" | "effect"; active: boolean }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (kind !== "animation" || item === "none") return;
    const id = setInterval(() => setTick((v) => v + 1), 600);
    return () => clearInterval(id);
  }, [kind, item]);

  let dynamic: any = {};
  if (kind === "animation") {
    const phase = tick % 2 === 0;
    switch (item) {
      case "fade":
        dynamic = { opacity: phase ? 1 : 0.3 };
        break;
      case "slide-up":
        dynamic = { transform: [{ translateY: phase ? 0 : 8 }] };
        break;
      case "bounce":
        dynamic = { transform: [{ scale: phase ? 1.15 : 0.95 }] };
        break;
      case "shake":
        dynamic = { transform: [{ translateX: phase ? -3 : 3 }] };
        break;
      case "blur-in":
        dynamic = { opacity: phase ? 1 : 0.4 };
        break;
      case "zoom":
        dynamic = { transform: [{ scale: phase ? 1.25 : 0.85 }] };
        break;
      case "flip":
        dynamic = { transform: [{ scaleX: phase ? 1 : -1 }] };
        break;
      case "typewriter":
        dynamic = { opacity: phase ? 1 : 0.6 };
        break;
      case "neon-flicker":
        dynamic = { opacity: Math.random() * 0.5 + 0.5 };
        break;
      case "rainbow-shift":
        dynamic = { color: phase ? "#FF4500" : "#22D3EE" };
        break;
      case "wave":
        dynamic = { transform: [{ translateY: phase ? -3 : 3 }] };
        break;
      case "glitch":
        dynamic = { transform: [{ translateX: phase ? -2 : 2 }, { skewX: phase ? "8deg" : "-8deg" }], color: phase ? "#22D3EE" : "#EC4899" };
        break;
      case "swing":
        dynamic = { transform: [{ rotate: phase ? "-8deg" : "8deg" }] };
        break;
      case "pop":
        dynamic = { transform: [{ scale: phase ? 1.3 : 1 }] };
        break;
      case "drift":
        dynamic = { transform: [{ translateX: phase ? -4 : 4 }] };
        break;
      case "tilt":
        dynamic = { transform: [{ rotate: phase ? "6deg" : "-6deg" }, { scale: phase ? 1.05 : 0.95 }] };
        break;
      case "pulse":
        dynamic = { opacity: phase ? 1 : 0.5, transform: [{ scale: phase ? 1.1 : 0.95 }] };
        break;
      case "color-cycle":
        dynamic = { color: phase ? "#FACC15" : "#10B981" };
        break;
    }
  } else {
    dynamic = effectStyleFor(item);
  }

  return (
    <View style={[styles.tile, active && styles.tileActive]}>
      <View style={{ height: 28, alignItems: "center", justifyContent: "center" }}>
        <Text
          style={[
            { color: T.text, fontSize: 18, fontWeight: "800" },
            dynamic,
          ]}
        >
          Aa
        </Text>
      </View>
      <Text style={styles.tileLabel} numberOfLines={1}>{item}</Text>
    </View>
  );
}

function AnimatedTileRow({ items, value, onChange, testIDPrefix, kind }: { items: string[]; value: string; onChange: (v: any) => void; testIDPrefix: string; kind: "animation" | "effect" }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingVertical: 4 }}>
      {items.map((it) => (
        <Pressable key={it} onPress={() => onChange(it)} testID={`${testIDPrefix}-${it}`}>
          <AnimatedTile item={it} kind={kind} active={value === it} />
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.bg },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: T.border,
  },
  logoBadge: {
    width: 38, height: 38, borderRadius: 10, overflow: "hidden",
    alignItems: "center", justifyContent: "center",
  },
  logoLetter: { color: "#fff", fontWeight: "900", fontSize: 15, letterSpacing: 1 },
  headerTitle: { color: T.text, fontSize: 16, fontWeight: "800", letterSpacing: 0.3 },
  headerSub: { color: T.mute, fontSize: 11 },
  headerCta: {
    backgroundColor: T.brand, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999,
    flexDirection: "row", alignItems: "center", gap: 6,
  },
  headerCtaText: { color: "#fff", fontWeight: "700", fontSize: 13 },

  previewWrap: {
    margin: 12, borderRadius: 12, overflow: "hidden",
    backgroundColor: "#000", borderWidth: 1, borderColor: T.border,
  },

  transport: {
    flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 10,
  },
  playBtn: {
    width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center",
  },
  tsText: { color: T.mute, fontSize: 10, fontVariant: ["tabular-nums"] },

  actionRow: { paddingHorizontal: 12, marginTop: 8 },
  primaryBtn: {
    backgroundColor: T.brand, borderRadius: 10, height: 48,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
  },
  primaryBtnText: { color: "#fff", fontWeight: "800", fontSize: 14 },

  errorBox: { backgroundColor: "#3F0F0F", borderColor: T.err, borderWidth: 1, marginHorizontal: 12, marginTop: 8, padding: 10, borderRadius: 8 },
  errorText: { color: T.err, fontSize: 12 },

  previewTextCard: {
    marginHorizontal: 12, marginTop: 10, padding: 10, borderRadius: 10,
    backgroundColor: T.surf, borderWidth: 1, borderColor: T.border,
  },
  previewTextLabel: { color: T.mute, fontSize: 10, marginBottom: 6, textTransform: "uppercase", letterSpacing: 1 },
  clearPreviewBtn: {
    marginTop: 6, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4,
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6,
  },
  clearPreviewText: { color: T.mute, fontSize: 11 },

  sectionLabel: { color: T.mute, fontSize: 11, paddingHorizontal: 16, marginTop: 18, marginBottom: 8, letterSpacing: 1, textTransform: "uppercase" },

  chipRow: { paddingHorizontal: 12, gap: 8 },
  chip: {
    height: 36, paddingHorizontal: 14, borderRadius: 999, backgroundColor: T.surf,
    borderWidth: 1, borderColor: T.border, alignItems: "center", justifyContent: "center", flexShrink: 0,
  },
  chipActive: { backgroundColor: T.brand, borderColor: T.brand },
  chipText: { color: T.text, fontSize: 12, fontWeight: "600" },
  chipTextActive: { color: "#fff" },

  quickStyleTile: {
    width: 88, padding: 6, borderRadius: 10, backgroundColor: T.surf,
    borderWidth: 1, borderColor: T.border, alignItems: "center", flexShrink: 0,
  },
  quickStylePreview: {
    width: "100%", height: 44, borderRadius: 6, alignItems: "center", justifyContent: "center",
    overflow: "hidden",
  },
  quickStyleLabel: { color: T.text, fontSize: 11, fontWeight: "700", marginTop: 6 },

  tile: {
    width: 88, height: 64, borderRadius: 10, backgroundColor: T.surf2,
    borderWidth: 1, borderColor: T.border, alignItems: "center", justifyContent: "center",
    marginRight: 8, flexShrink: 0, padding: 4,
  },
  tileActive: { borderColor: T.brand, borderWidth: 2 },
  tileLabel: { color: T.mute, fontSize: 9, marginTop: 4, textAlign: "center" },

  customRow: {
    marginHorizontal: 12, marginTop: 8, padding: 10, borderRadius: 10, backgroundColor: T.surf,
    flexDirection: "row", alignItems: "center", gap: 8,
  },
  muted: { color: T.mute, fontSize: 11 },
  input: {
    backgroundColor: T.surf2, color: T.text, paddingHorizontal: 10, paddingVertical: 8,
    borderRadius: 6, minWidth: 70, fontSize: 13, borderWidth: 1, borderColor: T.border,
  },

  quickRow: { flexDirection: "row", paddingHorizontal: 12, gap: 8, marginTop: 12 },
  quickBtn: {
    flex: 1, height: 44, borderRadius: 10, backgroundColor: T.surf,
    borderWidth: 1, borderColor: T.border, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6,
  },
  quickText: { color: T.text, fontSize: 12, fontWeight: "600" },

  exportRow: { paddingHorizontal: 12, flexDirection: "row", gap: 8 },
  exportBtn: {
    paddingHorizontal: 14, height: 38, borderRadius: 8, backgroundColor: T.surf2,
    alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: T.border,
  },
  exportText: { color: T.text, fontWeight: "700", fontSize: 12 },

  qaWrap: {
    marginHorizontal: 12, marginTop: 8, padding: 8, borderRadius: 10, backgroundColor: T.surf,
    borderWidth: 1, borderColor: T.border,
  },
  qaBlock: {
    width: 110, padding: 8, marginRight: 8, borderRadius: 8, borderWidth: 1,
  },
  qaIdx: { fontSize: 11, fontWeight: "800" },
  qaMeta: { color: T.mute, fontSize: 10 },

  cuesList: { paddingHorizontal: 12, marginTop: 6 },
  cueRow: {
    backgroundColor: T.surf, borderWidth: 1, borderColor: T.border, padding: 10, borderRadius: 8, marginBottom: 6,
  },
  cueTime: { color: T.mute, fontSize: 10, fontVariant: ["tabular-nums"], marginBottom: 4 },
  cueText: { color: T.text, fontSize: 14 },

  iconBtn: {
    width: 28, height: 28, borderRadius: 6, backgroundColor: T.surf2,
    alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: T.border,
  },
  savePill: {
    flexDirection: "row", alignItems: "center", gap: 4,
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: T.brand,
  },
  savePillText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  cancelPill: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: T.surf2,
    borderWidth: 1, borderColor: T.border,
  },
  cancelPillText: { color: T.text, fontSize: 11, fontWeight: "600" },

  autoSaveBadge: {
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: "#0F2A1A", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999,
    borderWidth: 1, borderColor: T.success,
  },
  autoSaveText: { color: T.success, fontSize: 10, fontWeight: "700" },

  shareRow: { paddingHorizontal: 12, flexDirection: "row", gap: 8 },
  shareBtn: {
    flex: 1, alignItems: "center", justifyContent: "center", padding: 10, borderRadius: 10,
    backgroundColor: T.surf, borderWidth: 1,
  },
  shareText: { color: T.text, fontSize: 11, fontWeight: "700", marginTop: 4 },
  shareSub: { color: T.mute, fontSize: 9 },

  socialRow: {
    flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 12, gap: 8,
  },
  socialBtn: {
    width: "31%", minHeight: 60, borderRadius: 10, backgroundColor: T.surf,
    borderWidth: 1, borderColor: T.border, alignItems: "center", justifyContent: "center", padding: 8, gap: 4,
  },
  socialLabel: { color: T.text, fontSize: 10, fontWeight: "700" },
  socialHint: { color: T.mute, fontSize: 11, paddingHorizontal: 16, marginTop: 8, fontStyle: "italic" },

  shareUrlRow: {
    marginHorizontal: 12, marginTop: 8, padding: 8, borderRadius: 8,
    backgroundColor: T.surf2, borderWidth: 1, borderColor: T.success,
  },
  shareUrlLabel: { color: T.success, fontSize: 10, fontWeight: "800", marginBottom: 2 },
  shareUrl: { color: T.text, fontSize: 11 },

  modalBg: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.6)" },
  modalCard: {
    backgroundColor: T.surf, borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: 16, maxHeight: "85%",
  },
  modalHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  modalTitle: { color: T.text, fontSize: 16, fontWeight: "800" },
  rowLabel: { color: T.mute, fontSize: 11, marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.8 },

  swatch: { width: 30, height: 30, borderRadius: 6, borderWidth: 2 },
  chipSm: {
    height: 32, paddingHorizontal: 12, borderRadius: 999, backgroundColor: T.surf2,
    borderWidth: 1, borderColor: T.border, alignItems: "center", justifyContent: "center",
  },
  chipSmActive: { backgroundColor: T.brand, borderColor: T.brand },
  chipSmText: { color: T.text, fontSize: 11, fontWeight: "600" },

  suggChip: {
    backgroundColor: T.brand + "22", borderWidth: 1, borderColor: T.brand,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999,
  },
  suggText: { color: "#FFC8A4", fontSize: 14, fontWeight: "700" },

  toggleBtn: {
    width: 44, height: 44, borderRadius: 10, backgroundColor: T.surf2,
    borderWidth: 1, borderColor: T.border, alignItems: "center", justifyContent: "center",
  },
  toggleBtnOn: { backgroundColor: T.brand, borderColor: T.brand },
  toggleText: { color: T.text, fontSize: 18 },

  teluguCard: {
    flexDirection: "row", alignItems: "center", gap: 12,
    marginHorizontal: 12, marginTop: 10, padding: 12, borderRadius: 12,
    backgroundColor: T.surf, borderWidth: 1, borderColor: T.border,
  },
  teluguCardTitle: { color: T.text, fontSize: 14, fontWeight: "800" },
  teluguCardSub: { color: T.mute, fontSize: 11, marginTop: 2 },

  adjustCard: {
    marginHorizontal: 12, padding: 12, borderRadius: 12,
    backgroundColor: T.surf, borderWidth: 1, borderColor: T.border,
  },

  logoCard: {
    marginHorizontal: 12, padding: 12, borderRadius: 12,
    backgroundColor: T.surf, borderWidth: 1, borderColor: T.border,
  },
  logoPickBtn: {
    width: 56, height: 56, borderRadius: 10, backgroundColor: T.surf2,
    borderWidth: 1, borderColor: T.border, alignItems: "center", justifyContent: "center", overflow: "hidden",
  },
  logoCardTitle: { color: T.text, fontSize: 13, fontWeight: "800" },
  logoCardSub: { color: T.mute, fontSize: 11, marginTop: 2 },
  fitChip: {
    paddingHorizontal: 10, height: 28, borderRadius: 999, backgroundColor: T.surf2,
    borderWidth: 1, borderColor: T.border, alignItems: "center", justifyContent: "center",
  },
  fitChipActive: { backgroundColor: T.brand, borderColor: T.brand },
  fitChipText: { color: T.text, fontSize: 11, fontWeight: "700" },
  resetBtn: {
    marginTop: 12, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8,
    backgroundColor: T.surf2, borderWidth: 1, borderColor: T.border,
  },
  resetBtnText: { color: T.text, fontSize: 11, fontWeight: "700" },

  footerWrap: {
    marginTop: 28, paddingVertical: 16, alignItems: "center",
    borderTopWidth: 1, borderTopColor: T.border, marginHorizontal: 12,
  },
  footerTelugu: { color: T.brand, fontSize: 22, fontWeight: "900", letterSpacing: 1, textShadowColor: T.brand, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 8 },
  footerLine: { color: T.mute, fontSize: 10, marginTop: 4, letterSpacing: 2 },

  fontTile: {
    minWidth: 76, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10,
    backgroundColor: T.surf2, borderWidth: 1, borderColor: T.border,
    alignItems: "center", justifyContent: "center", flexShrink: 0,
  },
  fontTileActive: { backgroundColor: T.brand, borderColor: T.brand },

  googleBadge: {
    width: 22, height: 22, borderRadius: 11, backgroundColor: "#4285F4",
    alignItems: "center", justifyContent: "center",
  },
  googleBadgeText: { color: "#fff", fontWeight: "900", fontSize: 13 },
});
