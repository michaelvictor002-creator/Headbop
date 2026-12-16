import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Download, Pause, Play, Redo2, Save, Settings, SkipBack, SkipForward, Undo2, X } from "lucide-react";
import { timecode, BACKGROUNDS, type Doc } from "@/lib/headbop/model";
import {
  displayedLayout,
  loadLayout,
  nudgeDock,
  nudgePreview,
  saveLayout,
  type LayoutPref,
} from "@/lib/headbop/layout";
import { useEditor } from "@/lib/headbop/store";
import { Dock } from "@/components/editor/Dock";
import { playback, PreviewStage } from "@/components/editor/PreviewStage";
import { Timeline } from "@/components/editor/Timeline";

function download(filename: string, blob: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

function Splitter({
  className,
  label,
  value,
  min,
  max,
  onDelta,
  onReset,
}: {
  className: string;
  label: string;
  value: number;
  min: number;
  max: number;
  onDelta: (dy: number) => void;
  onReset: () => void;
}) {
  const last = useRef(0);
  const dragging = useRef(false);

  function move(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragging.current) return;
    const dy = e.clientY - last.current;
    if (dy === 0) return;
    last.current = e.clientY;
    onDelta(dy);
  }

  return (
    <div
      className={`splitter ${className}`}
      role="separator"
      aria-orientation="horizontal"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      tabIndex={0}
      onPointerDown={(e) => {
        dragging.current = true;
        last.current = e.clientY;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={move}
      onPointerUp={() => {
        dragging.current = false;
      }}
      onPointerCancel={() => {
        dragging.current = false;
      }}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown") onDelta(16);
        else if (e.key === "ArrowUp") onDelta(-16);
        else if (e.key === "Home") onReset();
      }}
    >
      <span />
    </div>
  );
}

