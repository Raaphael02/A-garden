const MAX_RAW_FILE_BYTES = 16 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 960;
const JPEG_QUALITY = 0.82;

export async function readAndCompressPhotoFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Bitte wähle eine Bilddatei (JPG, PNG oder WebP) aus.');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Das Bild ist größer als 16 MB. Bitte wähle ein kleineres Foto.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Bilddaten konnten nicht gelesen werden.'));
      }
    };
    reader.onerror = () => {
      reject(new Error('Fehler beim Einlesen der Bilddatei.'));
    };
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error('Das Bild konnte nicht dekodiert werden.'));
    image.src = rawDataUrl;
  });

  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) {
    throw new Error('Ungültige Bildabmessungen.');
  }

  const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(srcW, srcH));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return rawDataUrl;
  }

  ctx.drawImage(img, 0, 0, targetW, targetH);

  try {
    return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  } catch {
    throw new Error('Das Foto konnte nicht für den Browser komprimiert werden.');
  }
}
