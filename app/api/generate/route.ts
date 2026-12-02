import { randomUUID } from 'node:crypto';
import { API_BASE, apiKey, imageToken, publicImageUrl } from '@/lib/secret';
import { readSSE } from '@/lib/sse';
export const runtime = 'nodejs';
export const maxDuration = 300;
const ratios = ['1:1','3:4','4:3','2:3','3:2','16:9','9:16'];
const scenes = ['两种都要','纯商品展示场景','人机交互场景'];
export async function POST(req: Request) {
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== (req.headers.get('host') || new URL(req.url).host)) return Response.json({ error: '请求来源无效' }, { status: 403 });
  if (Number(req.headers.get('content-length')) > 3400000) return Response.json({ error: '图片需小于 3 MB' }, { status: 413 });
  let form: FormData;
  try { form = await req.formData(); } catch { return Response.json({ error: '无法读取上传内容' }, { status: 400 }); }
  const file = form.get('image');
  const ratio = String(form.get('ratio')), scene = String(form.get('scene')), count = Number(form.get('count'));
  const prompt = String(form.get('prompt') || '').trim();
  if (!(file instanceof File) || !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 3000000 || file.size === 0) return Response.json({ error: '请上传 3 MB 以内的 JPG、PNG 或 WebP 图片' }, { status: 400 });
  if (!ratios.includes(ratio) || !scenes.includes(scene) || !Number.isInteger(count) || count < 1 || count > 4 || prompt.length > 2000) return Response.json({ error: '请检查尺寸、场景和数量，描述最多 2000 字' }, { status: 400 });
  let secret: string;
  try { secret = apiKey(); } catch { return Response.json({ error: '服务端配置尚未完成' }, { status: 503 }); }
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 285000);
  req.signal.addEventListener('abort', () => abort.abort(), { once: true });
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (data: object) => { if (!closed) { try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`)); } catch { closed = true; abort.abort(); } } };
      const heartbeat = setInterval(() => send({ type: 'heartbeat' }), 15000);
      const seen = new Set<string>();
      const addImage = (raw: string) => {
        const url = publicImageUrl(raw.replace(/&amp;/g, '&'));
        if (!url) return false;
        const parsed = new URL(url);
        // Dify emits the same file with fresh nonce/sign values in several events.
        const identity = /(^|\.)dify\.ai$/.test(parsed.hostname) && parsed.pathname.startsWith('/files/') ? parsed.origin + parsed.pathname : url;
        if (seen.has(identity)) return false;
        seen.add(identity);
        send({ type: 'image', url: `/api/image?token=${imageToken(url, ratio)}` });
        return true;
      };
      const extractImages = (value: unknown, fileContext = false, accept: (url: string) => void = addImage): void => {
        if (typeof value === 'string') {
          for (const match of value.matchAll(/(?:https?:\/\/|\/files\/)[^\s"'<>()[\]{}\\]+/g)) {
            const candidate = match[0];
            if (/\.(png|jpe?g|webp|gif|avif)(\?|$)/i.test(candidate) || /\/files\/tools\//.test(candidate)) accept(candidate);
          }
          if (/^(https?:\/\/|\/files\/)/.test(value) && (fileContext || /\.(png|jpe?g|webp|gif|avif)(\?|$)/i.test(value) || /\/files\/[^\s]+/.test(value))) accept(value);
        } else if (Array.isArray(value)) value.forEach(v => extractImages(v, fileContext, accept));
        else if (value && typeof value === 'object') {
          const obj = value as Record<string, unknown>;
          const isImage = obj.type === 'image' || String(obj.mime_type || '').startsWith('image/');
          for (const [k, v] of Object.entries(obj)) extractImages(v, isImage && k === 'url' || /^(images?|image_urls?|files)$/.test(k), accept);
        }
      };
      try {
        const user = `yingwu-${randomUUID()}`;
        send({ type: 'progress', stage: 'upload', label: '正在上传商品图' });
        const upload = new FormData(); upload.set('file', file); upload.set('user', user);
        const uploaded = await fetch(`${API_BASE}/files/upload`, { method: 'POST', headers: { Authorization: `Bearer ${secret}` }, body: upload, signal: abort.signal });
        if (!uploaded.ok) throw new Error(uploaded.status === 401 ? 'Dify 授权失败，请检查服务端密钥' : `商品图上传失败（${uploaded.status}），请重试`);
        const { id } = await uploaded.json();
        if (!id) throw new Error('图片上传未返回文件编号');
        send({ type: 'progress', stage: 'analyze', label: '正在读取商品与创作要求' });
        // One requested image per independent Chatflow run makes quantity and mixed scenes reliable.
        const jobs = Array.from({ length: count }, (_, index) => async () => {
          const jobScene = scene === '两种都要' && count > 1 ? scenes[index % 2 + 1] : scene;
          let accepted = false;
          const collect = (url: string) => { if (!accepted) accepted = addImage(url); };
          for (let attempt = 0; attempt < 2; attempt++) {
          const response = await fetch(`${API_BASE}/chat-messages`, {
            method: 'POST', headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' }, signal: abort.signal,
            body: JSON.stringify({ inputs: { product_image: { type: 'image', transfer_method: 'local_file', upload_file_id: id }, ratio, scene: jobScene, count: 1 }, query: `请根据上传的商品图生成 1 张 ${ratio} 的商品场景图，场景类型：${jobScene}。这是整组 ${count} 张中的第 ${index + 1} 张。只生成一幅独立完整的画面，不要拼图。保持商品外观、品牌和细节一致。${prompt ? `补充要求：${prompt}` : ''}`, user, response_mode: 'streaming', conversation_id: '', auto_generate_name: false })
          });
          if (!response.ok || !response.body) throw new Error(`生成服务暂时不可用（${response.status}），请稍后重试`);
          let answer = '', finished = false, workflowError = '';
          await readSSE(response.body, event => {
            const data = event.data || {};
            if (event.event === 'node_started') {
              const title = String(data.title || '场景创作').slice(0, 80);
              send({ type: 'progress', stage: /提示词|方案|识|输入|条件/.test(title) ? 'analyze' : /图|生成|绘|image|render|http|迭代/i.test(title) ? 'generate' : 'analyze', label: `第 ${index + 1}/${count} 张 · ${title}` });
            }
            if (event.event === 'message' || event.event === 'agent_message') answer += event.answer || '';
            if (event.event === 'message_replace') answer = event.answer || '';
            if (event.event === 'message_file' && event.type === 'image') extractImages(event.url, true, collect);
            if (event.event === 'workflow_finished') {
              extractImages(data.outputs, false, collect);
              extractImages(data.files, true, collect);
              if (data.status === 'succeeded') finished = true;
              if (data.status === 'failed' || data.status === 'stopped') workflowError = '生成流程未完成，请稍后重试';
            }
            if (event.event === 'node_finished' && data.node_type === 'tool') extractImages(data.outputs, false, collect);
            if (event.event === 'message_end') { finished = true; extractImages(event.files, true, collect); }
            if (event.event === 'error') throw new Error(`Dify 生成失败（${String(event.code || 'unknown').replace(/[^\w-]/g,'')}）`);
          });
          extractImages(answer, false, collect);
          if (workflowError) throw new Error(workflowError);
          if (!finished) throw new Error('生成连接中断，请重新生成');
          if (accepted) return;
          if (attempt === 0) send({ type: 'progress', stage: 'generate', label: `第 ${index + 1}/${count} 张暂未出图，正在补充生成` });
          }
          throw new Error('生成工具仍未返回图片，请稍后重试');
        });
        const results = await Promise.allSettled(jobs.map(run => run()));
        const failed = results.find(result => result.status === 'rejected');
        if (failed?.status === 'rejected') throw new Error(`${seen.size ? `已完成 ${seen.size}/${count} 张，可先下载；其余图片：` : ''}${failed.reason instanceof Error ? failed.reason.message : '生成失败，请稍后重试'}`);
        send({ type: 'done', count: seen.size, requested: count, message: seen.size === count ? `已完成 ${seen.size} 张商品场景图。选一张喜欢的，下载原图吧。` : `已收到 ${seen.size} 张图片（请求 ${count} 张）。请查看结果，必要时重新生成。` });
      } catch (error) {
        console.error('generation_failed', error instanceof Error ? error.name : 'UnknownError');
        send({ type: 'error', message: abort.signal.aborted ? '生成超时或连接已断开，请稍后重试' : error instanceof Error ? error.message : '生成失败，请稍后重试' });
      } finally { clearTimeout(timer); clearInterval(heartbeat); if (!closed) { closed = true; controller.close(); } }
    },
    cancel() { abort.abort(); clearTimeout(timer); }
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' } });
}
