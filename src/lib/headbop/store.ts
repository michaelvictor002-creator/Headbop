import { create } from "zustand";
import {
  createDoc,
  groupOf,
  isDemoProject,
  nextImageName,
  normalizeDoc,
  posedValue,
  presetKeys,
  uid,
  type Doc,
  type DockTab,
  type GroupId,
  type Interp,
  type Keyframe,
  type Layer,
  type PresetId,
  type PropKey,
  type Tool,
  type ViewState,
} from "@/lib/headbop/model";
import { fitLayers, suggestions, wouldCycle } from "@/lib/headbop/rig";

const STORAGE = "headbop-studio-v1";

interface PersistShape {
  doc: Doc;
  view: ViewState;
}

export interface EditorState {
  doc: Doc;
  frame: number;
  playing: boolean;
  tool: Tool;
  tab: DockTab;
  activeProp: PropKey;
  selectedLayerId: string;
  selectedKfId: string | null;
  openGroups: Record<GroupId, boolean>;
  clipboard: Keyframe[] | null;
  ppf: number;
  view: ViewState;
  panel: "none" | "settings" | "export" | "connect";
  showJoints: boolean;
  pendingDeleteId: string | null;
  status: string;
  past: Doc[];
  future: Doc[];
  gesture: boolean;
  setFrame: (frame: number) => void;
  togglePlay: () => void;
  setPlaying: (playing: boolean) => void;
  step: (dir: number) => void;
  setTool: (tool: Tool) => void;
  setTab: (tab: DockTab) => void;
  setActiveProp: (prop: PropKey) => void;
  selectLayer: (id: string) => void;
  selectKf: (id: string | null) => void;
  begin: () => void;
  end: () => void;
  setValue: (layerId: string, prop: PropKey, value: number) => void;
  setAnchor: (layerId: string, x: number, y: number) => void;
  toggleVisible: (layerId: string) => void;
  toggleLock: (layerId: string) => void;
  renameLayer: (layerId: string, name: string) => void;
  toggleGroup: (group: GroupId) => void;
  duplicateLayer: (layerId: string) => void;
  askDelete: (layerId: string) => void;
  cancelDelete: () => void;
  deleteLayer: () => void;
  setParent: (childId: string, parentId: string | null) => void;
  applySuggestions: () => void;
  autoFit: (layerId?: string) => void;
  setShowJoints: (show: boolean) => void;
  copyKeyframes: () => void;
  pasteKeyframes: () => void;
  setImage: (layerId: string, image: string | null) => void;
  addImage: (layerId: string, src: string) => void;
  replaceImage: (layerId: string, src: string) => void;
  removeImage: (layerId: string) => void;
  selectImage: (layerId: string, imageId: string) => void;
  importImageLayer: (src: string, width: number, height: number) => void;
  reorderLayer: (dragId: string, overId: string) => void;
  addKeyframe: () => void;
  deleteKeyframe: (id?: string) => void;
  moveKeyframe: (id: string, frame: number) => void;
  setKeyframeValue: (id: string, value: number) => void;
  setInterp: (interp: Interp) => void;
  applyPreset: (preset: PresetId) => void;
  updateDoc: (patch: Partial<Doc>) => void;
  patchDoc: (patch: Partial<Doc>) => void;
  setView: (patch: Partial<ViewState>) => void;
  resetView: () => void;
  setPpf: (ppf: number) => void;
  markKeyframe: (layerId: string, prop: PropKey) => void;
  clearKeyframeAt: (layerId: string, prop: PropKey) => void;
  setPanel: (panel: EditorState["panel"]) => void;
  undo: () => void;
  redo: () => void;
  save: () => void;
  loadSaved: () => void;
  importDoc: (doc: Doc) => void;
  flash: (status: string) => void;
}

const view0 = (): ViewState => ({ zoom: 1, panX: 0, panY: 0, rot: 0 });

function clone(doc: Doc): Doc {
  return structuredClone(doc);
}

