import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Check, ClipboardPaste, Copy, Eye, EyeOff, GripVertical, ImagePlus, Lock, LockOpen, Minus, MoreHorizontal, Plus, X } from "lucide-react";
import type { Layer, PropKey } from "@/lib/headbop/model";
import { PROPS } from "@/lib/headbop/model";
import { fileToImage } from "@/lib/headbop/image";
import { useEditor } from "@/lib/headbop/store";
import { playback } from "@/components/editor/PreviewStage";

const PROP_SHORT: Record<PropKey, string> = {
  x: "X",
  y: "Y",
  rot: "Rot",
  tilt: "Incl",
  scale: "EH",
  scaleY: "EV",
  anchorX: "AX",
  anchorY: "AY",
};

const PROP_COLOR: Record<PropKey, string> = {
  x: "#4d8dff",
  y: "#39e7ff",
  rot: "#8a6bff",
  tilt: "#d15b6c",
  scale: "#f0c14a",
  scaleY: "#e08a3c",
  anchorX: "#7dcea0",
  anchorY: "#5dade2",
};

function keyedProps(layer: Layer) {
  const has = new Set(layer.keyframes.map((kf) => kf.prop));
  return PROPS.map((prop) => prop.key).filter((key) => has.has(key));
}

export function Timeline() {
  const layers = useEditor((s) => s.doc.layers);
  const duration = useEditor((s) => s.doc.duration);
  const ppf = useEditor((s) => s.ppf);
  const selected = useEditor((s) => s.selectedLayerId);
  const selectedKf = useEditor((s) => s.selectedKfId);
  const tracks = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const dragKf = useRef<{ id: string; pointer: number; origin: number } | null>(null);
  const dragLayer = useRef<{ id: string; y: number; moved: boolean } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [overId, setOverId] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const hold = useRef<number | null>(null);
  const holdPoint = useRef<{ x: number; y: number } | null>(null);
  const scrub = useRef<{ x: number; y: number; pointer: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  const rows = [...layers].reverse();
  const width = (duration + 1) * ppf;

  useEffect(() => {
    const el = tracks.current;
    const namesEl = names.current;
    if (!el || !namesEl) return;
    const apply = () => {
      const bar = el.offsetHeight - el.clientHeight;
      namesEl.style.boxSizing = "border-box";
      namesEl.style.borderBottom = `${Math.max(0, bar)}px solid transparent`;
    };
    const syncFrom = (from: HTMLDivElement, to: HTMLDivElement) => {
      if (from.scrollTop !== to.scrollTop) to.scrollTop = from.scrollTop;
    };
    const onNames = () => syncFrom(namesEl, el);
    const onTracks = () => syncFrom(el, namesEl);
    apply();
    namesEl.addEventListener("scroll", onNames, { passive: true });
    el.addEventListener("scroll", onTracks, { passive: true });
    const obs = new ResizeObserver(apply);
    obs.observe(el);
    return () => {
      namesEl.removeEventListener("scroll", onNames);
      el.removeEventListener("scroll", onTracks);
      obs.disconnect();
    };
  }, []);

  const ticks: number[] = [];
  const step = ppf < 10 ? 10 : 5;
  for (let f = 0; f <= duration; f += step) ticks.push(f);

  function syncScroll(from: HTMLDivElement, to: HTMLDivElement | null) {
    if (!to || from.scrollTop === to.scrollTop) return;
    to.scrollTop = from.scrollTop;
  }

  function openMenu(id: string, x: number, y: number) {
    useEditor.getState().selectLayer(id);
    const left = Math.max(8, Math.min(x, window.innerWidth - 176));
    const top = Math.max(8, Math.min(y, window.innerHeight - 196));
    setMenu({ id, x: left, y: top });
  }

  function clearHold() {
    if (hold.current != null) {
      window.clearTimeout(hold.current);
      hold.current = null;
    }
  }

  function startRename(layer: Layer) {
    setDraft(layer.name);
    setEditing(layer.id);
    setMenu(null);
  }

  function commitRename() {
    if (!editing) return;
    useEditor.getState().renameLayer(editing, draft);
    setEditing(null);
  }

  function cancelRename() {
    setEditing(null);
  }

  function seekFromEvent(clientX: number) {
    const el = tracks.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left + el.scrollLeft;
    useEditor.getState().setPlaying(false);
    useEditor.getState().setFrame(x / ppf);
    playback.frame = x / ppf;
  }

  function layerAt(clientY: number) {
    const nodes = names.current?.querySelectorAll<HTMLElement>("[data-layer]");
    if (!nodes?.length) return null;
    let bestId = "";
    let bestDist = Number.POSITIVE_INFINITY;
    for (const node of nodes) {
      const rect = node.getBoundingClientRect();
      const dist = Math.abs(clientY - (rect.top + rect.height / 2));
      if (dist < bestDist) {
        bestDist = dist;
        bestId = node.dataset.layer ?? "";
      }
    }
    return bestId || null;
  }

  async function onImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const image = await fileToImage(file);
      useEditor.getState().importImageLayer(image.src, image.w, image.h);
    } catch {
      useEditor.getState().flash("Não foi possível ler essa imagem");
    }
  }

  return (
    <section className="timeline" aria-label="Linha do tempo">
      <div className="layer-col" ref={names} onScroll={(e) => syncScroll(e.currentTarget, tracks.current)}>
        <div className="layer-head">
          <span>Camadas</span>
          <button className="icon-btn mini" aria-label="Importar imagem" onClick={() => fileRef.current?.click()}>
            <ImagePlus size={13} />
          </button>
          <button className="icon-btn mini" aria-label="Copiar keyframes" onClick={() => useEditor.getState().copyKeyframes()}>
            <Copy size={13} />
          </button>
          <button className="icon-btn mini" aria-label="Colar keyframes" onClick={() => useEditor.getState().pasteKeyframes()}>
            <ClipboardPaste size={13} />
          </button>
          <input ref={fileRef} hidden type="file" accept="image/*" onChange={onImport} suppressHydrationWarning />
        </div>
        {rows.map((layer) => {
          const lanes = layer.id === selected ? keyedProps(layer) : [];
          return (
          <div key={layer.id} className="layer-stack" data-layer={layer.id}>
          <div
            className={
              layer.id === selected
                ? overId === layer.id
                  ? "layer-row active over"
                  : "layer-row active"
                : !layer.visible
                  ? overId === layer.id
                    ? "layer-row dim over"
                    : "layer-row dim"
                  : overId === layer.id
                    ? "layer-row over"
                    : "layer-row"
            }
            onContextMenu={(e) => {
              e.preventDefault();
              openMenu(layer.id, e.clientX, e.clientY);
            }}
            onPointerDown={(e) => {
              if (e.button !== 0 || (e.target as HTMLElement).closest(".layer-grip, .row-btn, .layer-edit")) return;
              const id = layer.id;
              clearHold();
              holdPoint.current = { x: e.clientX, y: e.clientY };
              hold.current = window.setTimeout(() => {
                suppressClick.current = true;
                openMenu(id, e.clientX, e.clientY);
              }, 480);
            }}
            onPointerMove={(e) => {
              const point = holdPoint.current;
              if (!point) return;
              if (Math.hypot(e.clientX - point.x, e.clientY - point.y) > 8) {
                holdPoint.current = null;
                clearHold();
              }
            }}
            onPointerUp={clearHold}
            onPointerCancel={clearHold}
            onPointerLeave={clearHold}
          >
            <button
              type="button"
              className="layer-grip"
              aria-label={`Reordenar ${layer.name}`}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                clearHold();
                dragLayer.current = { id: layer.id, y: e.clientY, moved: false };
                setOverId(layer.id);
                (e.currentTarget as HTMLButtonElement).setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                const drag = dragLayer.current;
                if (!drag || drag.id !== layer.id) return;
                if (Math.abs(e.clientY - drag.y) > 3) drag.moved = true;
                const hit = layerAt(e.clientY);
                if (hit) setOverId(hit);
              }}
              onPointerUp={(e) => {
                const drag = dragLayer.current;
                dragLayer.current = null;
                const hit = layerAt(e.clientY);
                setOverId(null);
                if (drag?.moved && hit && hit !== drag.id) useEditor.getState().reorderLayer(drag.id, hit);
              }}
              onPointerCancel={() => {
                dragLayer.current = null;
                setOverId(null);
              }}
            >
              <GripVertical size={13} />
            </button>
            {editing === layer.id ? (
              <form
                className="layer-edit"
                onSubmit={(e) => {
                  e.preventDefault();
                  commitRename();
                }}
              >
                <input
                  className="layer-rename"
                  aria-label={`Renomear ${layer.name}`}
                  value={draft}
                  autoFocus
                  onChange={(e) => setDraft(e.target.value.slice(0, 28))}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Escape") {
                      e.preventDefault();
                      cancelRename();
                    }
                  }}
                />
                <button type="submit" className="row-btn on" aria-label="Confirmar nome" onPointerDown={(e) => e.preventDefault()}>
                  <Check size={13} />
                </button>
                <button type="button" className="row-btn" aria-label="Cancelar renomeação" onPointerDown={(e) => e.preventDefault()} onClick={cancelRename}>
                  <X size={13} />
                </button>
              </form>
            ) : (
              <button
                className="layer-main"
                onClick={() => {
                  if (suppressClick.current) {
                    suppressClick.current = false;
                    return;
                  }
                  if (useEditor.getState().selectedLayerId === layer.id) startRename(layer);
                  else useEditor.getState().selectLayer(layer.id);
                }}
              >
                <span className="swatch" data-kind={layer.kind} style={layer.kind === "custom" ? { background: layer.color } : undefined} />
                <span className="layer-name">{layer.name}</span>
              </button>
            )}
            <button
              className={layer.visible ? "row-btn" : "row-btn on"}
              aria-label={layer.visible ? `Ocultar ${layer.name}` : `Mostrar ${layer.name}`}
              onClick={() => useEditor.getState().toggleVisible(layer.id)}
            >
              {layer.visible ? <Eye size={13} /> : <EyeOff size={13} />}
            </button>
            <button
              className={layer.locked ? "row-btn on" : "row-btn"}
              aria-label={layer.locked ? `Destravar ${layer.name}` : `Travar ${layer.name}`}
              onClick={() => useEditor.getState().toggleLock(layer.id)}
            >
              {layer.locked ? <Lock size={13} /> : <LockOpen size={13} />}
            </button>
            <button
              type="button"
              className="row-btn"
              aria-label={`Opções de ${layer.name}`}
              onClick={(e) => openMenu(layer.id, e.clientX, e.clientY)}
            >
              <MoreHorizontal size={13} />
            </button>
          </div>
          {lanes.map((prop) => (
            <div key={prop} className="subprop">
              {PROP_SHORT[prop]}
            </div>
          ))}
          </div>
          );
        })}
      </div>
      <div className="tracks">
        <div className="zoom-row">
          <button className="icon-btn mini" aria-label="Diminuir timeline" onClick={() => useEditor.getState().setPpf(ppf - 2)}>
            <Minus size={14} />
          </button>
          <button className="icon-btn mini" aria-label="Aumentar timeline" onClick={() => useEditor.getState().setPpf(ppf + 2)}>
            <Plus size={14} />
          </button>
        </div>
        <div
          className="track-scroll"
          ref={tracks}
          onScroll={(e) => syncScroll(e.currentTarget, names.current)}
          onPointerDown={(e) => {
            if (e.button !== 0 || (e.target as HTMLElement).closest("[data-kf]")) return;
            scrub.current = { x: e.clientX, y: e.clientY, pointer: e.pointerId, moved: false };
          }}
          onPointerMove={(e) => {
            const drag = scrub.current;
            if (!drag || drag.pointer !== e.pointerId) return;
            const dx = e.clientX - drag.x;
            const dy = e.clientY - drag.y;
            if (!drag.moved && Math.hypot(dx, dy) < 8) return;
            drag.moved = true;
            if (Math.abs(dx) <= Math.abs(dy)) return;
            seekFromEvent(e.clientX);
          }}
          onPointerUp={(e) => {
            const drag = scrub.current;
            scrub.current = null;
            if (!drag || drag.pointer !== e.pointerId || drag.moved) return;
            seekFromEvent(e.clientX);
          }}
          onPointerCancel={() => {
            scrub.current = null;
          }}
        >
          <div className="track-board" style={{ width }}>
            <div className="ruler">
              {ticks.map((f) => (
                <span key={f} className="tick" style={{ left: f * ppf }}>
                  {f}
                </span>
              ))}
            </div>
            {rows.map((layer) => {
              const lanes = layer.id === selected ? keyedProps(layer) : [];
              const shown = lanes.length ? [] : layer.keyframes;
              return (
              <div key={layer.id} className="track-stack">
              <div className={layer.id === selected ? "track-lane active" : "track-lane"} style={{ width }}>
                {shown.map((kf) => (
                  <button
                    key={kf.id}
                    data-kf="1"
                    className={kf.id === selectedKf ? "kf on" : "kf"}
                    style={{ left: kf.frame * ppf, background: PROP_COLOR[kf.prop] }}
                    aria-label={`Keyframe ${PROP_SHORT[kf.prop]} ${kf.frame}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const state = useEditor.getState();
                      state.selectLayer(layer.id);
                      state.selectKf(kf.id);
                      state.setActiveProp(kf.prop);
                      state.begin();
                      state.setPlaying(false);
                      dragKf.current = { id: kf.id, pointer: e.clientX, origin: kf.frame };
                      (e.currentTarget as HTMLButtonElement).setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={(e) => {
                      const d = dragKf.current;
                      if (!d || d.id !== kf.id) return;
                      const frame = d.origin + (e.clientX - d.pointer) / ppf;
                      useEditor.getState().moveKeyframe(d.id, frame);
                      useEditor.getState().setFrame(Math.round(frame));
                    }}
                    onPointerUp={() => {
                      dragKf.current = null;
                      useEditor.getState().end();
                    }}
                  />
                ))}
              </div>
              {lanes.map((prop) => (
                <div key={prop} className="track-sub" style={{ width }}>
                  {layer.keyframes
                    .filter((kf) => kf.prop === prop)
                    .map((kf) => (
                      <button
                        key={kf.id}
                        data-kf="1"
                        className={kf.id === selectedKf ? "kf on" : "kf"}
                        style={{ left: kf.frame * ppf, background: PROP_COLOR[prop] }}
                        aria-label={`Keyframe ${PROP_SHORT[prop]} ${kf.frame}`}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const state = useEditor.getState();
                          state.selectLayer(layer.id);
                          state.selectKf(kf.id);
                          state.setActiveProp(kf.prop);
                          state.begin();
                          state.setPlaying(false);
                          dragKf.current = { id: kf.id, pointer: e.clientX, origin: kf.frame };
                          (e.currentTarget as HTMLButtonElement).setPointerCapture(e.pointerId);
                        }}
                        onPointerMove={(e) => {
                          const d = dragKf.current;
                          if (!d || d.id !== kf.id) return;
                          const frame = d.origin + (e.clientX - d.pointer) / ppf;
                          useEditor.getState().moveKeyframe(d.id, frame);
                          useEditor.getState().setFrame(Math.round(frame));
                        }}
                        onPointerUp={() => {
                          dragKf.current = null;
                          useEditor.getState().end();
                        }}
                      />
                    ))}
                </div>
              ))}
              </div>
              );
            })}
            <div id="playhead" className="playhead" />
          </div>
        </div>
      </div>
      {menu ? (
        <>
          <button className="menu-back" aria-label="Fechar menu" onClick={() => setMenu(null)} />
          <div className="context-menu" role="menu" style={{ left: menu.x, top: menu.y }}>
            <button
              role="menuitem"
              onClick={() => {
                const layer = useEditor.getState().doc.layers.find((item) => item.id === menu.id);
                if (layer) startRename(layer);
              }}
            >
              Renomear
            </button>
            <button
              role="menuitem"
              onClick={() => {
                useEditor.getState().duplicateLayer(menu.id);
                setMenu(null);
              }}
            >
              Duplicar
            </button>
            <button
              role="menuitem"
              onClick={() => {
                useEditor.getState().setPanel("connect");
                setMenu(null);
              }}
            >
              Conectar
            </button>
            <button
              role="menuitem"
              onClick={() => {
                useEditor.getState().askDelete(menu.id);
                setMenu(null);
              }}
            >
              Excluir camada
            </button>
          </div>
        </>
      ) : null}
    </section>
  );
}
