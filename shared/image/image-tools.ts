import JSZip from 'jszip';

export type RasterTarget = 'png' | 'jpeg' | 'webp' | 'avif' | 'ico' | 'icns';

export function detectSupportedImageEncoders(): Record<'png' | 'jpeg' | 'webp' | 'avif', boolean> {
  if (typeof document === 'undefined') {
    return { png: true, jpeg: true, webp: true, avif: false };
  }
  const c = document.createElement('canvas');
  c.width = 2;
  c.height = 2;
  const check = (mime: string) => {
    try {
      return c.toDataURL(mime).startsWith(`data:${mime}`);
    } catch {
      return false;
    }
  };
  return {
    png: true,
    jpeg: true,
    webp: check('image/webp'),
    avif: check('image/avif'),
  };
}

export function sanitizeSvg(svgText: string): string {
  return svgText
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

async function fileToCanvas(
  file: File,
  opts?: { width?: number; height?: number; bgColor?: string }
): Promise<HTMLCanvasElement> {
  let imgUrl = '';
  if (file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')) {
    const raw = await file.text();
    const clean = sanitizeSvg(raw);
    const svgBlob = new Blob([clean], { type: 'image/svg+xml;charset=utf-8' });
    imgUrl = URL.createObjectURL(svgBlob);
  } else {
    imgUrl = URL.createObjectURL(file);
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Không thể giải mã tệp ảnh "${file.name}".`));
      el.src = imgUrl;
    });

    const w = opts?.width || img.naturalWidth || 512;
    const h = opts?.height || img.naturalHeight || 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    if (opts?.bgColor && opts.bgColor !== 'transparent') {
      ctx.fillStyle = opts.bgColor;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);
    return canvas;
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

async function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (!b) reject(new Error(`Trình duyệt không hỗ trợ xuất định dạng ${mime}.`));
        else resolve(b);
      },
      mime,
      quality
    );
  });
}

export async function buildIcoFromCanvas(sourceCanvas: HTMLCanvasElement, sizes = [16, 32, 48, 64, 128, 256]): Promise<Blob> {
  const pngBuffers: { size: number; bytes: Uint8Array }[] = [];

  for (const s of sizes) {
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceCanvas, 0, 0, s, s);
    const blob = await canvasToBlob(c, 'image/png', 1);
    pngBuffers.push({ size: s, bytes: new Uint8Array(await blob.arrayBuffer()) });
  }

  const headerSize = 6 + pngBuffers.length * 16;
  const totalSize = headerSize + pngBuffers.reduce((acc, p) => acc + p.bytes.length, 0);
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);

  view.setUint16(0, 0, true); // reserved
  view.setUint16(2, 1, true); // ICO type
  view.setUint16(4, pngBuffers.length, true);

  let offset = headerSize;
  pngBuffers.forEach((entry, idx) => {
    const base = 6 + idx * 16;
    out[base] = entry.size >= 256 ? 0 : entry.size;
    out[base + 1] = entry.size >= 256 ? 0 : entry.size;
    out[base + 2] = 0;
    out[base + 3] = 0;
    view.setUint16(base + 4, 1, true); // color planes
    view.setUint16(base + 6, 32, true); // bits per pixel
    view.setUint32(base + 8, entry.bytes.length, true);
    view.setUint32(base + 12, offset, true);
    out.set(entry.bytes, offset);
    offset += entry.bytes.length;
  });

  return new Blob([out], { type: 'image/x-icon' });
}

export async function buildIcnsFromCanvas(sourceCanvas: HTMLCanvasElement): Promise<Blob> {
  // macOS ICNS PNG-chunk format (ic07=128, ic08=256, ic09=512)
  const specs: Array<{ type: string; size: number }> = [
    { type: 'ic07', size: 128 },
    { type: 'ic08', size: 256 },
    { type: 'ic09', size: 512 },
  ];
  const chunks: Uint8Array[] = [];
  let payloadLen = 0;

  for (const spec of specs) {
    const c = document.createElement('canvas');
    c.width = spec.size;
    c.height = spec.size;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceCanvas, 0, 0, spec.size, spec.size);
    const blob = await canvasToBlob(c, 'image/png', 1);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const chunk = new Uint8Array(8 + bytes.length);
    for (let i = 0; i < 4; i++) chunk[i] = spec.type.charCodeAt(i);
    new DataView(chunk.buffer).setUint32(4, 8 + bytes.length, false);
    chunk.set(bytes, 8);
    chunks.push(chunk);
    payloadLen += chunk.length;
  }

  const out = new Uint8Array(8 + payloadLen);
  out.set([0x69, 0x63, 0x6e, 0x73], 0); // 'icns'
  new DataView(out.buffer).setUint32(4, 8 + payloadLen, false);
  let pos = 8;
  for (const ch of chunks) {
    out.set(ch, pos);
    pos += ch.length;
  }
  return new Blob([out], { type: 'image/icns' });
}

export async function convertImageFile(
  file: File,
  target: RasterTarget,
  opts: { quality?: number; maxWidth?: number; bgColor?: string } = {}
): Promise<{ blob: Blob; filename: string }> {
  const baseName = file.name.replace(/\.[^.]+$/, '');
  const canvas = await fileToCanvas(file, {
    bgColor: target === 'jpeg' ? opts.bgColor || '#FFFFFF' : opts.bgColor,
  });

  // Optional resize keeping aspect ratio
  let finalCanvas = canvas;
  if (opts.maxWidth && opts.maxWidth > 0 && canvas.width > opts.maxWidth) {
    const ratio = opts.maxWidth / canvas.width;
    const resized = document.createElement('canvas');
    resized.width = opts.maxWidth;
    resized.height = Math.max(1, Math.round(canvas.height * ratio));
    const rctx = resized.getContext('2d')!;
    rctx.imageSmoothingEnabled = true;
    rctx.imageSmoothingQuality = 'high';
    rctx.drawImage(canvas, 0, 0, resized.width, resized.height);
    finalCanvas = resized;
  }

  if (target === 'ico') {
    const blob = await buildIcoFromCanvas(finalCanvas);
    return { blob, filename: `${baseName}.ico` };
  }
  if (target === 'icns') {
    const blob = await buildIcnsFromCanvas(finalCanvas);
    return { blob, filename: `${baseName}.icns` };
  }

  const mimeMap: Record<'png' | 'jpeg' | 'webp' | 'avif', string> = {
    png: 'image/png',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    avif: 'image/avif',
  };
  const ext = target === 'jpeg' ? 'jpg' : target;
  const blob = await canvasToBlob(finalCanvas, mimeMap[target], opts.quality ?? 0.9);
  return { blob, filename: `${baseName}.${ext}` };
}

export async function packageFilesAsZip(items: Array<{ filename: string; blob: Blob }>): Promise<Blob> {
  const zip = new JSZip();
  const seen = new Map<string, number>();
  for (const item of items) {
    const key = item.filename.toLowerCase();
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    let safePath = item.filename;
    if (count > 0) {
      const dotIdx = item.filename.lastIndexOf('.');
      const slashIdx = item.filename.lastIndexOf('/');
      if (dotIdx > slashIdx) {
        safePath = `${item.filename.slice(0, dotIdx)}-${count + 1}${item.filename.slice(dotIdx)}`;
      } else {
        safePath = `${item.filename}-${count + 1}`;
      }
    }
    zip.file(safePath, item.blob);
  }
  return zip.generateAsync({ type: 'blob' });
}

/**
 * Pure-JS Chroma / Color-Key background removal with soft edge feathering
 */
export function removeBackgroundChroma(
  srcCanvas: HTMLCanvasElement,
  keyHex: string,
  tolerance: number,
  feather: number
): HTMLCanvasElement {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;
  ctx.drawImage(srcCanvas, 0, 0);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  const cleanHex = keyHex.replace('#', '');
  const kr = parseInt(cleanHex.slice(0, 2), 16) || 255;
  const kg = parseInt(cleanHex.slice(2, 4), 16) || 255;
  const kb = parseInt(cleanHex.slice(4, 6), 16) || 255;

  const maxDist = Math.max(1, tolerance * 2.55);
  const featherBand = Math.max(1, feather * 2.55);

  for (let i = 0; i < data.length; i += 4) {
    const dr = data[i] - kr;
    const dg = data[i + 1] - kg;
    const db = data[i + 2] - kb;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);

    if (dist <= maxDist) {
      data[i + 3] = 0;
    } else if (dist < maxDist + featherBand) {
      const alphaScale = (dist - maxDist) / featherBand;
      data[i + 3] = Math.round(data[i + 3] * alphaScale);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return out;
}

/**
 * Pure-JS multi-pass harmonic diffusion inpainting for masked watermark removal
 */
export function inpaintMaskedRegions(
  srcCanvas: HTMLCanvasElement,
  maskCanvas: HTMLCanvasElement,
  iterations = 40
): HTMLCanvasElement {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;
  ctx.drawImage(srcCanvas, 0, 0);

  const imgData = ctx.getImageData(0, 0, w, h);
  const maskData = maskCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const pixels = imgData.data;

  // Build list of masked pixel indices
  const maskedIndices: number[] = [];
  const isMasked = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (maskData[i * 4 + 3] > 20) {
      isMasked[i] = 1;
      maskedIndices.push(i);
    }
  }

  if (maskedIndices.length === 0) return out;

  // Multi-pass inward neighbor averaging (boundary-first harmonic diffusion)
  const copy = new Float32Array(pixels.length);
  for (let i = 0; i < pixels.length; i++) copy[i] = pixels[i];

  for (let iter = 0; iter < iterations; iter++) {
    for (let k = 0; k < maskedIndices.length; k++) {
      const pIdx = maskedIndices[k];
      const x = pIdx % w;
      const y = (pIdx - x) / w;

      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let weightSum = 0;

      const neighbors = [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
        [x - 1, y - 1],
        [x + 1, y - 1],
        [x - 1, y + 1],
        [x + 1, y + 1],
      ];

      for (const [nx, ny] of neighbors) {
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        const nIdx = ny * w + nx;
        // Give unmasked boundary pixels stronger anchor weight
        const weight = isMasked[nIdx] ? 1 : 3.5;
        const off = nIdx * 4;
        rSum += copy[off] * weight;
        gSum += copy[off + 1] * weight;
        bSum += copy[off + 2] * weight;
        weightSum += weight;
      }

      if (weightSum > 0) {
        const off = pIdx * 4;
        copy[off] = rSum / weightSum;
        copy[off + 1] = gSum / weightSum;
        copy[off + 2] = bSum / weightSum;
      }
    }
  }

  for (const pIdx of maskedIndices) {
    const off = pIdx * 4;
    pixels[off] = Math.round(copy[off]);
    pixels[off + 1] = Math.round(copy[off + 1]);
    pixels[off + 2] = Math.round(copy[off + 2]);
  }

  ctx.putImageData(imgData, 0, 0);
  return out;
}
