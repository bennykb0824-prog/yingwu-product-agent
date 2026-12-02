const LIMIT = 3000000;
export async function compressImage(file: File): Promise<File> {
  if (file.size > 60000000) throw new Error('照片过大，请选择 60 MB 以内的图片');
  let source: Blob = file;
  if (/heic|heif/i.test(file.type + file.name)) {
    const { default: heic2any } = await import('heic2any');
    const converted = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.9 });
    source = Array.isArray(converted) ? converted[0] : converted;
  }
  const objectUrl = URL.createObjectURL(source);
  try {
    const img = new Image();
    img.src = objectUrl;
    await img.decode().catch(() => { throw new Error('无法读取这张照片，请换一张 JPG、PNG、WebP 或 HEIC 图片'); });
    let scale = Math.min(1, 2560 / Math.max(img.naturalWidth, img.naturalHeight));
    for (let round = 0; round < 6; round++) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('浏览器无法处理图片');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.9, 0.78, 0.64, 0.5]) {
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (blob && blob.size <= LIMIT) return new File([blob], 'product.jpg', { type: 'image/jpeg' });
      }
      scale *= 0.72;
    }
    throw new Error('压缩未能达到 3 MB，请选择较小的图片');
  } finally { URL.revokeObjectURL(objectUrl); }
}
