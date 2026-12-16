export type PropKey = "x" | "y" | "rot" | "tilt" | "scale" | "scaleY" | "anchorX" | "anchorY";
export type Interp = "linear" | "easeIn" | "easeOut" | "bezier";
export type Part =
  | "body"
  | "neck"
  | "shoulderR"
  | "armR"
  | "handR"
  | "shoulderL"
  | "armL"
  | "handL"
  | "head"
  | "eyeL"
  | "eyeR"
  | "hair"
  | "custom";
export type GroupId = "head" | "torso" | "hair";
export type Tool = "select" | "move" | "rotate" | "scale" | "anchor" | "key";
export type DockTab = "pose" | "presets" | "keys";
export type PresetId = "soft" | "fast" | "anime" | "aggressive" | "loop" | "music";

export interface Keyframe {
  id: string;
  frame: number;
  prop: PropKey;
  value: number;
  interp: Interp;
}

export interface LayerImage {
  id: string;
  src: string;
}

export interface Layer {
  id: string;
  name: string;
  kind: Part;
  group: GroupId;
  color: string;
  visible: boolean;
  locked: boolean;
  anchor: { x: number; y: number };
  home: { x: number; y: number };
  size: { w: number; h: number };
  base: Record<PropKey, number>;
  keyframes: Keyframe[];
  image: string | null;
  images: LayerImage[];
  activeImageId: string | null;
  parentId: string | null;
}

export interface Doc {
  name: string;
  fps: number;
  duration: number;
  bpm: number;
  bg: string;
  speed: number;
  intensity: number;
  smoothing: number;
  loop: boolean;
  musicAmount: number;
  layers: Layer[];
}

export interface ViewState {
  zoom: number;
  panX: number;
  panY: number;
  rot: number;
}

let seq = 1;
export function uid(prefix: string) {
  seq += 1;
  return `${prefix}${seq}`;
}

export const PROPS: { key: PropKey; label: string; min: number; max: number; step: number }[] = [
  { key: "rot", label: "Rotação", min: -50, max: 50, step: 0.5 },
  { key: "tilt", label: "Inclinação", min: -40, max: 40, step: 0.5 },
  { key: "y", label: "Vertical", min: -80, max: 90, step: 1 },
  { key: "x", label: "Horizontal", min: -80, max: 80, step: 1 },
  { key: "scale", label: "Escala horizontal", min: 0.2, max: 3, step: 0.01 },
  { key: "scaleY", label: "Escala vertical", min: 0.2, max: 3, step: 0.01 },
  { key: "anchorX", label: "Âncora X", min: 0, max: 1, step: 0.01 },
  { key: "anchorY", label: "Âncora Y", min: 0, max: 1, step: 0.01 },
];

const basePose = (): Record<PropKey, number> => ({
  x: 0,
  y: 0,
  rot: 0,
  tilt: 0,
  scale: 1,
  scaleY: 1,
  anchorX: 0.5,
  anchorY: 0.5,
});

export const GROUPS: { id: GroupId; label: string }[] = [
  { id: "head", label: "Cabeça" },
  { id: "torso", label: "Tronco" },
  { id: "hair", label: "Cabelo" },
];

export const GROUP_PARTS: Record<GroupId, Part[]> = {
  head: ["head", "eyeL", "eyeR"],
  torso: ["body", "neck", "shoulderR", "armR", "handR", "shoulderL", "armL", "handL"],
  hair: ["hair"],
};

export function groupOf(kind: Part): GroupId {
  if (kind === "hair") return "hair";
  if (kind === "head" || kind === "eyeL" || kind === "eyeR") return "head";
  return "torso";
}

export function createDoc(): Doc {
  return {
    name: "Headbop",
    fps: 24,
    duration: 72,
    bpm: 128,
    bg: "#07080c",
    speed: 1,
    intensity: 1,
    smoothing: 0.15,
    loop: true,
    musicAmount: 0,
    layers: [],
  };
}

export function isDemoProject(doc: Doc) {
  const stock = new Set<Part>([
    "body",
    "neck",
    "shoulderR",
    "armR",
    "handR",
    "shoulderL",
    "armL",
    "handL",
    "head",
    "eyeL",
    "eyeR",
    "hair",
  ]);
  if (doc.layers.length !== stock.size) return false;
  const seen = new Set<string>();
  for (const layer of doc.layers) {
    if (!stock.has(layer.kind) || seen.has(layer.kind)) return false;
    seen.add(layer.kind);
    if (layer.image || layer.images?.length || layer.keyframes?.length || layer.parentId) return false;
    const base = layer.base;
    if (!base || base.x || base.y || base.rot || base.tilt || base.scale !== 1) return false;
  }
  return true;
}