export function EditorApp() {
  const name = useEditor((s) => s.doc.name);
  const frame = useEditor((s) => s.frame);
  const fps = useEditor((s) => s.doc.fps);
  const playing = useEditor((s) => s.playing);
  const loop = useEditor((s) => s.doc.loop);
  const panel = useEditor((s) => s.panel);
  const pendingDeleteId = useEditor((s) => s.pendingDeleteId);
  const status = useEditor((s) => s.status);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const doc = useEditor((s) => s.doc);
  const fileRef = useRef<HTMLInputElement>(null);
  const studioRef = useRef<HTMLElement>(null);
  const [pref, setPref] = useState<LayoutPref | null>(null);
  const [viewport, setViewport] = useState({ h: 800, wide: false });
  const layout = displayedLayout(pref ?? { timeline: 96, dock: 168, focus: false, tuned: false }, viewport.h, viewport.wide);
  const focusRef = useRef(false);
  focusRef.current = layout.focus;

  useEffect(() => {
    setPref(loadLayout());
  }, []);

  useEffect(() => {
    if (pref) saveLayout(pref);
  }, [pref]);

  useEffect(() => {
    const el = studioRef.current;
    if (!el) return;
    const measure = () => {
      const pad = parseFloat(getComputedStyle(el).paddingBottom) || 0;
      const next = {
        h: el.clientHeight - pad,
        wide: window.matchMedia("(min-width: 960px)").matches,
      };
      setViewport((cur) => (cur.h === next.h && cur.wide === next.wide ? cur : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const mq = window.matchMedia("(min-width: 960px)");
    mq.addEventListener("change", measure);
    return () => {
      ro.disconnect();
      mq.removeEventListener("change", measure);
    };
  }, []);

  function resizePreview(dy: number) {
    setPref((cur) => {
      const base = cur ?? loadLayout();
      const visual = displayedLayout(base, viewport.h, viewport.wide);
      return displayedLayout(nudgePreview({ ...visual, tuned: true }, dy, viewport.wide), viewport.h, viewport.wide);
    });
  }

  function resizeDock(dy: number) {
    setPref((cur) => {
      const base = cur ?? loadLayout();
      const visual = displayedLayout(base, viewport.h, viewport.wide);
      return displayedLayout(nudgeDock({ ...visual, tuned: true }, dy), viewport.h, viewport.wide);
    });
  }

  useEffect(() => {
    useEditor.getState().loadSaved();
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const s = useEditor.getState();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c") {
        e.preventDefault();
        s.copyKeyframes();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "v") {
        e.preventDefault();
        s.pasteKeyframes();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (s.selectedKfId) {
          e.preventDefault();
          s.deleteKeyframe();
        }
      } else if (e.key === "Escape" && focusRef.current) {
        setPref((cur) => ({ ...(cur ?? loadLayout()), focus: false }));
      } else if (e.key === " ") {
        e.preventDefault();
        s.togglePlay();
        if (!s.playing) void playback.audio?.play();
        else playback.audio?.pause();
      } else if (e.key === "ArrowRight") s.step(1);
      else if (e.key === "ArrowLeft") s.step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (playing) void playback.audio?.play().catch(() => undefined);
    else playback.audio?.pause();
  }, [playing]);

  async function exportVideo() {
    const canvas = document.querySelector(".preview canvas") as HTMLCanvasElement | null;
    if (!canvas || typeof MediaRecorder === "undefined") {
      useEditor.getState().flash("Este navegador não grava vídeo. Exporte o PNG ou o JSON.");
      return;
    }
    const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9") ? "video/webm;codecs=vp9" : "video/webm";
    const stream = canvas.captureStream(doc.fps);
    const rec = new MediaRecorder(stream, { mimeType: mime });
    const chunks: Blob[] = [];
    rec.ondataavailable = (ev) => {
      if (ev.data.size) chunks.push(ev.data);
    };
    const done = new Promise<void>((resolve) => {
      rec.onstop = () => resolve();
    });
    const state = useEditor.getState();
    state.setFrame(0);
    state.setPlaying(true);
    rec.start();
    useEditor.getState().flash("Gravando a volta…");
    await new Promise((r) => setTimeout(r, ((doc.duration / doc.fps) * 1000) / Math.max(0.25, doc.speed) + 200));
    state.setPlaying(false);
    rec.stop();
    await done;
    download(`${doc.name.replace(/\s+/g, "-").toLowerCase()}.webm`, new Blob(chunks, { type: "video/webm" }));
    useEditor.getState().setPanel("none");
    useEditor.getState().flash("Vídeo exportado");
  }

  function exportFrame() {
    const canvas = document.querySelector(".preview canvas") as HTMLCanvasElement | null;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (blob) download(`${doc.name}-quadro.png`, blob);
    });
  }

  return (
    <main
      ref={studioRef}
      className={layout.focus ? "studio focus" : "studio"}
      style={{ ["--timeline-h" as string]: `${Math.round(layout.timeline)}px`, ["--dock-h" as string]: `${Math.round(layout.dock)}px` }}
    >
      <header className="topbar">
        <span className="mark" aria-hidden />
        <input
          className="name-input"
          aria-label="Nome do projeto"
          value={name}
          onChange={(e) => useEditor.getState().patchDoc({ name: e.target.value })}
        />
        <button className="icon-btn" aria-label="Desfazer" disabled={!canUndo} onClick={() => useEditor.getState().undo()}>
          <Undo2 size={18} />
        </button>
        <button className="icon-btn" aria-label="Refazer" disabled={!canRedo} onClick={() => useEditor.getState().redo()}>
          <Redo2 size={18} />
        </button>
        <button className="icon-btn" aria-label="Salvar projeto" onClick={() => useEditor.getState().save()}>
          <Save size={18} />
        </button>
        <button className="icon-btn" aria-label="Exportar" onClick={() => useEditor.getState().setPanel("export")}>
          <Download size={18} />
        </button>
        <button className="icon-btn" aria-label="Configurações" onClick={() => useEditor.getState().setPanel("settings")}>
          <Settings size={18} />
        </button>
      </header>

      <PreviewStage focus={layout.focus} onToggleFocus={() => setPref((cur) => ({ ...(cur ?? loadLayout()), focus: !layout.focus }))} />

      <div className="transport">
        <button className="icon-btn" aria-label="Quadro anterior" onClick={() => useEditor.getState().step(-1)}>
          <SkipBack size={18} />
        </button>
        <button
          className="icon-btn active"
          aria-label={playing ? "Pausar" : "Reproduzir"}
          onClick={() => {
            const next = !useEditor.getState().playing;
            useEditor.getState().setPlaying(next);
            const audio = playback.audio;
            if (!audio) return;
            if (next) {
              void playback.ctx?.resume();
              void audio.play().catch(() => undefined);
            } else {
              audio.pause();
            }
          }}
        >
          {playing ? <Pause size={18} /> : <Play size={18} />}
        </button>
        <button className="icon-btn" aria-label="Próximo quadro" onClick={() => useEditor.getState().step(1)}>
          <SkipForward size={18} />
        </button>
        <span className="timecode">{timecode(frame, fps)}</span>
        <button className={loop ? "text-btn active" : "text-btn"} onClick={() => useEditor.getState().updateDoc({ loop: !loop })}>
          Loop
        </button>
      </div>

      <Splitter
        className="splitter-a"
        label="Redimensionar visualização"
        value={layout.timeline}
        min={72}
        max={300}
        onDelta={resizePreview}
        onReset={() => setPref((cur) => ({ ...(cur ?? loadLayout()), tuned: false, focus: false }))}
      />
      <Timeline />
      <Splitter
        className="splitter-b"
        label="Redimensionar propriedades"
        value={layout.dock}
        min={0}
        max={560}
        onDelta={resizeDock}
        onReset={() => setPref((cur) => ({ ...(cur ?? loadLayout()), tuned: false, focus: false }))}
      />
      <Dock />

      {(panel === "settings" || panel === "export") && (
        <div className="sheet" role="dialog" aria-label={panel === "settings" ? "Configurações" : "Exportar"}>
          <div className="sheet-head">
            <h2>{panel === "settings" ? "Configurações" : "Exportar"}</h2>
            <button className="icon-btn" aria-label="Fechar" onClick={() => useEditor.getState().setPanel("none")}>
              <X size={18} />
            </button>
          </div>
          {panel === "settings" ? <SettingsForm doc={doc} /> : <ExportMenu onVideo={exportVideo} onFrame={exportFrame} onOpen={() => fileRef.current?.click()} />}
        </div>
      )}
      <input
        ref={fileRef}
        hidden
        type="file"
        accept="application/json"
        suppressHydrationWarning
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            const parsed = JSON.parse(await file.text()) as Doc;
            useEditor.getState().importDoc(parsed);
            useEditor.getState().setPanel("none");
          } catch {
            useEditor.getState().flash("JSON inválido");
          }
        }}
      />
      {status ? <div className="status" role="status">{status}</div> : null}
      {pendingDeleteId ? <DeleteDialog layerId={pendingDeleteId} /> : null}
    </main>
  );
}

