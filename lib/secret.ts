import 'server-only';
import { createDecipheriv, createHmac, timingSafeEqual } from 'node:crypto';
export const API_BASE = 'https://api.dify.ai/v1';
function wrappingKey() {
  const key = Buffer.from(process.env.DIFY_ENCRYPTION_KEY || '', 'base64');
  if (key.length !== 32) throw new Error('服务端密钥尚未配置');
  return key;
}
export function apiKey() {
  const packed = Buffer.from(process.env.DIFY_API_KEY_ENCRYPTED || '', 'base64');
  if (packed.length < 29) throw new Error('服务端密钥尚未配置');
  const decipher = createDecipheriv('aes-256-gcm', wrappingKey(), packed.subarray(0, 12));
  decipher.setAuthTag(packed.subarray(12, 28));
  return Buffer.concat([decipher.update(packed.subarray(28)), decipher.final()]).toString('utf8');
}
export function publicImageUrl(value: string) {
  try {
    const url = new URL(value, 'https://api.dify.ai');
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !host.includes('.') || /^\d/.test(host) || host.includes(':') || /(^|\.)(localhost|local|internal|test|invalid)$/.test(host)) return null;
    return url.href;
  } catch { return null; }
}
export function imageToken(url: string, ratio: string) {
  const payload = Buffer.from(JSON.stringify({ url, ratio, exp: Date.now() + 86400000 })).toString('base64url');
  const sig = createHmac('sha256', wrappingKey()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}
export function verifyImageToken(token: string) {
  const [payload, sig] = token.split('.');
  if (!payload || !sig || token.length > 16000) throw new Error('图片链接无效');
  const expected = createHmac('sha256', wrappingKey()).update(payload).digest();
  const actual = Buffer.from(sig, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error('图片链接无效');
  const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
  if (data.exp < Date.now()) throw new Error('图片链接已过期，请重新生成');
  const url = publicImageUrl(data.url);
  if (!url) throw new Error('图片地址无效');
  return { url, ratio: String(data.ratio || "1:1") };
}
