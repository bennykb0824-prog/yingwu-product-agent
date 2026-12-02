import sharp from 'sharp';
import { apiKey, publicImageUrl, verifyImageToken } from '@/lib/secret';
export const runtime = 'nodejs';
export const maxDuration = 60;
export async function GET(req: Request) {
  try {
    const params = new URL(req.url).searchParams;
    const verified = verifyImageToken(params.get('token') || '');
    let url = verified.url;
    let response: Response | undefined;
    for (let hop = 0; hop < 4; hop++) {
      response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(45000), headers: new URL(url).hostname === 'api.dify.ai' ? { Authorization: `Bearer ${apiKey()}` } : {} });
      if (response.status >= 300 && response.status < 400) {
        const next = publicImageUrl(new URL(response.headers.get('location') || '', url).href);
        if (!next) throw new Error('图片地址无效');
        url = next;
      } else break;
    }
    const type = response?.headers.get('content-type') || '';
    if (!response?.ok || !/^image\/(png|jpeg|webp|gif|avif)/.test(type)) return Response.json({ error: '图片暂时无法加载，请稍后重试' }, { status: 502 });
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 30000000) throw new Error('图片过大');
    const metadata = await sharp(bytes).metadata();
    const [rw, rh] = verified.ratio.split(':').map(Number);
    if (!metadata.width || !metadata.height || !rw || !rh) throw new Error('图片无效');
    const unit = Math.floor(Math.min(metadata.width / rw, metadata.height / rh));
    const output = await sharp(bytes).rotate().resize(unit * rw, unit * rh, { fit: 'cover', position: 'centre' }).png().toBuffer();
    // Streaming avoids the Vercel buffered-response size limit for large PNGs.
    const body = new ReadableStream({ start(controller) { for (let offset = 0; offset < output.length; offset += 65536) controller.enqueue(output.subarray(offset, offset + 65536)); controller.close(); } });
    return new Response(body, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff', ...(params.has('download') ? { 'Content-Disposition': `attachment; filename="yingwu-${params.get('index')?.replace(/\D/g, '') || 'image'}.png"` } : {}) } });
  } catch { return Response.json({ error: '图片链接无效或已过期，请在生成后及时下载' }, { status: 400 }); }
}