export function nextImageName(layers: { name: string }[]) {
  let n = 0;
  for (const layer of layers) {
    const match = /^Imagem\s+(\d+)$/i.exec(layer.name.trim());
    if (match) n = Math.max(n, Number(match[1]));
  }
  return `Imagem ${n + 1}`;
}

const PARTS = new Set<Part>([
  "body",
  "neck",
  "shoulderR",
  "armR",
  "handR",
  "shoulderL",
  "armL",
  "handL",
  "head",
  "eyeL",
  "eyeR",
  "hair",
  "custom",
]);

function sanitizeLayer(raw: Layer): Layer {
  const kind = PARTS.has(raw.kind) ? raw.kind : "custom";
  const images = raw.images?.length
    ? raw.images.filter((item) => item?.src)
    : raw.image
      ? [{ id: `img-${raw.id}`, src: raw.image }]
      : [];
  const activeImageId = images.some((item) => item.id === raw.activeImageId) ? (raw.activeImageId ?? null) : (images[0]?.id ?? null);
  const base = { ...basePose(), ...raw.base };
  if (raw.base?.scaleY == null) base.scaleY = base.scale;
  if (raw.base?.anchorX == null) base.anchorX = raw.anchor?.x ?? 0.5;
  if (raw.base?.anchorY == null) base.anchorY = raw.anchor?.y ?? 0.5;
  return {
    ...raw,
    name: (raw.name || "Imagem").trim().slice(0, 28) || "Imagem",
    kind,
    group: raw.group ?? (kind === "custom" ? "head" : groupOf(kind)),
    color: raw.color || "#4d8dff",
    visible: raw.visible !== false,
    locked: Boolean(raw.locked),
    anchor: raw.anchor ?? { x: 0.5, y: 0.5 },
    home: raw.home ?? { x: 0, y: 0 },
    size: raw.size?.w > 0 && raw.size?.h > 0 ? raw.size : { w: 160, h: 160 },
    base,
    keyframes: Array.isArray(raw.keyframes) ? raw.keyframes : [],
    images,
    activeImageId,
    image: images.find((item) => item.id === activeImageId)?.src ?? null,
    parentId: raw.parentId ?? null,
  };
}

export function normalizeDoc(doc: Doc): Doc {
  const fresh = createDoc();
  const incoming = Array.isArray(doc?.layers) ? doc.layers : [];
  const layers = (incoming.length ? incoming : fresh.layers).map((layer) => sanitizeLayer(layer));
  const ids = new Set(layers.map((layer) => layer.id));
  for (const layer of layers) {
    if (layer.parentId && !ids.has(layer.parentId)) layer.parentId = null;
  }
  return { ...fresh, ...doc, layers };
}

export function ease(t: number, mode: Interp) {
  const x = Math.min(1, Math.max(0, t));
  if (mode === "easeIn") return x * x;
  if (mode === "easeOut") return 1 - (1 - x) * (1 - x);
  if (mode === "bezier") return x * x * (3 - 2 * x);
  return x;
}

export function sample(layer: Layer, prop: PropKey, frame: number) {
  const keys = layer.keyframes.filter((k) => k.prop === prop).sort((a, b) => a.frame - b.frame);
  if (keys.length === 0) {
    if (layer.base[prop] != null) return layer.base[prop];
    if (prop === "scaleY") return layer.base.scale ?? 1;
    if (prop === "anchorX") return layer.anchor?.x ?? 0.5;
    if (prop === "anchorY") return layer.anchor?.y ?? 0.5;
    return prop === "scale" ? 1 : 0;
  }
  if (frame <= keys[0].frame) return keys[0].value;
  const last = keys[keys.length - 1];
  if (frame >= last.frame) return last.value;
  let a = keys[0];
  let b = last;
  for (let i = 0; i < keys.length - 1; i += 1) {
    if (frame >= keys[i].frame && frame <= keys[i + 1].frame) {
      a = keys[i];
      b = keys[i + 1];
      break;
    }
  }
  const span = b.frame - a.frame || 1;
  const t = ease((frame - a.frame) / span, a.interp);
  return a.value + (b.value - a.value) * t;
}

export function posedValue(layer: Layer, prop: PropKey, frame: number, intensity: number) {
  const fallback =
    prop === "scaleY" ? (layer.base.scale ?? 1) : prop === "anchorX" || prop === "anchorY" ? 0.5 : prop === "scale" ? 1 : 0;
  const base = layer.base[prop] ?? fallback;
  const raw = sample(layer, prop, frame) ?? base;
  if (prop === "anchorX" || prop === "anchorY") return raw;
  return base + (raw - base) * intensity;
}

export function beatFrames(doc: Doc) {
  return Math.max(4, Math.round((60 / doc.bpm) * doc.fps));
}

function addKeys(
  layerId: string,
  prop: PropKey,
  points: { frame: number; value: number; interp: Interp }[],
): Keyframe[] {
  return points.map((p) => ({
    id: uid(`${layerId}-${prop}`),
    frame: p.frame,
    prop,
    value: p.value,
    interp: p.interp,
  }));
}

