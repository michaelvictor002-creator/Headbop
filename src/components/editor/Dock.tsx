import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { CopyPlus, Crosshair, Diamond, Eye, EyeOff, ImagePlus, Link2, Lock, LockOpen, MousePointer2, Move, Music, RotateCw, Scaling, Trash2, X } from "lucide-react";
import { PROPS, posedValue, timecode, type Doc, type Interp, type Layer, type PresetId, type PropKey, type Tool } from "@/lib/headbop/model";
import { suggestions, wouldCycle } from "@/lib/headbop/rig";
import { fileToImage } from "@/lib/headbop/image";
import { selectedLayer, useEditor } from "@/lib/headbop/store";
import { attachMusic, playback } from "@/components/editor/PreviewStage";

const tools: { id: Tool; label: string; icon: typeof Move }[] = [
  { id: "select", label: "Seleção", icon: MousePointer2 },
  { id: "move", label: "Mover", icon: Move },
  { id: "rotate", label: "Rotação", icon: RotateCw },
  { id: "scale", label: "Escala", icon: Scaling },
  { id: "anchor", label: "Âncora", icon: Crosshair },
  { id: "key", label: "Keyframe", icon: Diamond },
];

const presets: { id: PresetId; title: string; detail: string }[] = [
  { id: "soft", title: "Suave", detail: "Bob curto e macio" },
  { id: "fast", title: "Rápido", detail: "Batida seca" },
  { id: "anime", title: "Anime", detail: "Exagero e antecipação" },
  { id: "aggressive", title: "Agressivo", detail: "Headbang com shake" },
  { id: "loop", title: "Loop", detail: "Ciclo contínuo" },
  { id: "music", title: "Na música", detail: "Graves empurram a cabeça" },
];

const interps: { id: Interp; label: string }[] = [
  { id: "linear", label: "Linear" },
  { id: "easeIn", label: "Ease In" },
  { id: "easeOut", label: "Ease Out" },
  { id: "bezier", label: "Bezier" },
];

function curvePath(mode: Interp) {
  const pts: string[] = [];
  for (let i = 0; i <= 16; i += 1) {
    const t = i / 16;
    const y =
      mode === "easeIn" ? t * t : mode === "easeOut" ? 1 - (1 - t) * (1 - t) : mode === "bezier" ? t * t * (3 - 2 * t) : t;
    pts.push(`${8 + t * 120},${36 - y * 26}`);
  }
  return pts.join(" ");
}

