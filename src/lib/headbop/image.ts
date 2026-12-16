export interface ImportedImage {
  src: string;
  w: number;
  h: number;
}

function paint(source: CanvasImageSource, sw: number, sh: number): ImportedImage {
  const max = 720;
  const scale = Math.min(1, max / Math.max(sw, sh, 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const webp = canvas.toDataURL("image/webp", 0.82);
  if (webp.startsWith("data:image/webp")) return { src: webp, w: canvas.width, h: canvas.height };
  return { src: canvas.toDataURL("image/png"), w: canvas.width, h: canvas.height };
}

function readFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function loadHtmlImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image"));
    img.src = src;
  });
}

export async function fileToImage(file: File): Promise<ImportedImage> {
  try {
    const bmp = await createImageBitmap(file);
    try {
      return paint(bmp, bmp.width, bmp.height);
    } finally {
      bmp.close();
    }
  } catch {
    const src = await readFile(file);
    const img = await loadHtmlImage(src);
    return paint(img, img.naturalWidth, img.naturalHeight);
  }
}
