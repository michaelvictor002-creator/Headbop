import { posedValue, type Doc, type Layer, type Part } from "@/lib/headbop/model";

export const SUGGESTED_PARENT: Partial<Record<Part, Part>> = {
  neck: "body",
  head: "neck",
  eyeL: "head",
  eyeR: "head",
  hair: "head",
  shoulderL: "body",
  shoulderR: "body",
  armL: "shoulderL",
  armR: "shoulderR",
  handL: "armL",
  handR: "armR",
};

/** Point on the parent box where this part should sit. Eyes and hair keep their offset. */
const FIT_SOCKET: Partial<Record<Part, { x: number; y: number }>> = {
  neck: { x: 0.5, y: 0.12 },
  head: { x: 0.5, y: 0.28 },
  shoulderL: { x: 0.16, y: 0.2 },
  shoulderR: { x: 0.84, y: 0.18 },
  armL: { x: 0.5, y: 0.92 },
  armR: { x: 0.5, y: 0.92 },
  handL: { x: 0.5, y: 0.98 },
  handR: { x: 0.5, y: 0.98 },
};

export interface WorldPose {
  x: number;
  y: number;
  rot: number;
  scale: number;
  scaleY: number;
  tilt: number;
}

export interface LinkSuggestion {
  childId: string;
  parentId: string;
  childName: string;
  parentName: string;
  linked: boolean;
}

export function wouldCycle(layers: Layer[], childId: string, parentId: string) {
  let id: string | null = parentId;
  const seen = new Set<string>();
  while (id) {
    if (id === childId || seen.has(id)) return true;
    seen.add(id);
    id = layers.find((layer) => layer.id === id)?.parentId ?? null;
  }
  return false;
}

function musicLocalY(layer: Layer, bass: number, amount: number, parented: boolean) {
  if (amount <= 0 || bass <= 0) return 0;
  if (layer.kind === "head") return bass * amount * 34;
  if (layer.kind === "hair") return bass * amount * (parented ? 16 : 48);
  if (layer.kind === "eyeL" || layer.kind === "eyeR") return parented ? 0 : bass * amount * 34;
  return 0;
}