function LayerTitle({ layer }: { layer: Layer }) {
  const [draft, setDraft] = useState(layer.name);
  const skip = useRef(false);
  useEffect(() => {
    setDraft(layer.name);
  }, [layer.id, layer.name]);
  return (
    <input
      className="layer-rename"
      aria-label="Nome da camada"
      value={draft}
      onChange={(e) => setDraft(e.target.value.slice(0, 28))}
      onBlur={() => {
        if (skip.current) {
          skip.current = false;
          setDraft(layer.name);
          return;
        }
        useEditor.getState().renameLayer(layer.id, draft);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          skip.current = true;
          setDraft(layer.name);
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

const ANCHORS = [
  { x: 0, y: 0, label: "Canto superior esquerdo" },
  { x: 0.5, y: 0, label: "Topo" },
  { x: 1, y: 0, label: "Canto superior direito" },
  { x: 0, y: 0.5, label: "Esquerda" },
  { x: 0.5, y: 0.5, label: "Centro" },
  { x: 1, y: 0.5, label: "Direita" },
  { x: 0, y: 1, label: "Canto inferior esquerdo" },
  { x: 0.5, y: 1, label: "Base" },
  { x: 1, y: 1, label: "Canto inferior direito" },
];

function nudge(layer: Layer, frame: number, prop: PropKey, delta: number) {
  const spec = PROPS.find((item) => item.key === prop)!;
  const next = Math.min(spec.max, Math.max(spec.min, posedValue(layer, prop, frame, 1) + delta));
  const state = useEditor.getState();
  state.begin();
  state.setActiveProp(prop);
  state.setValue(layer.id, prop, next);
  state.end();
}

function PropField({
  layer,
  frame,
  prop,
  label,
  onValue,
}: {
  layer: Layer;
  frame: number;
  prop: PropKey;
  label: string;
  onValue?: (value: number) => void;
}) {
  const spec = PROPS.find((item) => item.key === prop)!;
  const value = posedValue(layer, prop, frame, 1);
  const shown = spec.step < 1 ? value.toFixed(2) : String(Math.round(value));
  const keyed = layer.keyframes.some((k) => k.prop === prop && k.frame === Math.round(frame));
  const hold = useRef<number | null>(null);
  const held = useRef(false);
  const [draft, setDraft] = useState<string | null>(null);
  function commit(next: number) {
    if (Number.isNaN(next)) return;
    if (onValue) onValue(next);
    else {
      const state = useEditor.getState();
      state.setActiveProp(prop);
      state.setValue(layer.id, prop, next);
    }
  }
  function clearHold() {
    if (hold.current != null) {
      window.clearTimeout(hold.current);
      hold.current = null;
    }
  }
  return (
    <div className="field">
      <span>{label}</span>
      <button
        type="button"
        className={keyed ? "kf-dot on" : "kf-dot"}
        aria-label={keyed ? `Keyframe de ${label}. Segure para remover.` : `Marcar keyframe de ${label}`}
        aria-pressed={keyed}
        onPointerDown={(e) => {
          e.stopPropagation();
          held.current = false;
          clearHold();
          hold.current = window.setTimeout(() => {
            held.current = true;
            useEditor.getState().clearKeyframeAt(layer.id, prop);
          }, 480);
        }}
        onPointerUp={clearHold}
        onPointerCancel={clearHold}
        onPointerLeave={clearHold}
        onClick={(e) => {
          e.stopPropagation();
          if (held.current) {
            held.current = false;
            return;
          }
          useEditor.getState().markKeyframe(layer.id, prop);
        }}
      >
        <Diamond size={14} fill={keyed ? "currentColor" : "none"} />
      </button>
      <input
        type="range"
        min={spec.min}
        max={spec.max}
        step={spec.step}
        value={value}
        aria-label={label}
        onPointerDown={() => {
          useEditor.getState().begin();
          useEditor.getState().setActiveProp(prop);
        }}
        onPointerUp={() => useEditor.getState().end()}
        onChange={(e) => commit(Number(e.target.value))}
      />
      <input
        className="prop-num"
        type="number"
        inputMode="decimal"
        aria-label={`${label} valor`}
        min={spec.min}
        max={spec.max}
        step={spec.step}
        value={draft ?? shown}
        onFocus={(e) => {
          useEditor.getState().begin();
          setDraft(shown);
          e.currentTarget.scrollIntoView({ block: "nearest" });
        }}
        onBlur={() => {
          setDraft(null);
          useEditor.getState().end();
        }}
        onChange={(e) => {
          setDraft(e.target.value);
          if (e.target.value.trim() === "") return;
          commit(Number(e.target.value));
        }}
      />
    </div>
  );
}

function PoseProps({
  layer,
  frame,
  tool,
  doc,
}: {
  layer: Layer | undefined;
  frame: number;
  tool: Tool;
  doc: Doc;
}) {
  const [lockScale, setLockScale] = useState(true);
  const kfId = useEditor((s) => s.selectedKfId);
  const kf = layer?.keyframes.find((item) => item.id === kfId) ?? null;
  const mode = tool === "rotate" || tool === "scale" || tool === "anchor" || tool === "key" ? tool : "move";

  function writeScale(prop: "scale" | "scaleY", value: number) {
    if (!layer) return;
    const state = useEditor.getState();
    state.setActiveProp(prop);
    state.setValue(layer.id, prop, value);
    if (lockScale) state.setValue(layer.id, prop === "scale" ? "scaleY" : "scale", value);
  }

  return (
    <>
      {!layer ? <p className="hint-copy">Importe uma imagem para editar as propriedades.</p> : null}
      {layer && mode === "move" ? (
        <>
          <p className="prop-head">Mover</p>
          {layer.parentId ? <p className="hint-copy">Conectada. Este movimento soma com o da parte de cima.</p> : null}
          <PropField layer={layer} frame={frame} prop="x" label="Posição X" />
          <PropField layer={layer} frame={frame} prop="y" label="Posição Y" />
          <div className="nudge-row">
            <button type="button" onClick={() => nudge(layer, frame, "x", -8)}>
              Esquerda
            </button>
            <button type="button" onClick={() => nudge(layer, frame, "x", 8)}>
              Direita
            </button>
            <button type="button" onClick={() => nudge(layer, frame, "y", -8)}>
              Cima
            </button>
            <button type="button" onClick={() => nudge(layer, frame, "y", 8)}>
              Baixo
            </button>
          </div>
        </>
      ) : null}
      {layer && mode === "rotate" ? (
        <>
          <p className="prop-head">Rotação</p>
          <PropField layer={layer} frame={frame} prop="rot" label="Ângulo" />
          <PropField layer={layer} frame={frame} prop="tilt" label="Inclinação" />
        </>
      ) : null}
      {layer && mode === "scale" ? (
        <>
          <p className="prop-head">Escala</p>
          <PropField layer={layer} frame={frame} prop="scale" label="Horizontal" onValue={(value) => writeScale("scale", value)} />
          <PropField layer={layer} frame={frame} prop="scaleY" label="Vertical" onValue={(value) => writeScale("scaleY", value)} />
          <button type="button" className={lockScale ? "text-btn active" : "text-btn"} onClick={() => setLockScale((value) => !value)}>
            {lockScale ? "Proporção travada" : "Proporção livre"}
          </button>
        </>
      ) : null}
      {layer && mode === "anchor" ? (
        <>
          <p className="prop-head">Âncora</p>
          <div className="anchor-pad" role="group" aria-label="Posição da âncora">
            {ANCHORS.map((spot) => {
              const ax = posedValue(layer, "anchorX", frame, 1);
              const ay = posedValue(layer, "anchorY", frame, 1);
              const on = Math.abs(ax - spot.x) < 0.02 && Math.abs(ay - spot.y) < 0.02;
              return (
                <button
                  key={spot.label}
                  type="button"
                  className={on ? "active" : ""}
                  aria-label={spot.label}
                  aria-pressed={on}
                  onClick={() => useEditor.getState().setAnchor(layer.id, spot.x, spot.y)}
                />
              );
            })}
          </div>
          <PropField layer={layer} frame={frame} prop="anchorX" label="Horizontal" />
          <PropField layer={layer} frame={frame} prop="anchorY" label="Vertical" />
        </>
      ) : null}
      {layer && mode === "key" ? (
        <>
          <p className="prop-head">Keyframe</p>
          <p className="hint-copy">Toque no diamante de cada propriedade. Segure o diamante para apagar só aquele instante.</p>
          <div className="kf-list">
            {layer.keyframes.length === 0 ? <p className="hint-copy">Nenhum keyframe nesta camada.</p> : null}
            {layer.keyframes
              .slice()
              .sort((a, b) => a.frame - b.frame || a.prop.localeCompare(b.prop))
              .map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={item.id === kf?.id ? "kf-item active" : "kf-item"}
                  onClick={() => useEditor.getState().selectKf(item.id)}
                >
                  <span>{PROPS.find((prop) => prop.key === item.prop)?.label ?? item.prop}</span>
                  <b>
                    {item.frame} · {item.prop === "scale" || item.prop === "scaleY" ? item.value.toFixed(2) : Math.round(item.value)}
                  </b>
                </button>
              ))}
          </div>
          {kf ? (
            <label className="field plain">
              <span>Valor</span>
              <input
                type="range"
                min={PROPS.find((item) => item.key === kf.prop)?.min ?? -80}
                max={PROPS.find((item) => item.key === kf.prop)?.max ?? 80}
                step={PROPS.find((item) => item.key === kf.prop)?.step ?? 1}
                value={kf.value}
                aria-label="Valor do keyframe"
                onPointerDown={() => useEditor.getState().begin()}
                onPointerUp={() => useEditor.getState().end()}
                onChange={(e) => useEditor.getState().setKeyframeValue(kf.id, Number(e.target.value))}
              />
              <b>{kf.prop === "scale" || kf.prop === "scaleY" ? kf.value.toFixed(2) : Math.round(kf.value)}</b>
            </label>
          ) : null}
        </>
      ) : null}
      <p className="prop-head">Cena</p>
      <label className="field plain">
        <span>Intensidade</span>
        <input
          type="range"
          min={0}
          max={2}
          step={0.05}
          value={doc.intensity}
          aria-label="Intensidade"
          onChange={(e) => useEditor.getState().patchDoc({ intensity: Number(e.target.value) })}
        />
        <b>{doc.intensity.toFixed(2)}</b>
      </label>
      <label className="field plain">
        <span>Velocidade</span>
        <input
          type="range"
          min={0.25}
          max={2.5}
          step={0.05}
          aria-label="Velocidade"
          value={doc.speed}
          onChange={(e) => useEditor.getState().patchDoc({ speed: Number(e.target.value) })}
        />
        <b>{doc.speed.toFixed(2)}</b>
      </label>
      <label className="field plain">
        <span>Suavização</span>
        <input
          type="range"
          min={0}
          max={0.85}
          step={0.01}
          aria-label="Suavização"
          value={doc.smoothing}
          onChange={(e) => useEditor.getState().patchDoc({ smoothing: Number(e.target.value) })}
        />
        <b>{Math.round(doc.smoothing * 100)}</b>
      </label>
    </>
  );
}

export function Dock() {
  const tab = useEditor((s) => s.tab);
  const tool = useEditor((s) => s.tool);
  const doc = useEditor((s) => s.doc);
  const frame = useEditor((s) => s.frame);
  const layerId = useEditor((s) => s.selectedLayerId);
  const kfId = useEditor((s) => s.selectedKfId);
  const layer = selectedLayer(doc, layerId);
  const kf = layer?.keyframes.find((k) => k.id === kfId) ?? null;

  async function onPickImage(e: ChangeEvent<HTMLInputElement>, mode: "new" | "add" | "replace") {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const image = await fileToImage(file);
      const state = useEditor.getState();
      if (mode === "new") {
        state.importImageLayer(image.src, image.w, image.h);
        return;
      }
      const target = state.doc.layers.find((item) => item.id === state.selectedLayerId);
      if (!target) {
        state.flash("Selecione uma camada antes de importar");
        return;
      }
      if (mode === "replace") state.replaceImage(target.id, image.src);
      else state.addImage(target.id, image.src);
    } catch {
      useEditor.getState().flash("Não foi possível ler essa imagem");
    }
  }

  return (
    <aside className="dock">
      <div className="tabs" role="tablist">
        {(
          [
            ["pose", "Pose"],
            ["presets", "Presets"],
            ["keys", "Keys"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "active" : ""} onClick={() => useEditor.getState().setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {layer && (
        <div className="layer-tools">
          <div className="layer-tools-row">
            <span className="swatch" data-kind={layer.kind} />
            <LayerTitle layer={layer} />
            <button className="icon-btn" aria-label={layer.visible ? "Ocultar camada" : "Mostrar camada"} onClick={() => useEditor.getState().toggleVisible(layer.id)}>
              {layer.visible ? <Eye size={16} /> : <EyeOff size={16} />}
            </button>
            <button className="icon-btn" aria-label={layer.locked ? "Destravar camada" : "Travar camada"} onClick={() => useEditor.getState().toggleLock(layer.id)}>
              {layer.locked ? <Lock size={16} /> : <LockOpen size={16} />}
            </button>
            <button className="icon-btn" aria-label="Conectar personagem" onClick={() => useEditor.getState().setPanel("connect")}>
              <Link2 size={16} />
            </button>
            <button className="icon-btn" aria-label="Duplicar camada" onClick={() => useEditor.getState().duplicateLayer(layer.id)}>
              <CopyPlus size={16} />
            </button>
            <button
              className="icon-btn"
              aria-label="Excluir imagem"
              disabled={!(layer.images?.length)}
              onClick={() => useEditor.getState().removeImage(useEditor.getState().selectedLayerId)}
            >
              <Trash2 size={16} />
            </button>
            <label className="icon-btn" aria-label="Importar imagem como nova camada">
              <ImagePlus size={16} />
              <input type="file" accept="image/*" hidden suppressHydrationWarning onChange={(e) => onPickImage(e, "new")} />
            </label>
          </div>
          {layer.images?.length ? (
            <div className="image-strip" aria-label="Imagens da camada">
              {layer.images.map((img, index) => (
                <button
                  key={img.id}
                  type="button"
                  className={img.id === layer.activeImageId ? "thumb on" : "thumb"}
                  aria-label={`Imagem ${index + 1} de ${layer.name}`}
                  aria-pressed={img.id === layer.activeImageId}
                  onClick={() => useEditor.getState().selectImage(layer.id, img.id)}
                >
                  <img src={img.src} alt="" />
                </button>
              ))}
              <label className="text-btn slim">
                Substituir
                <input type="file" accept="image/*" hidden suppressHydrationWarning onChange={(e) => onPickImage(e, "replace")} />
              </label>
              <label className="text-btn slim">
                + nesta
                <input type="file" accept="image/*" hidden suppressHydrationWarning onChange={(e) => onPickImage(e, "add")} />
              </label>
            </div>
          ) : null}
        </div>
      )}
      <div className="dock-body">
        {tab === "pose" && (
          <PoseProps layer={layer} frame={frame} tool={tool} doc={doc} />
        )}

        {tab === "presets" && (
          <>
            <div className="preset-grid">
              {presets.map((preset) => (
                <button key={preset.id} className="preset-btn" onClick={() => useEditor.getState().applyPreset(preset.id)}>
                  {preset.title}
                  <small>{preset.detail}</small>
                </button>
              ))}
            </div>
            <label className="text-btn">
              <Music size={16} />
              Carregar música
              <input
                hidden
                type="file"
                accept="audio/*"
                suppressHydrationWarning
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) attachMusic(file);
                }}
              />
            </label>
            <label className="field plain">
              Graves
              <input
                type="range"
                min={0}
                max={1.4}
                step={0.05}
                value={doc.musicAmount}
                onChange={(e) => useEditor.getState().patchDoc({ musicAmount: Number(e.target.value) })}
              />
              <b>{doc.musicAmount.toFixed(2)}</b>
            </label>
            <button
              className="text-btn"
              onClick={() => {
                playback.audio?.pause();
                playback.analyser = null;
                useEditor.getState().updateDoc({ musicAmount: 0 });
              }}
            >
              Tirar música
            </button>
          </>
        )}

        {tab === "keys" && (
          <>
            <p className="hint-copy">
              {kf ? `${PROPS.find((p) => p.key === kf.prop)?.label ?? kf.prop} no quadro ${kf.frame}` : "Selecione um losango na timeline ou marque um keyframe."}
            </p>
            <svg className="curve" viewBox="0 0 136 44" aria-hidden>
              <polyline fill="none" stroke="currentColor" strokeWidth="2" points={curvePath(kf?.interp ?? "bezier")} />
            </svg>
            <div className="seg">
              {interps.map((mode) => (
                <button key={mode.id} className={kf?.interp === mode.id ? "active" : ""} disabled={!kf} onClick={() => useEditor.getState().setInterp(mode.id)}>
                  {mode.label}
                </button>
              ))}
            </div>
            {kf && (
              <label className="field plain">
                Valor
                <input
                  type="range"
                  min={PROPS.find((p) => p.key === kf.prop)?.min ?? -80}
                  max={PROPS.find((p) => p.key === kf.prop)?.max ?? 80}
                  step={PROPS.find((p) => p.key === kf.prop)?.step ?? 1}
                  value={kf.value}
                  onPointerDown={() => useEditor.getState().begin()}
                  onPointerUp={() => useEditor.getState().end()}
                  onChange={(e) => useEditor.getState().setKeyframeValue(kf.id, Number(e.target.value))}
                />
                <b>
                  {kf.prop === "scale" || kf.prop === "scaleY" || kf.prop === "anchorX" || kf.prop === "anchorY"
                    ? kf.value.toFixed(2)
                    : Math.round(kf.value)}
                </b>
              </label>
            )}
            <div className="seg">
              <button onClick={() => useEditor.getState().copyKeyframes()}>Copiar</button>
              <button onClick={() => useEditor.getState().pasteKeyframes()}>Colar</button>
              <button onClick={() => useEditor.getState().addKeyframe()}>Adicionar</button>
              <button disabled={!kf} onClick={() => useEditor.getState().deleteKeyframe()}>
                <Trash2 size={14} /> Excluir
              </button>
            </div>
            <p className="kf-time">{timecode(frame, doc.fps)}</p>
          </>
        )}
      </div>
      <div className="toolstrip" role="toolbar" aria-label="Ferramentas">
        {tools.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              className={tool === item.id ? "tool-btn active" : "tool-btn"}
              onClick={() => {
                const state = useEditor.getState();
                state.setTool(item.id);
                state.setTab("pose");
              }}
            >
              <Icon size={16} />
              {item.label}
            </button>
          );
        })}
      </div>
      <ConnectSheet />
    </aside>
  );
}