function pushPast(past: Doc[], doc: Doc) {
  return [...past, clone(doc)].slice(-25);
}

function clampAnchor(prop: PropKey, value: number) {
  return prop === "anchorX" || prop === "anchorY" ? Math.min(1, Math.max(0, value)) : value;
}

function withRestAnchor(layer: Layer): Layer {
  return {
    ...layer,
    anchor: {
      x: Math.min(1, Math.max(0, layer.base.anchorX ?? layer.anchor.x)),
      y: Math.min(1, Math.max(0, layer.base.anchorY ?? layer.anchor.y)),
    },
  };
}

function applyProp(layer: Layer, prop: PropKey, value: number, frame: number): Layer {
  const next = clampAnchor(prop, value);
  const existing = layer.keyframes.find((k) => k.prop === prop && k.frame === frame);
  if (existing) {
    return {
      ...layer,
      keyframes: layer.keyframes.map((k) => (k.id === existing.id ? { ...k, value: next } : k)),
    };
  }
  const has = layer.keyframes.some((k) => k.prop === prop);
  if (!has) return withRestAnchor({ ...layer, base: { ...layer.base, [prop]: next } });
  const current = posedValue(layer, prop, frame, 1);
  const delta = next - current;
  if (Math.abs(delta) < 0.0001) return layer;
  return withRestAnchor({
    ...layer,
    base: { ...layer.base, [prop]: clampAnchor(prop, (layer.base[prop] ?? 0) + delta) },
    keyframes: layer.keyframes.map((k) => (k.prop === prop ? { ...k, value: clampAnchor(prop, k.value + delta) } : k)),
  });
}

const boot = normalizeDoc(createDoc());