export function solveWorld(
  doc: Doc,
  frame: number,
  bass = 0,
  smooth?: Record<string, Record<string, number>>,
) {
  const map = new Map<string, WorldPose>();
  const byId = new Map(doc.layers.map((layer) => [layer.id, layer]));
  const visiting = new Set<string>();

  function walk(layer: Layer): WorldPose {
    const cached = map.get(layer.id);
    if (cached) return cached;
    if (visiting.has(layer.id)) {
      const broken = { x: layer.home.x, y: layer.home.y, rot: 0, scale: 1, scaleY: 1, tilt: 0 };
      map.set(layer.id, broken);
      return broken;
    }
    visiting.add(layer.id);
    let x = posedValue(layer, "x", frame, doc.intensity);
    let y = posedValue(layer, "y", frame, doc.intensity);
    let rot = posedValue(layer, "rot", frame, doc.intensity);
    let tilt = posedValue(layer, "tilt", frame, doc.intensity);
    let scale = posedValue(layer, "scale", frame, doc.intensity);
    let scaleY = posedValue(layer, "scaleY", frame, doc.intensity);
    if (smooth) {
      const bag = smooth[layer.id] ?? { x, y, rot, tilt, scale, scaleY };
      const k = doc.smoothing <= 0 ? 1 : 1 - doc.smoothing;
      bag.x += (x - bag.x) * k;
      bag.y += (y - bag.y) * k;
      bag.rot += (rot - bag.rot) * k;
      bag.tilt += (tilt - bag.tilt) * k;
      bag.scale += (scale - bag.scale) * k;
      bag.scaleY = (bag.scaleY ?? scaleY) + (scaleY - (bag.scaleY ?? scaleY)) * k;
      smooth[layer.id] = bag;
      x = bag.x;
      y = bag.y;
      rot = bag.rot;
      tilt = bag.tilt;
      scale = bag.scale;
      scaleY = bag.scaleY;
    }
    const parent = layer.parentId ? byId.get(layer.parentId) : undefined;
    const music = musicLocalY(layer, bass, doc.musicAmount, Boolean(parent));
    let pose: WorldPose;
    if (!parent) {
      pose = { x: layer.home.x + x, y: layer.home.y + y + music, rot, scale, scaleY, tilt };
    } else {
      const parentPose = walk(parent);
      const ox = (layer.home.x - parent.home.x + x) * parentPose.scale;
      const oy = (layer.home.y - parent.home.y + y + music) * parentPose.scaleY;
      const rad = (parentPose.rot * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      pose = {
        x: parentPose.x + ox * cos - oy * sin,
        y: parentPose.y + ox * sin + oy * cos,
        rot: parentPose.rot + rot,
        scale: parentPose.scale * scale,
        scaleY: parentPose.scaleY * scaleY,
        tilt,
      };
    }
    map.set(layer.id, pose);
    visiting.delete(layer.id);
    return pose;
  }

  for (const layer of doc.layers) walk(layer);
  return map;
}

export function worldDeltaToLocal(parent: WorldPose | undefined, dx: number, dy: number) {
  if (!parent) return { x: dx, y: dy };
  const rad = (-parent.rot * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const scale = parent.scale || 1;
  return { x: (dx * cos - dy * sin) / scale, y: (dx * sin + dy * cos) / scale };
}

export function pointInLayer(px: number, py: number, layer: Layer, pose: WorldPose, pad = 12) {
  const dx = px - pose.x;
  const dy = py - pose.y;
  const rad = (-pose.rot * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const scale = pose.scale || 1;
  const scaleY = pose.scaleY || scale;
  const lx = (dx * cos - dy * sin) / scale + layer.anchor.x * layer.size.w;
  const ly = (dx * sin + dy * cos) / scaleY + layer.anchor.y * layer.size.h;
  return lx >= -pad && ly >= -pad && lx <= layer.size.w + pad && ly <= layer.size.h + pad;
}

export function suggestions(doc: Doc): LinkSuggestion[] {
  const out: LinkSuggestion[] = [];
  for (const child of doc.layers) {
    const parentKind = SUGGESTED_PARENT[child.kind];
    if (!parentKind) continue;
    const parent = doc.layers.find((layer) => layer.kind === parentKind && layer.id !== child.id);
    if (!parent) continue;
    out.push({
      childId: child.id,
      parentId: parent.id,
      childName: child.name,
      parentName: parent.name,
      linked: child.parentId === parent.id,
    });
  }
  return out;
}

export function fittedHome(child: Layer, parent: Layer) {
  const socket = FIT_SOCKET[child.kind];
  if (!socket) return null;
  return {
    x: parent.home.x + (socket.x - parent.anchor.x) * parent.size.w,
    y: parent.home.y + (socket.y - parent.anchor.y) * parent.size.h,
  };
}

function depthOf(layer: Layer, layers: Layer[]) {
  let depth = 0;
  let id = layer.parentId;
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    seen.add(id);
    depth += 1;
    id = layers.find((item) => item.id === id)?.parentId ?? null;
  }
  return depth;
}

function nudge(layers: Layer[], id: string, dx: number, dy: number) {
  for (const layer of layers) {
    if (layer.parentId !== id) continue;
    layer.home = { x: layer.home.x + dx, y: layer.home.y + dy };
    nudge(layers, layer.id, dx, dy);
  }
}

export function fitLayers(layers: Layer[], onlyId?: string) {
  const next = layers.map((layer) => ({ ...layer, home: { ...layer.home } }));
  const ordered = [...next].sort((a, b) => depthOf(a, next) - depthOf(b, next));
  let changed = 0;
  for (const child of ordered) {
    if (onlyId && child.id !== onlyId) continue;
    if (!child.parentId) continue;
    const parent = next.find((layer) => layer.id === child.parentId);
    if (!parent) continue;
    const home = fittedHome(child, parent);
    if (!home) continue;
    const dx = home.x - child.home.x;
    const dy = home.y - child.home.y;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    child.home = home;
    nudge(next, child.id, dx, dy);
    changed += 1;
  }
  return { layers: next, changed };
}