function ConnectSheet() {
  const open = useEditor((s) => s.panel === "connect");
  const doc = useEditor((s) => s.doc);
  const layerId = useEditor((s) => s.selectedLayerId);
  const showJoints = useEditor((s) => s.showJoints);
  if (!open) return null;
  const layer = doc.layers.find((item) => item.id === layerId);
  const links = suggestions(doc);
  return (
    <div className="sheet" role="dialog" aria-label="Conectar personagem">
      <div className="sheet-head">
        <h2>Conectar personagem</h2>
        <button className="icon-btn" aria-label="Fechar" onClick={() => useEditor.getState().setPanel("none")}>
          <X size={18} />
        </button>
      </div>
      {!layer ? <p className="hint-copy">Importe uma imagem para conectar as partes.</p> : null}
      {layer ? (
        <>
      <p className="hint-copy">As partes ligadas acompanham o movimento, sem deformar a imagem.</p>
      <label className="stack">
        Ligar {layer.name} em
        <select
          aria-label={`Pai de ${layer.name}`}
          value={layer.parentId ?? ""}
          onChange={(e) => useEditor.getState().setParent(layer.id, e.target.value || null)}
        >
          <option value="">Nenhuma</option>
          {doc.layers
            .filter((item) => item.id !== layer.id)
            .map((item) => (
              <option key={item.id} value={item.id} disabled={wouldCycle(doc.layers, layer.id, item.id)}>
                {item.name}
              </option>
            ))}
        </select>
      </label>
      <div className="link-list">
        {links.map((link) => (
          <div key={link.childId} className="link-row">
            <span>
              {link.childName} → {link.parentName}
            </span>
            <button
              className="text-btn slim"
              onClick={() => useEditor.getState().setParent(link.childId, link.linked ? null : link.parentId)}
            >
              {link.linked ? "Soltar" : "Ligar"}
            </button>
          </div>
        ))}
      </div>
      <button className="text-btn" onClick={() => useEditor.getState().applySuggestions()}>
        Aplicar sugestões
      </button>
      <button className="text-btn" onClick={() => useEditor.getState().autoFit(layer.id)}>
        Encaixar esta parte
      </button>
      <button className="text-btn" onClick={() => useEditor.getState().autoFit()}>
        Encaixar todas
      </button>
      <button className="text-btn" onClick={() => useEditor.getState().setParent(layer.id, null)}>
        Remover conexão
      </button>
      <button className={showJoints ? "text-btn active" : "text-btn"} onClick={() => useEditor.getState().setShowJoints(!showJoints)}>
        {showJoints ? "Pontos visíveis" : "Mostrar pontos"}
      </button>
      <button
        className="text-btn"
        onClick={() => {
          useEditor.getState().setTool("anchor");
          useEditor.getState().setPanel("none");
        }}
      >
        Ajustar âncora
      </button>
        </>
      ) : null}
    </div>
  );
}
