/**
 * Vercel rejects request bodies over 4.5 MB before the app sees them, so files
 * are fitted under this limit in the browser: photos are scaled down, anything
 * else gets a clear message.
 */
export const MAX_UPLOAD_MB = 4;

async function compressImage(file: File, maxBytes: number): Promise<File> {
  if (!file.type.startsWith('image/') || file.size <= maxBytes) return file;
  try {
    const bmp = await createImageBitmap(file);
    const maxDim = 2000;
    const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    for (const q of [0.82, 0.72, 0.62, 0.52]) {
      const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', q));
      if (!blob) break;
      if (blob.size <= maxBytes || q === 0.52) {
        const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
        return new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() });
      }
    }
    return file;
  } catch { return file; }
}

/** Returns a file that fits the upload limit, or throws a message for the user. */
export async function prepareUpload(file: File, maxMb = MAX_UPLOAD_MB): Promise<File> {
  const ready = await compressImage(file, maxMb * 1024 * 1024);
  if (ready.size > maxMb * 1024 * 1024) {
    throw new Error(`"${file.name}" is larger than ${maxMb} MB. ${file.type === 'application/pdf' ? 'Save the PDF at a smaller size or split it.' : 'Choose a smaller file.'}`);
  }
  return ready;
}
