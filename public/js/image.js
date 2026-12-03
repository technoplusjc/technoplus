/* Procesamiento de imágenes en el navegador: valida, redimensiona y
   convierte a WebP (miniatura 400 px + grande hasta 800 px). */

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen.')); };
    img.src = url;
  });
}

function toBlob(canvas, quality = 0.82) {
  return new Promise((resolve) => {
    if (canvas.toBlob) canvas.toBlob((b) => resolve(b), 'image/webp', quality);
    else resolve(null);
  });
}

function draw(img, max) {
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  return canvas;
}

export async function processImage(file) {
  if (!file) throw new Error('Selecciona una imagen.');
  if (!TYPES.includes(file.type)) throw new Error('Formato no válido. Usa JPG, PNG o WebP.');
  if (file.size > MAX_BYTES) throw new Error('La imagen supera 5 MB. Comprímela antes de subirla.');

  const { img, url } = await loadImage(file);
  try {
    const largeCanvas = draw(img, 800);
    const thumbCanvas = draw(img, 400);
    const [largeBlob, thumbBlob] = await Promise.all([
      toBlob(largeCanvas, 0.86),
      toBlob(thumbCanvas, 0.82),
    ]);
    if (!largeBlob || !thumbBlob) throw new Error('Tu navegador no pudo convertir la imagen a WebP.');
    return {
      largeBlob,
      thumbBlob,
      largeUrl: largeCanvas.toDataURL('image/webp', 0.86),
      thumbUrl: thumbCanvas.toDataURL('image/webp', 0.82),
      width: img.naturalWidth,
      height: img.naturalHeight,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