export const useEditor = create<EditorState>((set, get) => ({
  doc: boot,
  frame: 0,
  playing: false,
  tool: "move",
  tab: "pose",
  activeProp: "rot",
  selectedLayerId: boot.layers[0]?.id ?? "",
  selectedKfId: null,
  openGroups: { head: true, torso: false, hair: false },
  clipboard: null,
  ppf: 14,
  view: view0(),
  panel: "none",
  showJoints: false,
  pendingDeleteId: null,
  status: "",
  past: [],
  future: [],
  gesture: false,

  setFrame: (frame) => {
    const { doc } = get();
    const next = Math.max(0, Math.min(doc.duration, frame));
    set({ frame: next });
  },
  togglePlay: () => set((s) => ({ playing: !s.playing })),
  setPlaying: (playing) => set({ playing }),
  step: (dir) => {
    const { doc, frame, playing } = get();
    if (playing) set({ playing: false });
    const next = frame + dir;
    if (next > doc.duration) get().setFrame(doc.loop ? 0 : doc.duration);
    else if (next < 0) get().setFrame(doc.loop ? doc.duration : 0);
    else get().setFrame(next);
  },
  setTool: (tool) => set({ tool, tab: tool === "key" ? "keys" : get().tab }),
  setTab: (tab) => set({ tab }),
  setActiveProp: (activeProp) => set({ activeProp }),
  selectLayer: (selectedLayerId) => {
    const layer = get().doc.layers.find((l) => l.id === selectedLayerId);
    const group = layer ? (layer.group ?? groupOf(layer.kind)) : null;
    set({
      selectedLayerId,
      selectedKfId: null,
      openGroups: group ? { ...get().openGroups, [group]: true } : get().openGroups,
    });
  },
  selectKf: (selectedKfId) => set({ selectedKfId }),
  begin: () => {
    const s = get();
    if (s.gesture) return;
    set({ gesture: true, past: pushPast(s.past, s.doc), future: [] });
  },
  end: () => set({ gesture: false }),
  setValue: (layerId, prop, value) => {
    const s = get();
    const frame = Math.round(s.frame);
    set({
      doc: {
        ...s.doc,
        layers: s.doc.layers.map((layer) => (layer.id === layerId && !layer.locked ? applyProp(layer, prop, value, frame) : layer)),
      },
    });
  },
  setAnchor: (layerId, x, y) => {
    const s = get();
    const frame = Math.round(s.frame);
    set({
      doc: {
        ...s.doc,
        layers: s.doc.layers.map((layer) => {
          if (layer.id !== layerId || layer.locked) return layer;
          return applyProp(applyProp(layer, "anchorX", x, frame), "anchorY", y, frame);
        }),
      },
    });
  },
  toggleVisible: (layerId) => {
    const s = get();
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      doc: {
        ...s.doc,
        layers: s.doc.layers.map((layer) => (layer.id === layerId ? { ...layer, visible: !layer.visible } : layer)),
      },
    });
  },
  toggleLock: (layerId) => {
    const s = get();
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      doc: {
        ...s.doc,
        layers: s.doc.layers.map((layer) => (layer.id === layerId ? { ...layer, locked: !layer.locked } : layer)),
      },
    });
  },
  renameLayer: (layerId, name) => {
    const clean = name.trim().slice(0, 28);
    if (!clean) return;
    const s = get();
    const current = s.doc.layers.find((layer) => layer.id === layerId);
    if (!current || current.name === clean) return;
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      doc: {
        ...s.doc,
        layers: s.doc.layers.map((layer) => (layer.id === layerId ? { ...layer, name: clean } : layer)),
      },
    });
  },
  toggleGroup: (group) => set({ openGroups: { ...get().openGroups, [group]: !get().openGroups[group] } }),
  duplicateLayer: (layerId) => {
    const s = get();
    const layer = s.doc.layers.find((item) => item.id === layerId);
    if (!layer) return;
    const copyImages = (layer.images ?? []).map((img) => ({ ...img, id: uid("img") }));
    const activeIndex = Math.max(
      0,
      (layer.images ?? []).findIndex((img) => img.id === layer.activeImageId),
    );
    const copy = {
      ...structuredClone(layer),
      id: uid("dup"),
      name: `${layer.name} cópia`.slice(0, 28),
      home: { x: layer.home.x + 18, y: layer.home.y + 18 },
      locked: false,
      images: copyImages,
      activeImageId: copyImages[activeIndex]?.id ?? copyImages[0]?.id ?? null,
      image: copyImages[activeIndex]?.src ?? copyImages[0]?.src ?? null,
      keyframes: layer.keyframes.map((key) => ({ ...key, id: uid("k") })),
    };
    const index = s.doc.layers.findIndex((item) => item.id === layerId);
    const layers = [...s.doc.layers];
    layers.splice(index + 1, 0, copy);
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      selectedLayerId: copy.id,
      selectedKfId: null,
      openGroups: { ...s.openGroups, [copy.group]: true },
      doc: { ...s.doc, layers },
    });
    get().flash("Camada duplicada");
  },
  askDelete: (layerId) => {
    if (!get().doc.layers.some((layer) => layer.id === layerId)) return;
    set({ pendingDeleteId: layerId });
  },
  cancelDelete: () => set({ pendingDeleteId: null }),
  deleteLayer: () => {
    const s = get();
    const id = s.pendingDeleteId;
    const layer = s.doc.layers.find((item) => item.id === id);
    if (!id || !layer) {
      set({ pendingDeleteId: null });
      return;
    }
    const layers = s.doc.layers
      .filter((item) => item.id !== id)
      .map((item) => (item.parentId === id ? { ...item, parentId: layer.parentId } : item));
    const selectedLayerId = s.selectedLayerId === id ? (layers[layers.length - 1]?.id ?? "") : s.selectedLayerId;
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      pendingDeleteId: null,
      selectedLayerId,
      selectedKfId: null,
      doc: { ...s.doc, layers },
    });
    get().flash(`Camada ${layer.name} excluída`);
  },
  setParent: (childId, parentId) => {
    const s = get();
    if (parentId === childId) return;
    if (parentId && wouldCycle(s.doc.layers, childId, parentId)) {
      get().flash("Essa ligação fecha um ciclo");
      return;
    }
    const child = s.doc.layers.find((item) => item.id === childId);
    if (!child || child.parentId === parentId) return;
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      doc: {
        ...s.doc,
        layers: s.doc.layers.map((item) => (item.id === childId ? { ...item, parentId } : item)),
      },
    });
    get().flash(parentId ? "Partes conectadas" : "Conexão removida");
  },
  applySuggestions: () => {
    const s = get();
    const layers = s.doc.layers.map((layer) => ({ ...layer }));
    let changed = 0;
    for (const link of suggestions({ ...s.doc, layers })) {
      if (wouldCycle(layers, link.childId, link.parentId)) continue;
      const child = layers.find((item) => item.id === link.childId);
      if (!child || child.parentId === link.parentId) continue;
      child.parentId = link.parentId;
      changed += 1;
    }
    if (!changed) {
      get().flash("As sugestões já estão aplicadas");
      return;
    }
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      showJoints: true,
      doc: { ...s.doc, layers },
    });
    get().flash("Conexões aplicadas");
  },
  autoFit: (layerId) => {
    const s = get();
    if (layerId) {
      const layer = s.doc.layers.find((item) => item.id === layerId);
      if (!layer?.parentId) {
        get().flash("Conecte a parte antes de encaixar");
        return;
      }
    }
    const fitted = fitLayers(s.doc.layers, layerId);
    if (!fitted.changed) {
      get().flash("Esta parte já guarda o encaixe. Ajuste a âncora se quiser.");
      return;
    }
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      doc: { ...s.doc, layers: fitted.layers },
    });
    get().flash(layerId ? "Encaixe atualizado" : "Encaixes atualizados");
  },
  setShowJoints: (showJoints) => set({ showJoints }),
  copyKeyframes: () => {
    const s = get();
    const layer = s.doc.layers.find((l) => l.id === s.selectedLayerId);
    if (!layer) return;
    const picked = s.selectedKfId ? layer.keyframes.filter((k) => k.id === s.selectedKfId) : layer.keyframes;
    if (!picked.length) {
      get().flash("Nenhum keyframe para copiar");
      return;
    }
    set({ clipboard: picked.map((k) => ({ ...k })) });
    get().flash(picked.length === 1 ? "Keyframe copiado" : `${picked.length} keyframes copiados`);
  },
  pasteKeyframes: () => {
    const s = get();
    const clip = s.clipboard;
    const layer = s.doc.layers.find((l) => l.id === s.selectedLayerId);
    if (!clip?.length || !layer || layer.locked) {
      if (!clip?.length) get().flash("Nada para colar");
      return;
    }
    const origin = Math.min(...clip.map((k) => k.frame));
    const shift = Math.round(s.frame) - origin;
    const next = clip.map((k) => ({
      ...k,
      id: uid("k"),
      frame: Math.max(0, Math.min(s.doc.duration, k.frame + shift)),
    }));
    const stamp = new Set(next.map((k) => `${k.prop}:${k.frame}`));
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      selectedKfId: next[0]?.id ?? null,
      doc: {
        ...s.doc,
        layers: s.doc.layers.map((l) =>
          l.id === layer.id
            ? { ...l, keyframes: [...l.keyframes.filter((k) => !stamp.has(`${k.prop}:${k.frame}`)), ...next] }
            : l,
        ),
      },
    });
    get().flash("Keyframes colados nesta camada");
  },
  setImage: (layerId, image) => {
    if (image) get().addImage(layerId, image);
    else get().removeImage(layerId);
  },
  addImage: (layerId, src) => {
    const s = get();
    const layer = s.doc.layers.find((item) => item.id === layerId);
    if (!layer) {
      get().flash("Selecione uma camada antes de importar");
      return;
    }
    if (layer.locked) {
      get().flash("Camada travada");
      return;
    }
    const item = { id: uid("img"), src };
    const images = [...(layer.images ?? []), item];
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      doc: {
        ...s.doc,
        layers: s.doc.layers.map((entry) =>
          entry.id === layerId ? { ...entry, images, activeImageId: item.id, image: src } : entry,
        ),
      },
    });
    get().flash("Imagem em " + layer.name);
  },
  replaceImage: (layerId, src) => {
    const s = get();
    const layer = s.doc.layers.find((item) => item.id === layerId);
    if (!layer) {
      get().flash("Selecione uma camada antes de importar");
      return;
    }
    if (layer.locked) {
      get().flash("Camada travada");
      return;
    }
    const images = layer.images ?? [];
    if (!images.length) {
      get().addImage(layerId, src);
      return;
    }
    const active = images.find((item) => item.id === layer.activeImageId) ?? images[images.length - 1];
    const next = images.map((item) => (item.id === active.id ? { ...item, src } : item));
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      doc: {
        ...s.doc,
        layers: s.doc.layers.map((entry) =>
          entry.id === layerId ? { ...entry, images: next, activeImageId: active.id, image: src } : entry,
        ),
      },
    });
    get().flash(`Imagem substituída em ${layer.name}`);
  },
  removeImage: (layerId) => {
    const s = get();
    const layer = s.doc.layers.find((item) => item.id === layerId);
    if (!layer) return;
    const images = layer.images?.length ? layer.images : [];
    if (!images.length) {
      get().flash("Não há imagem nesta camada");
      return;
    }
    const active = images.some((item) => item.id === layer.activeImageId) ? layer.activeImageId : images[0].id;
    const next = images.filter((item) => item.id !== active);
    const activeImageId = next[0]?.id ?? null;
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      doc: {
        ...s.doc,
        layers: s.doc.layers.map((entry) =>
          entry.id === layerId
            ? { ...entry, images: next, activeImageId, image: next.find((item) => item.id === activeImageId)?.src ?? null }
            : entry,
        ),
      },
    });
    get().flash("Imagem removida");
  },
  selectImage: (layerId, imageId) => {
    const layer = get().doc.layers.find((item) => item.id === layerId);
    const image = layer?.images?.find((item) => item.id === imageId);
    if (!layer || !image) return;
    set({
      doc: {
        ...get().doc,
        layers: get().doc.layers.map((entry) =>
          entry.id === layerId ? { ...entry, activeImageId: image.id, image: image.src } : entry,
        ),
      },
    });
  },
  importImageLayer: (src, width, height) => {
    const s = get();
    const max = 210;
    const scale = Math.min(1, max / Math.max(width, height, 1));
    const size = { w: Math.max(24, Math.round(width * scale)), h: Math.max(24, Math.round(height * scale)) };
    const id = uid("layer");
    const imageId = uid("img");
    const colors = ["#4d8dff", "#8a6bff", "#39e7ff", "#d15b6c", "#8d93a1"];
    const layer: Layer = {
      id,
      name: nextImageName(s.doc.layers),
      kind: "custom",
      group: "head",
      color: colors[s.doc.layers.length % colors.length],
      visible: true,
      locked: false,
      anchor: { x: 0.5, y: 0.5 },
      home: { x: 0, y: 0 },
      size,
      base: { x: 0, y: 0, rot: 0, tilt: 0, scale: 1, scaleY: 1, anchorX: 0.5, anchorY: 0.5 },
      keyframes: [],
      image: src,
      images: [{ id: imageId, src }],
      activeImageId: imageId,
      parentId: null,
    };
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      selectedLayerId: id,
      selectedKfId: null,
      doc: { ...s.doc, layers: [...s.doc.layers, layer] },
    });
    get().flash(`${layer.name} adicionada`);
  },
  reorderLayer: (dragId, overId) => {
    if (!dragId || dragId === overId) return;
    const s = get();
    const display = [...s.doc.layers].reverse();
    const from = display.findIndex((layer) => layer.id === dragId);
    const to = display.findIndex((layer) => layer.id === overId);
    if (from < 0 || to < 0) return;
    const next = [...display];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      doc: { ...s.doc, layers: next.reverse() },
    });
  },
  addKeyframe: () => {
    const s = get();
    if (!s.selectedLayerId) {
      get().flash("Selecione uma camada");
      return;
    }
    get().markKeyframe(s.selectedLayerId, s.activeProp);
  },
  markKeyframe: (layerId, prop) => {
    const s = get();
    const layer = s.doc.layers.find((l) => l.id === layerId);
    if (!layer || layer.locked) {
      get().flash(layer?.locked ? "Camada travada" : "Selecione uma camada");
      return;
    }
    const frame = Math.round(s.frame);
    const value = posedValue(layer, prop, frame, 1);
    const existing = layer.keyframes.find((k) => k.prop === prop && k.frame === frame);
    const id = existing?.id ?? uid("k");
    const keyframes = existing
      ? layer.keyframes.map((k) => (k.id === existing.id ? { ...k, value } : k))
      : [...layer.keyframes, { id, frame, prop, value, interp: "bezier" as const }];
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      selectedLayerId: layer.id,
      selectedKfId: id,
      activeProp: prop,
      doc: {
        ...s.doc,
        layers: s.doc.layers.map((l) => (l.id === layer.id ? { ...l, keyframes } : l)),
      },
    });
  },
  clearKeyframeAt: (layerId, prop) => {
    const s = get();
    const frame = Math.round(s.frame);
    const layer = s.doc.layers.find((l) => l.id === layerId);
    const hit = layer?.keyframes.find((k) => k.prop === prop && k.frame === frame);
    if (!hit) return;
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      selectedKfId: s.selectedKfId === hit.id ? null : s.selectedKfId,
      doc: {
        ...s.doc,
        layers: s.doc.layers.map((l) =>
          l.id === layerId ? { ...l, keyframes: l.keyframes.filter((k) => k.id !== hit.id) } : l,
        ),
      },
    });
    get().flash("Keyframe removido");
  },
  deleteKeyframe: (id) => {
    const s = get();
    const kfId = id ?? s.selectedKfId;
    if (!kfId) return;
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      selectedKfId: s.selectedKfId === kfId ? null : s.selectedKfId,
      doc: {
        ...s.doc,
        layers: s.doc.layers.map((l) => ({ ...l, keyframes: l.keyframes.filter((k) => k.id !== kfId) })),
      },
    });
  },
  moveKeyframe: (id, frame) => {
    const duration = get().doc.duration;
    const next = Math.max(0, Math.min(duration, Math.round(frame)));
    set({
      doc: {
        ...get().doc,
        layers: get().doc.layers.map((l) => {
          const moved = l.keyframes.find((k) => k.id === id);
          if (!moved) return l;
          return {
            ...l,
            keyframes: l.keyframes
              .filter((k) => k.id === id || !(k.prop === moved.prop && k.frame === next))
              .map((k) => (k.id === id ? { ...k, frame: next } : k)),
          };
        }),
      },
    });
  },
  setKeyframeValue: (id, value) => {
    set({
      doc: {
        ...get().doc,
        layers: get().doc.layers.map((l) => ({
          ...l,
          keyframes: l.keyframes.map((k) => (k.id === id ? { ...k, value } : k)),
        })),
      },
    });
  },
  setInterp: (interp) => {
    const id = get().selectedKfId;
    if (!id) return;
    const s = get();
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      doc: {
        ...s.doc,
        layers: s.doc.layers.map((l) => ({
          ...l,
          keyframes: l.keyframes.map((k) => (k.id === id ? { ...k, interp } : k)),
        })),
      },
    });
  },
  applyPreset: (preset) => {
    const s = get();
    if (!s.doc.layers.length) {
      get().flash("Importe uma imagem antes de aplicar um preset");
      return;
    }
    const musicAmount = preset === "music" ? 0.9 : preset === "loop" ? s.doc.musicAmount : 0;
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      playing: false,
      frame: 0,
      doc: {
        ...s.doc,
        loop: true,
        musicAmount,
        intensity: preset === "aggressive" ? 1.15 : 1,
        speed: preset === "fast" ? 1.25 : preset === "soft" ? 0.9 : 1,
        layers: s.doc.layers.map((layer) => ({
          ...layer,
          keyframes: presetKeys(s.doc, preset, layer),
        })),
      },
    });
    get().flash(
      preset === "music"
        ? "Headbop no ritmo. Carregue uma música na aba Presets."
        : "Predefinição aplicada na timeline",
    );
  },
  updateDoc: (patch) => {
    const s = get();
    const doc = { ...s.doc, ...patch };
    if (patch.duration != null) {
      doc.duration = Math.max(12, Math.round(patch.duration));
      doc.layers = doc.layers.map((l) => ({
        ...l,
        keyframes: l.keyframes.filter((k) => k.frame <= doc.duration),
      }));
    }
    set({
      past: s.gesture ? s.past : pushPast(s.past, s.doc),
      future: s.gesture ? s.future : [],
      doc,
      frame: Math.min(s.frame, doc.duration),
    });
  },
  patchDoc: (patch) => set({ doc: { ...get().doc, ...patch } }),
  setView: (patch) => set({ view: { ...get().view, ...patch } }),
  resetView: () => set({ view: view0() }),
  setPpf: (ppf) => set({ ppf: Math.max(6, Math.min(32, ppf)) }),
  setPanel: (panel) => set({ panel }),
  undo: () => {
    const s = get();
    const prev = s.past[s.past.length - 1];
    if (!prev) return;
    set({
      doc: prev,
      past: s.past.slice(0, -1),
      future: [clone(s.doc), ...s.future].slice(0, 25),
      frame: Math.min(s.frame, prev.duration),
    });
  },
  redo: () => {
    const s = get();
    const next = s.future[0];
    if (!next) return;
    set({
      doc: next,
      future: s.future.slice(1),
      past: pushPast(s.past, s.doc),
      frame: Math.min(s.frame, next.duration),
    });
  },
  save: () => {
    const { doc, view } = get();
    try {
      const payload: PersistShape = { doc, view };
      localStorage.setItem(STORAGE, JSON.stringify(payload));
      get().flash("Projeto salvo neste aparelho");
    } catch {
      get().flash("Não coube no armazenamento. Exporte o JSON.");
    }
  },
  loadSaved: () => {
    try {
      const raw = localStorage.getItem(STORAGE);
      if (!raw) {
        const doc = get().doc;
        set({ selectedLayerId: doc.layers[0]?.id ?? "" });
        return;
      }
      const parsed = JSON.parse(raw) as PersistShape;
      if (!parsed?.doc?.layers) return;
      if (isDemoProject(parsed.doc)) {
        set({ doc: createDoc(), view: parsed.view ?? view0(), selectedLayerId: "", frame: 0, playing: false });
        return;
      }
      const doc = normalizeDoc(parsed.doc);
      set({
        doc,
        view: parsed.view ?? view0(),
        selectedLayerId: doc.layers[0]?.id ?? "",
        frame: 0,
      });
    } catch {
      set({ doc: get().doc.layers.length ? get().doc : createDoc(), selectedLayerId: get().doc.layers[0]?.id ?? "" });
    }
  },
  importDoc: (doc) => {
    if (!doc?.layers?.length) return;
    const next = normalizeDoc(doc);
    const s = get();
    set({
      past: pushPast(s.past, s.doc),
      future: [],
      doc: next,
      frame: 0,
      playing: false,
      selectedLayerId: next.layers[0]?.id ?? "",
    });
    get().flash("Projeto aberto");
  },
  flash: (status) => {
    set({ status });
    window.setTimeout(() => {
      if (get().status === status) set({ status: "" });
    }, 2200);
  },
}));

export function selectedLayer(doc: Doc, id: string) {
  return doc.layers.find((l) => l.id === id);
}
