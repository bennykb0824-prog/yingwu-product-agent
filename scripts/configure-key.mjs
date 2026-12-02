import { randomBytes, createCipheriv } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
// Input is deliberately not echoed. Secret is never a command-line argument.
const silent = new Writable({ write(_chunk, _encoding, cb) { cb(); } });
const rl = createInterface({ input: process.stdin, output: silent, terminal: true });
process.stdout.write('Paste Dify app API key (hidden), then press Enter: ');
const secret = (await rl.question('')).trim().replace(/^<|>$/g, ''); rl.close();
if (!/^app-[A-Za-z0-9]+$/.test(secret)) throw new Error('Invalid app key');
const key=randomBytes(32), iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',key,iv);
const encrypted=Buffer.concat([cipher.update(secret,'utf8'),cipher.final()]);
writeFileSync('.env.local',`DIFY_API_KEY_ENCRYPTED=${Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64')}\nDIFY_ENCRYPTION_KEY=${key.toString('base64')}\n`,{mode:0o600});
console.log('\nSaved encrypted server-only credentials to .env.local.');
