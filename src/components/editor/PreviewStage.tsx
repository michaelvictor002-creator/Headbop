import { useEffect, useRef, type ChangeEvent } from "react";
import { Maximize2, Minimize2, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { posedValue } from "@/lib/headbop/model";
import { fileToImage } from "@/lib/headbop/image";
import { pointInLayer, solveWorld, worldDeltaToLocal } from "@/lib/headbop/rig";
import { useEditor } from "@/lib/headbop/store";
import { drawScene, screenToWorld, type PaintExtras } from "@/components/editor/paint";

export const playback = {
  frame: 0,
  acc: 0,
  bass: 0,
  audio: null as HTMLAudioElement | null,
  ctx: null as AudioContext | null,
  analyser: null as AnalyserNode | null,
  freq: null as Uint8Array<ArrayBuffer> | null,
};

export function attachMusic(file: File) {
  const url = URL.createObjectURL(file);
  const audio = new Audio(url);
  audio.loop = true;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  const src = ctx.createMediaElementSource(audio);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  src.connect(analyser);
  analyser.connect(ctx.destination);
  playback.audio = audio;
  playback.ctx = ctx;
  playback.analyser = analyser;
  playback.freq = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
  void ctx.resume();
  useEditor.getState().flash("Música pronta. Dê play.");
}

export function PreviewStage({ focus, onToggleFocus }: { focus: boolean; onToggleFocus: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const smooth = useRef<PaintExtras["smooth"]>({});
  const drag = useRef<{
    id: string;
    px: number;
    py: number;
    x: number;
    y: number;
    rot: number;
    scale: number;
    ax: number;
    ay: number;
    linked: boolean;
    parentRot: number;
    parentScale: number;
    pointers: Map<number, { x: number; y: number }>;
    pinch?: number;
  } | null>(null);

  const tool = useEditor((s) => s.tool);
  const zoom = useEditor((s) => s.view.zoom);
  const empty = useEditor((s) => s.doc.layers.length === 0);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let raf = 0;
    let last = performance.now();
    let lastTick = 0;
    let stamp = 0;
    let alive = true;
    let scheduled = false;
    let scheduledAt = 0;

    const paint = () => {
      const state = useEditor.getState();
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      try {
        drawScene(ctx, rect.width, rect.height, state.doc, playback.frame, {
          selectedId: state.selectedLayerId,
          view: state.view,
          bass: playback.bass,
          joints: state.showJoints || state.panel === "connect",
          smooth: smooth.current,
        });
      } catch (err) {
        console.error(err);
      }
      const head = document.getElementById("playhead");
      if (head) head.style.left = `${playback.frame * state.ppf}px`;
    };

    const tick = (now: number) => {
      if (!alive) return;
      const state = useEditor.getState();
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      lastTick = now;
      if (state.playing) {
        playback.acc += dt * state.doc.fps * state.doc.speed;
        if (playback.acc >= 1) {
          const steps = Math.floor(playback.acc);
          playback.acc -= steps;
          let next = state.frame + steps;
          if (next > state.doc.duration) {
            next = state.doc.loop ? next % (state.doc.duration + 1) : state.doc.duration;
            if (!state.doc.loop) state.setPlaying(false);
          }
          playback.frame = next;
          if (now - stamp > 120) {
            stamp = now;
            state.setFrame(next);
          }
        }
      } else {
        playback.frame = state.frame;
        playback.acc = 0;
      }

      if (playback.analyser && playback.freq) {
        try {
          playback.analyser.getByteFrequencyData(playback.freq);
          let sum = 0;
          for (let i = 0; i < 8; i += 1) sum += playback.freq[i];
          playback.bass = sum / 8 / 255;
        } catch (err) {
          console.error(err);
          playback.bass = 0;
          playback.analyser = null;
        }
      } else playback.bass = 0;

      paint();
    };

    const schedule = () => {
      if (!alive) return;
      if (scheduled && performance.now() - scheduledAt < 180) return;
      scheduled = true;
      scheduledAt = performance.now();
      raf = requestAnimationFrame((now) => {
        try {
          tick(now);
        } catch (err) {
          console.error(err);
        }
        if (!alive) {
          scheduled = false;
          return;
        }
        const live = useEditor.getState();
        scheduled = false;
        if (live.playing || playback.analyser) schedule();
        else stopClock();
      });
    };

    const wake = () => {
      last = performance.now();
      if (document.visibilityState === "hidden") return;
      scheduled = false;
      schedule();
    };

    let clock: Worker | null = null;
    const stopClock = () => {
      clock?.terminate();
      clock = null;
    };
    const startClock = () => {
      if (clock || !alive) return;
      try {
        const url = URL.createObjectURL(
          new Blob(["setInterval(function(){postMessage(0)},40)"], { type: "text/javascript" }),
        );
        clock = new Worker(url);
        URL.revokeObjectURL(url);
        clock.onmessage = () => {
          if (!alive || document.visibilityState === "hidden") return;
          const live = useEditor.getState();
          if (!live.playing && !playback.analyser) {
            stopClock();
            return;
          }
          if (performance.now() - lastTick > 70) {
            scheduled = false;
            try {
              tick(performance.now());
            } catch (err) {
              console.error(err);
            }
          }
        };
      } catch {
        clock = null;
      }
    };

    const watchdog = window.setInterval(() => {
      if (!alive || document.visibilityState === "hidden") return;
      const live = useEditor.getState();
      if (!live.playing && !playback.analyser) return;
      startClock();
      if (performance.now() - lastTick > 240) {
        scheduled = false;
        try {
          tick(performance.now());
        } catch (err) {
          console.error(err);
        }
        schedule();
      }
    }, 500);

    const unsub = useEditor.subscribe((state, prev) => {
      if (state.playing && !prev.playing) startClock();
      if (!state.playing && prev.playing && !playback.analyser) stopClock();
      if (!scheduled) schedule();
    });
    const ro = new ResizeObserver(() => {
      if (!scheduled) schedule();
    });
    ro.observe(canvas);
    canvas.addEventListener("contextlost", (event) => event.preventDefault());
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("pageshow", wake);
    window.addEventListener("focus", wake);

    schedule();
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.clearInterval(watchdog);
      clock?.terminate();
      unsub();
      ro.disconnect();
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("pageshow", wake);
      window.removeEventListener("focus", wake);
    };
  }, []);

  function rel(e: React.PointerEvent) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top, w: rect.width, h: rect.height };
  }

  function pick(x: number, y: number, w: number, h: number) {
    const { doc, frame, view } = useEditor.getState();
    const pointer = screenToWorld(x, y, w, h, view);
    const poses = solveWorld(doc, frame, playback.bass);
    for (const layer of [...doc.layers].reverse()) {
      if (!layer.visible || layer.locked) continue;
      const pose = poses.get(layer.id);
      if (!pose) continue;
      const ax = posedValue(layer, "anchorX", frame, 1);
      const ay = posedValue(layer, "anchorY", frame, 1);
      const hitLayer = ax === layer.anchor.x && ay === layer.anchor.y ? layer : { ...layer, anchor: { x: ax, y: ay } };
      if (pointInLayer(pointer.x - w / 2, pointer.y - h / 2, hitLayer, pose)) return layer.id;
    }
    return "";
  }

  function parentSpace(layerId: string) {
    const state = useEditor.getState();
    const layer = state.doc.layers.find((item) => item.id === layerId);
    if (!layer?.parentId) return { linked: false, rot: 0, scale: 1 };
    const pose = solveWorld(state.doc, state.frame, playback.bass).get(layer.parentId);
    return { linked: true, rot: pose?.rot ?? 0, scale: pose?.scale || 1 };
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
    <section className="preview">
      <canvas
        ref={canvasRef}
        aria-label="Visualização do personagem"
        onPointerDown={(e) => {
          const canvas = canvasRef.current!;
          canvas.setPointerCapture(e.pointerId);
          const p = rel(e);
          const existing = drag.current;
          if (existing) {
            existing.pointers.set(e.pointerId, { x: p.x, y: p.y });
            return;
          }
          const state = useEditor.getState();
          const hit = pick(p.x, p.y, p.w, p.h);
          if (hit) state.selectLayer(hit);
          if (state.tool === "key") {
            if (hit) {
              state.selectLayer(hit);
              state.markKeyframe(hit, state.activeProp);
            }
            return;
          }
          const layer = hit ? state.doc.layers.find((l) => l.id === hit) : undefined;
          const space = hit ? parentSpace(hit) : { linked: false, rot: 0, scale: 1 };
          if (layer) state.begin();
          drag.current = {
            id: hit,
            px: p.x,
            py: p.y,
            x: layer ? posedValue(layer, "x", state.frame, state.doc.intensity) : 0,
            y: layer ? posedValue(layer, "y", state.frame, state.doc.intensity) : 0,
            rot: layer ? posedValue(layer, "rot", state.frame, state.doc.intensity) : 0,
            scale: layer ? posedValue(layer, "scale", state.frame, state.doc.intensity) : 1,
            ax: layer ? posedValue(layer, "anchorX", state.frame, 1) : 0.5,
            ay: layer ? posedValue(layer, "anchorY", state.frame, 1) : 0.5,
            linked: space.linked,
            parentRot: space.rot,
            parentScale: space.scale,
            pointers: new Map([[e.pointerId, { x: p.x, y: p.y }]]),
          };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const p = rel(e);
          d.pointers.set(e.pointerId, { x: p.x, y: p.y });
          if (d.pointers.size >= 2) {
            const [a, b] = [...d.pointers.values()];
            const dist = Math.hypot(a.x - b.x, a.y - b.y);
            if (d.pinch) {
              const view = useEditor.getState().view;
              useEditor.getState().setView({ zoom: Math.min(3, Math.max(0.4, view.zoom * (dist / d.pinch))) });
            }
            d.pinch = dist;
            return;
          }
          if (d.pinch) {
            d.pinch = undefined;
            d.px = p.x;
            d.py = p.y;
            const live = useEditor.getState();
            const layer = live.doc.layers.find((l) => l.id === d.id);
            if (layer) {
              const space = parentSpace(layer.id);
              d.x = posedValue(layer, "x", live.frame, live.doc.intensity);
              d.y = posedValue(layer, "y", live.frame, live.doc.intensity);
              d.rot = posedValue(layer, "rot", live.frame, live.doc.intensity);
              d.scale = posedValue(layer, "scale", live.frame, live.doc.intensity);
              d.ax = posedValue(layer, "anchorX", live.frame, 1);
              d.ay = posedValue(layer, "anchorY", live.frame, 1);
              d.linked = space.linked;
              d.parentRot = space.rot;
              d.parentScale = space.scale;
            }
            return;
          }
          const state = useEditor.getState();
          const dx = (p.x - d.px) / state.view.zoom;
          const dy = (p.y - d.py) / state.view.zoom;
          if (!d.id) {
            state.setView({ panX: state.view.panX + dx, panY: state.view.panY + dy });
            d.px = p.x;
            d.py = p.y;
            return;
          }
          if (state.tool === "move" || state.tool === "select") {
            const local = worldDeltaToLocal(
              d.linked ? { x: 0, y: 0, rot: d.parentRot, scale: d.parentScale, scaleY: d.parentScale, tilt: 0 } : undefined,
              dx,
              dy,
            );
            state.setValue(d.id, "x", d.x + local.x);
            state.setValue(d.id, "y", d.y + local.y);
          } else if (state.tool === "rotate") {
            state.setValue(d.id, "rot", d.rot + dx * 0.45);
          } else if (state.tool === "scale") {
            const next = Math.min(3, Math.max(0.2, d.scale + (dx - dy) * 0.004));
            state.setValue(d.id, "scale", next);
            state.setValue(d.id, "scaleY", next);
          } else if (state.tool === "anchor") {
            const layer = state.doc.layers.find((l) => l.id === d.id);
            if (!layer) return;
            state.setAnchor(d.id, d.ax + dx / layer.size.w, d.ay + dy / layer.size.h);
          }
        }}
        onPointerUp={(e) => {
          drag.current?.pointers.delete(e.pointerId);
          if (!drag.current || drag.current.pointers.size === 0) {
            drag.current = null;
            useEditor.getState().end();
          }
        }}
        onPointerCancel={() => {
          drag.current = null;
          useEditor.getState().end();
        }}
      />
      {empty ? (
        <div className="empty-stage">
          <p>Nenhuma imagem adicionada</p>
          <button type="button" className="text-btn" onClick={() => fileRef.current?.click()}>
            Importar imagem
          </button>
          <input ref={fileRef} hidden type="file" accept="image/*" onChange={onImport} suppressHydrationWarning />
        </div>
      ) : null}
      <div className="view-tools">
        <button
          className={focus ? "icon-btn active" : "icon-btn"}
          aria-label={focus ? "Voltar à edição" : "Ampliar visualização"}
          aria-pressed={focus}
          onClick={onToggleFocus}
        >
          {focus ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
        </button>
        <button className="icon-btn" aria-label="Aproximar" onClick={() => useEditor.getState().setView({ zoom: Math.min(3, zoom + 0.15) })}>
          <ZoomIn size={18} />
        </button>
        <button className="icon-btn" aria-label="Afastar" onClick={() => useEditor.getState().setView({ zoom: Math.max(0.4, zoom - 0.15) })}>
          <ZoomOut size={18} />
        </button>
        <button className="icon-btn" aria-label="Girar visão" onClick={() => useEditor.getState().setView({ rot: useEditor.getState().view.rot + Math.PI / 12 })}>
          <RotateCcw size={18} />
        </button>
      </div>
      {!focus && !empty ? (
      <p className="hint">
        {tool === "move"
          ? "Arraste a parte · vazio move a cena"
          : tool === "rotate"
            ? "Arraste para girar"
            : tool === "scale"
              ? "Arraste para escalar"
              : tool === "anchor"
                ? "Arraste o pivô"
                : tool === "key"
                  ? "Toque para marcar keyframe"
                  : "Toque na parte · vazio move a cena"}
      </p>
      ) : null}
    </section>
  );
}
