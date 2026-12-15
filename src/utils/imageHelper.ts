/**
 * Compresses an uploaded image file via Canvas so base64 payloads remain lightweight.
 */
export async function compressImageFile(
  file: File,
  maxDimension = 900,
  quality = 0.82
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    reader.readAsDataURL(file);
  });

  if (typeof document === 'undefined' || !file.type.startsWith('image/')) {
    return dataUrl;
  }

  // Keep small files (< 120KB) as-is to avoid unnecessary re-encoding of tiny PNG logos
  if (file.size <= 120 * 1024) {
    return dataUrl;
  }

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        // Preserve transparency for PNG when reasonably small, otherwise export JPEG
        const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        let compressed = canvas.toDataURL(outputType, quality);
        if (outputType === 'image/png' && compressed.length > 260 * 1024) {
          compressed = canvas.toDataURL('image/jpeg', quality);
        }
        resolve(compressed.length < dataUrl.length ? compressed : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