function DeleteDialog({ layerId }: { layerId: string }) {
  const name = useEditor((s) => s.doc.layers.find((layer) => layer.id === layerId)?.name ?? "esta camada");
  return (
    <div className="confirm-back">
      <div className="confirm" role="dialog" aria-modal="true" aria-label="Excluir camada">
        <h2>Excluir camada</h2>
        <p>
          Excluir <strong>{name}</strong>? Os keyframes dela saem. As partes ligadas a ela passam para o pai.
        </p>
        <div className="confirm-actions">
          <button className="text-btn" onClick={() => useEditor.getState().cancelDelete()}>
            Cancelar
          </button>
          <button className="text-btn danger" onClick={() => useEditor.getState().deleteLayer()}>
            Excluir
          </button>
        </div>
      </div>
    </div>
  );
}

function commitRange(patch: Partial<Doc>) {
  return {
    onPointerDown: () => useEditor.getState().begin(),
    onPointerUp: () => useEditor.getState().end(),
    onPointerCancel: () => useEditor.getState().end(),
    onChange: (e: ChangeEvent<HTMLInputElement>) => useEditor.getState().updateDoc({ ...patch, ...(patch.bpm != null ? { bpm: Number(e.target.value) } : patch.duration != null ? { duration: Number(e.target.value) } : { fps: Number(e.target.value) }) }),
  };
}

function SettingsForm({ doc }: { doc: Doc }) {
  return (
    <>
      <label className="field plain">
        BPM
        <input type="range" min={70} max={190} step={1} value={doc.bpm} {...commitRange({ bpm: doc.bpm })} />
        <b>{doc.bpm}</b>
      </label>
      <label className="field plain">
        Quadros
        <input type="range" min={24} max={192} step={1} value={doc.duration} {...commitRange({ duration: doc.duration })} />
        <b>{doc.duration}</b>
      </label>
      <label className="field plain">
        FPS
        <input type="range" min={12} max={30} step={1} value={doc.fps} {...commitRange({ fps: doc.fps })} />
        <b>{doc.fps}</b>
      </label>
      <div className="swatches">
        {BACKGROUNDS.map((tone) => (
          <button
            key={tone.id}
            className={doc.bg === tone.value ? "tone on" : "tone"}
            data-tone={tone.id}
            aria-label={`Fundo ${tone.label}`}
            onClick={() => useEditor.getState().updateDoc({ bg: tone.value })}
          />
        ))}
      </div>
      <button className="text-btn" onClick={() => useEditor.getState().resetView()}>
        Resetar enquadramento
      </button>
    </>
  );
}

function ExportMenu({ onVideo, onFrame, onOpen }: { onVideo: () => void; onFrame: () => void; onOpen: () => void }) {
  return (
    <div className="menu-list">
      <button
        className="text-btn"
        onClick={() => {
          const { doc } = useEditor.getState();
          const blob = new Blob([JSON.stringify(doc)], { type: "application/json" });
          download(`${doc.name}.json`, blob);
        }}
      >
        Baixar projeto JSON
      </button>
      <button className="text-btn" onClick={onOpen}>
        Abrir projeto JSON
      </button>
      <button className="text-btn" onClick={onFrame}>
        Exportar quadro PNG
      </button>
      <button className="text-btn" onClick={onVideo}>
        Exportar animação WebM
      </button>
    </div>
  );
}
