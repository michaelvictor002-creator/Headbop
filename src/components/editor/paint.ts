import { posedValue, type Doc, type Layer, type ViewState } from "@/lib/headbop/model";
import { solveWorld } from "@/lib/headbop/rig";

const cache = new Map<string, HTMLImageElement>();

export function warmImage(src: string) {
  if (cache.has(src)) return cache.get(src)!;
  const img = new Image();
  img.src = src;
  cache.set(src, img);
  return img;
}

function round(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawBody(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#1a1d27";
  round(ctx, 62, 24, 132, 156, 28);
  ctx.fill();
  ctx.fillStyle = "#12141b";
  round(ctx, 76, 36, 104, 78, 18);
  ctx.fill();
  ctx.fillStyle = "#c5cad3";
  round(ctx, 52, 164, 68, 100, 22);
  ctx.fill();
  round(ctx, 128, 172, 74, 90, 20);
  ctx.fill();
}

function drawNeck(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#b7bcc6";
  round(ctx, 8, 4, 38, 40, 10);
  ctx.fill();
  ctx.fillStyle = "rgba(77,141,255,0.35)";
  round(ctx, 14, 8, 26, 28, 8);
  ctx.fill();
}

function drawHead(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#c8ced6";
  ctx.beginPath();
  ctx.ellipse(84, 92, 62, 70, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#9ea6b2";
  ctx.beginPath();
  ctx.ellipse(108, 96, 28, 58, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#d15b6c";
  ctx.beginPath();
  ctx.ellipse(78, 128, 12, 6, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(77,141,255,0.55)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(84, 92, 62, 70, -0.08, 0, Math.PI * 2);
  ctx.stroke();
}

function drawShoulder(ctx: CanvasRenderingContext2D, layer: Layer) {
  const { w, h } = layer.size;
  ctx.fillStyle = "#8b93a3";
  round(ctx, w * 0.06, h * 0.16, w * 0.88, h * 0.7, Math.min(12, h * 0.35));
  ctx.fill();
  ctx.fillStyle = "rgba(77,141,255,0.35)";
  round(ctx, w * 0.22, h * 0.32, w * 0.48, h * 0.36, 6);
  ctx.fill();
}

function drawArm(ctx: CanvasRenderingContext2D, layer: Layer) {
  const { w, h } = layer.size;
  ctx.fillStyle = "#c5cad3";
  round(ctx, w * 0.16, 0, w * 0.68, h, Math.min(14, w * 0.4));
  ctx.fill();
  ctx.fillStyle = "#9aa1ad";
  round(ctx, w * 0.28, h * 0.06, w * 0.4, h * 0.42, 8);
  ctx.fill();
}

function drawHand(ctx: CanvasRenderingContext2D, layer: Layer) {
  const { w, h } = layer.size;
  ctx.fillStyle = "#d7dce4";
  round(ctx, w * 0.06, h * 0.22, w * 0.88, h * 0.7, 10);
  ctx.fill();
  ctx.fillStyle = "#9aa1ad";
  ctx.fillRect(w * 0.18, h * 0.06, w * 0.12, h * 0.28);
  ctx.fillRect(w * 0.38, 0, w * 0.12, h * 0.3);
  ctx.fillRect(w * 0.58, h * 0.06, w * 0.12, h * 0.26);
}

function drawEye(ctx: CanvasRenderingContext2D, layer: Layer, right: boolean) {
  const { w, h } = layer.size;
  ctx.fillStyle = "#10141c";
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2, w * 0.46, h * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  if (right) {
    ctx.fillStyle = "#8a6bff";
    round(ctx, w * 0.12, h * 0.36, w * 0.76, h * 0.28, 4);
    ctx.fill();
  } else {
    ctx.fillStyle = "#39e7ff";
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, w * 0.22, h * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f4fdff";
    ctx.beginPath();
    ctx.ellipse(w * 0.58, h * 0.38, w * 0.08, h * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawHair(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#0e1118";
  ctx.beginPath();
  ctx.moveTo(20, 96);
  ctx.lineTo(8, 48);
  ctx.lineTo(36, 70);
  ctx.lineTo(48, 12);
  ctx.lineTo(78, 58);
  ctx.lineTo(102, 8);
  ctx.lineTo(124, 54);
  ctx.lineTo(156, 16);
  ctx.lineTo(168, 78);
  ctx.lineTo(150, 118);
  ctx.lineTo(30, 120);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(138,107,255,0.95)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = "rgba(77,141,255,0.8)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(48, 20);
  ctx.lineTo(62, 70);
  ctx.stroke();
}

function drawProcedural(ctx: CanvasRenderingContext2D, layer: Layer) {
  if (layer.kind === "body") drawBody(ctx);
  else if (layer.kind === "neck") drawNeck(ctx);
  else if (layer.kind === "head") drawHead(ctx);
  else if (layer.kind === "shoulderL" || layer.kind === "shoulderR") drawShoulder(ctx, layer);
  else if (layer.kind === "armL" || layer.kind === "armR") drawArm(ctx, layer);
  else if (layer.kind === "handL" || layer.kind === "handR") drawHand(ctx, layer);
  else if (layer.kind === "eyeL" || layer.kind === "eyeR") drawEye(ctx, layer, layer.kind === "eyeR");
  else if (layer.kind === "hair") drawHair(ctx);
  else {
    ctx.fillStyle = "rgba(77,141,255,0.12)";
    ctx.fillRect(0, 0, layer.size.w, layer.size.h);
    ctx.strokeStyle = layer.color;
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, layer.size.w - 2, layer.size.h - 2);
  }
}

export interface PaintExtras {
  selectedId: string;
  view: ViewState;
  bass: number;
  joints: boolean;
  smooth: Record<string, Record<string, number>>;
}

export function drawScene(
  ctx: CanvasRenderingContext2D,
  cssW: number,
  cssH: number,
  doc: Doc,
  frame: number,
  extras: PaintExtras,
) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  ctx.fillStyle = doc.bg;
  ctx.fillRect(0, 0, cssW, cssH);

  ctx.save();
  ctx.translate(cssW / 2, cssH / 2);
  ctx.rotate(extras.view.rot);
  ctx.scale(extras.view.zoom, extras.view.zoom);
  ctx.translate(extras.view.panX, extras.view.panY);
  ctx.translate(-cssW / 2, -cssH / 2);

  ctx.strokeStyle = "rgba(255,255,255,0.05)";
  ctx.beginPath();
  ctx.moveTo(24, cssH * 0.78);
  ctx.lineTo(cssW - 24, cssH * 0.78);
  ctx.stroke();

  const poses = solveWorld(doc, frame, extras.bass, extras.smooth);

  for (const layer of doc.layers) {
    if (!layer.visible) continue;
    const pose = poses.get(layer.id);
    if (!pose) continue;

    ctx.save();
    ctx.translate(cssW / 2 + pose.x, cssH / 2 + pose.y);
    ctx.rotate((pose.rot * Math.PI) / 180);
    const nod = (pose.tilt * Math.PI) / 180;
    ctx.transform(1, 0, Math.sin(nod) * 0.4, Math.max(0.35, Math.cos(nod)), 0, 0);
    const ax = posedValue(layer, "anchorX", frame, 1);
    const ay = posedValue(layer, "anchorY", frame, 1);
    ctx.scale(pose.scale, pose.scaleY || pose.scale);
    ctx.translate(-ax * layer.size.w, -ay * layer.size.h);

    const slots = layer.images?.length
      ? layer.images
      : layer.image
        ? [{ id: "legacy", src: layer.image }]
        : [];
    const active = slots.find((slot) => slot.id === layer.activeImageId) ?? slots[slots.length - 1];
    let drew = false;
    if (active) {
      const img = warmImage(active.src);
      if (img.complete && img.naturalWidth > 0) {
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(img, 0, 0, layer.size.w, layer.size.h);
        drew = true;
      }
    }
    if (!drew) drawProcedural(ctx, layer);

    if (layer.id === extras.selectedId) {
      ctx.strokeStyle = "#8a6bff";
      ctx.lineWidth = 2;
      ctx.strokeRect(0, 0, layer.size.w, layer.size.h);
      ctx.fillStyle = "#4d8dff";
      ctx.beginPath();
      ctx.arc(ax * layer.size.w, ay * layer.size.h, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  if (extras.joints) {
    ctx.save();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(77,141,255,0.9)";
    for (const layer of doc.layers) {
      if (!layer.parentId) continue;
      const child = poses.get(layer.id);
      const parent = poses.get(layer.parentId);
      if (!child || !parent) continue;
      ctx.beginPath();
      ctx.moveTo(cssW / 2 + parent.x, cssH / 2 + parent.y);
      ctx.lineTo(cssW / 2 + child.x, cssH / 2 + child.y);
      ctx.stroke();
    }
    for (const layer of doc.layers) {
      if (!layer.visible) continue;
      const pose = poses.get(layer.id);
      if (!pose) continue;
      ctx.fillStyle = layer.id === extras.selectedId ? "#8a6bff" : "#4d8dff";
      ctx.beginPath();
      ctx.arc(cssW / 2 + pose.x, cssH / 2 + pose.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

export function layerPoint(layer: Layer, doc: Doc, frame: number, cssW: number, cssH: number) {
  const pose = solveWorld(doc, frame).get(layer.id);
  return {
    x: cssW / 2 + (pose?.x ?? layer.home.x),
    y: cssH / 2 + (pose?.y ?? layer.home.y),
  };
}

export function screenToWorld(sx: number, sy: number, cssW: number, cssH: number, view: ViewState) {
  let x = sx - cssW / 2;
  let y = sy - cssH / 2;
  const c = Math.cos(-view.rot);
  const s = Math.sin(-view.rot);
  const xr = x * c - y * s;
  const yr = x * s + y * c;
  x = xr / view.zoom - view.panX;
  y = yr / view.zoom - view.panY;
  return { x: x + cssW / 2, y: y + cssH / 2 };
}