export function presetKeys(doc: Doc, preset: PresetId, layer: Layer): Keyframe[] {
  const beat = beatFrames(doc);
  const amp =
    preset === "soft" ? 0.55 : preset === "fast" ? 1.15 : preset === "anime" ? 1.55 : preset === "aggressive" ? 1.9 : preset === "music" ? 1.25 : 0.8;
  const downInterp: Interp = preset === "anime" || preset === "aggressive" ? "easeIn" : preset === "fast" ? "linear" : "bezier";
  const upInterp: Interp = preset === "fast" || preset === "aggressive" ? "linear" : "easeOut";
  const delay =
    layer.kind === "hair"
      ? Math.round(beat * 0.18)
      : layer.kind === "handL" || layer.kind === "handR"
        ? 4
        : layer.kind === "armL" || layer.kind === "armR"
          ? 3
          : layer.kind === "shoulderL" || layer.kind === "shoulderR"
            ? 2
            : layer.kind === "neck" || layer.kind === "eyeL" || layer.kind === "eyeR"
              ? 1
              : 0;
  const partAmp =
    layer.kind === "body"
      ? 0.12
      : layer.kind === "neck"
        ? 0.35
        : layer.kind === "shoulderL" || layer.kind === "shoulderR"
          ? 0.28
          : layer.kind === "armL" || layer.kind === "armR"
            ? 0.45
            : layer.kind === "handL" || layer.kind === "handR"
              ? 0.62
              : layer.kind === "eyeL" || layer.kind === "eyeR"
                ? 0.9
                : layer.kind === "hair"
                  ? 1.25
                  : 1;

  const yKeys: { frame: number; value: number; interp: Interp }[] = [];
  const rotKeys: { frame: number; value: number; interp: Interp }[] = [];
  const tiltKeys: { frame: number; value: number; interp: Interp }[] = [];
  const xKeys: { frame: number; value: number; interp: Interp }[] = [];

  for (let f = 0; f <= doc.duration; f += beat) {
    const side = Math.floor(f / beat) % 2 === 0 ? 1 : -1;
    const end = Math.min(doc.duration, f + beat);
    yKeys.push(
      { frame: Math.min(doc.duration, f + delay), value: 0, interp: downInterp },
      { frame: Math.min(doc.duration, f + Math.round(beat * 0.28) + delay), value: 26 * amp * partAmp, interp: upInterp },
      { frame: end, value: 0, interp: "bezier" },
    );
    rotKeys.push(
      { frame: Math.min(doc.duration, f + delay), value: 0, interp: downInterp },
      { frame: Math.min(doc.duration, f + Math.round(beat * 0.3) + delay), value: side * 14 * amp * partAmp, interp: upInterp },
      { frame: end, value: 0, interp: "bezier" },
    );
    tiltKeys.push(
      { frame: Math.min(doc.duration, f + delay), value: 0, interp: "easeIn" },
      { frame: Math.min(doc.duration, f + Math.round(beat * 0.28) + delay), value: 12 * amp * partAmp, interp: "easeOut" },
      { frame: end, value: 0, interp: "bezier" },
    );
    if (preset === "aggressive" && layer.kind !== "neck") {
      xKeys.push(
        { frame: f, value: 0, interp: "linear" },
        { frame: Math.min(doc.duration, f + Math.round(beat * 0.2)), value: side * 8 * partAmp, interp: "linear" },
        { frame: end, value: 0, interp: "linear" },
      );
    }
  }

  return [
    ...addKeys(layer.id, "y", dedupe(yKeys)),
    ...addKeys(layer.id, "rot", dedupe(rotKeys)),
    ...addKeys(layer.id, "tilt", dedupe(tiltKeys)),
    ...addKeys(layer.id, "x", dedupe(xKeys)),
  ];
}

function dedupe(points: { frame: number; value: number; interp: Interp }[]) {
  const map = new Map<number, { frame: number; value: number; interp: Interp }>();
  for (const p of points) map.set(Math.max(0, Math.round(p.frame)), p);
  return [...map.values()].sort((a, b) => a.frame - b.frame);
}

export const BACKGROUNDS = [
  { id: "stage", value: "#07080c", label: "Palco" },
  { id: "panel", value: "#14161c", label: "Painel" },
  { id: "night", value: "#1a1030", label: "Noite" },
  { id: "sea", value: "#102033", label: "Mar" },
  { id: "paper", value: "#f2f3f5", label: "Claro" },
] as const;

export function timecode(frame: number, fps: number) {
  const f = Math.max(0, Math.floor(frame));
  const seconds = Math.floor(f / fps);
  const ff = f % fps;
  const mm = Math.floor(seconds / 60);
  const ss = seconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(mm)}:${pad(ss)}:${pad(ff)}`;
}
