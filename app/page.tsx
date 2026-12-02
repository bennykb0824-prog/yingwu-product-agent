'use client';
import { useEffect, useRef, useState } from 'react';
import { Aperture, Plus, ImagePlus, X, ChevronDown, Check, Download, LoaderCircle, Sparkles, MessageSquare, PanelLeftOpen, RotateCcw, ScanLine, Images, SlidersHorizontal } from 'lucide-react';
import { compressImage } from '@/lib/compress';
import { readSSE } from '@/lib/sse';
type Turn = { id: string; prompt: string; preview: string; ratio: string; scene: string; count: number; status: 'working'|'done'|'error'; label: string; stage: string; images: string[]; message: string; started: number; elapsed?: number };
type Chat = { id: string; title: string; turns: Turn[] };
const ratios = ['1:1','3:4','4:3','2:3','3:2','16:9','9:16'];
const scenes = ['两种都要','纯商品展示场景','人机交互场景'];
const suggestions = [{ icon: '☀', title: '自然光下的日常', text: '温暖自然光，简洁生活场景，营造真实而有质感的氛围' }, { icon: '◈', title: '极简高质感大片', text: '极简影棚风格，柔和阴影，突出商品材质与细节' }, { icon: '✳', title: '让商品融入生活', text: '自然的人物与商品互动，真实生活方式摄影，突出使用体验' }];
function Mark({ small = false }: { small?: boolean }) { return <div className={`mark ${small ? 'small' : ''}`}><Aperture size={small ? 22 : 30} strokeWidth={1.7}/></div>; }
export default function Page() {
  const [chats, setChats] = useState<Chat[]>([]);
  const [active, setActive] = useState('');
  const [prompt, setPrompt] = useState('');
  const [ratio, setRatio] = useState('1:1');
  const [scene, setScene] = useState(scenes[0]);
  const [count, setCount] = useState(2);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [originalSize, setOriginalSize] = useState(0);
  const [compressing, setCompressing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sidebar, setSidebar] = useState(false);
  const [tick, setTick] = useState(Date.now());
  const [drag, setDrag] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const uploadVersion = useRef(0);
  const turns = chats.find(c => c.id === active)?.turns || [];
  useEffect(() => { if (!busy) return; const id = setInterval(() => setTick(Date.now()), 1000); return () => clearInterval(id); }, [busy]);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [turns.length, turns.at(-1)?.images.length]);
  async function selectFile(selected?: File) {
    if (!selected || busy) return;
    const version = ++uploadVersion.current;
    setCompressing(true); setError('');
    try {
      const compressed = await compressImage(selected);
      if (version !== uploadVersion.current) return;
      setFile(compressed); setOriginalSize(selected.size); setPreview(URL.createObjectURL(compressed));
    } catch (e) { setError(e instanceof Error ? e.message : '图片读取失败'); }
    finally { if (version === uploadVersion.current) setCompressing(false); if (fileInput.current) fileInput.current.value = ''; }
  }
  function newChat() { if (busy) return; setActive(''); setPrompt(''); setError(''); setFile(null); setPreview(''); setSidebar(false); }
  async function reuse(turn: Turn) {
    setCompressing(true); setError('');
    try {
      const blob = await fetch(turn.preview).then(r => { if (!r.ok) throw new Error(); return r.blob(); });
      setFile(new File([blob], 'product.jpg', { type: blob.type })); setOriginalSize(blob.size);
      setPrompt(turn.prompt); setRatio(turn.ratio); setScene(turn.scene); setCount(turn.count); setPreview(turn.preview);
      textarea.current?.focus();
    } catch { setError('原图已不可用，请重新上传'); }
    finally { setCompressing(false); }
  }
  async function generate() {
    if (busy || compressing) return;
    if (!file) { setError('先上传一张商品图，就可以开始创作了'); fileInput.current?.click(); return; }
    const chatId = active || crypto.randomUUID();
    const turnId = crypto.randomUUID();
    const text = prompt.trim() || '为这张商品图创作新的场景';
    const turn: Turn = { id: turnId, prompt: text, preview, ratio, scene, count, status: 'working', label: '正在准备商品图', stage: 'upload', images: [], message: '', started: Date.now() };
    setChats(prev => active ? prev.map(c => c.id === chatId ? { ...c, turns: [...c.turns, turn] } : c) : [{ id: chatId, title: text.slice(0, 18), turns: [turn] }, ...prev]);
    setActive(chatId); setBusy(true); setError(''); setPrompt(''); setTick(Date.now()); setSidebar(false);
    const update = (fn: (t: Turn) => Turn) => setChats(prev => prev.map(c => c.id === chatId ? { ...c, turns: c.turns.map(t => t.id === turnId ? fn(t) : t) } : c));
    let terminal = false;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 295000);
    try {
      const form = new FormData(); form.set('image', file); form.set('ratio', ratio); form.set('scene', scene); form.set('count', String(count)); form.set('prompt', text);
      const response = await fetch('/api/generate', { method: 'POST', body: form, signal: controller.signal });
      if (!response.ok) { const body = await response.json().catch(() => null); throw new Error(body?.error || `请求失败（${response.status}）`); }
      if (!response.body) throw new Error('浏览器未收到生成流');
      await readSSE(response.body, data => {
        if (data.type === 'progress') update(t => ({ ...t, label: data.label, stage: ['upload','analyze','generate'][Math.max(['upload','analyze','generate'].indexOf(t.stage), ['upload','analyze','generate'].indexOf(data.stage))] }));
        if (data.type === 'image') update(t => ({ ...t, images: t.images.includes(data.url) ? t.images : [...t.images, data.url] }));
        if (data.type === 'done') { terminal = true; update(t => ({ ...t, status: 'done', message: data.message, elapsed: Math.round((Date.now() - t.started)/1000) })); }
        if (data.type === 'error') { terminal = true; update(t => ({ ...t, status: 'error', message: data.message })); }
      });
      if (!terminal) throw new Error('连接意外中断，请重试');
    } catch (e) { update(t => ({ ...t, status: 'error', message: e instanceof Error && e.name !== 'AbortError' ? e.message : '等待超时，请稍后重试' })); }
    finally { clearTimeout(timeout); setBusy(false); }
  }
  return <div className="app-shell">
    {sidebar && <button className="scrim" aria-label="关闭侧栏" onClick={() => setSidebar(false)}/>}
    <aside className={`sidebar ${sidebar ? 'open' : ''}`}>
      <a className="brand" href="/" aria-label="映物首页"><Mark small/><span>映物<span className="brand-en">YINGWU</span></span></a>
      <button className="new-chat" onClick={newChat} disabled={busy}><Plus size={18}/>开启新创作<span>＋</span></button>
      <div className="nav-label">工作空间</div>
      <button className="nav-item selected" onClick={() => {setSidebar(false);textarea.current?.focus();}}><Sparkles size={18}/>商品图 Agent<span className="beta">BETA</span></button>
      <div className="history-label">本次创作</div>
      <div className="history-list">{chats.length ? chats.map(chat => <button disabled={busy} key={chat.id} className={`history-item ${active === chat.id ? 'active' : ''}`} onClick={() => {setActive(chat.id);setSidebar(false);}}><MessageSquare size={15}/><span>{chat.title}</span></button>) : <p className="history-empty">你的灵感，会从这里开始</p>}</div>
      <div className="sidebar-bottom"><div className="mini-art"><span className="art-orbit"/><Sparkles size={22}/></div><strong>好商品，值得好画面。</strong><p>从一张照片，到无限可能。</p><div className="workspace-profile"><div className="avatar">Y</div><div>我的创作空间<small>Product Photo Studio</small></div><span className="profile-dot"/></div></div>
    </aside>
    <main className="workspace">
      <header className="topbar"><div><button className="mobile-menu icon-button" onClick={() => setSidebar(!sidebar)} aria-label="打开侧栏"><PanelLeftOpen size={20}/></button><span className="breadcrumb">创作空间</span><span className="separator">/</span><span className="page-name">商品图 Agent</span></div><div className="top-right"><span className="live-dot"/>为商品注入想象<span className="top-avatar">Y</span></div></header>
      <div className={`conversation ${turns.length ? 'has-turns' : ''}`}>
        {!turns.length ? <section className="welcome"><div className="eyebrow"><span/>YOUR PRODUCT, REIMAGINED</div><h1>让好商品，<br/>被<span className="highlight">一眼看见<svg viewBox="0 0 240 12" aria-hidden="true"><path d="M3 9C58 0 160 0 236 5"/></svg></span>。</h1><p className="intro">上传一张商品照，把场景交给想象。<br/>你的 AI 视觉搭档，随时准备开拍。</p><div className="welcome-art" aria-hidden="true"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="glass-card"><Aperture size={64} strokeWidth={1}/><span>MAKE IT<br/>STAND OUT.</span></div><div className="floating-star">✳</div><div className="tiny-star">✦</div></div><div className="ideas-title"><span>从一点灵感开始</span><span>也可以直接说出你的想法</span></div><div className="ideas">{suggestions.map(s => <button className="idea" key={s.title} onClick={() => {setPrompt(s.text);textarea.current?.focus();}}><span className="idea-icon">{s.icon}</span><span>{s.title}</span><Plus size={15}/></button>)}</div></section> : <div className="turns">{turns.map(turn => <article className="turn" key={turn.id}>
        <div className="user-message"><div className="user-content"><img src={turn.preview} alt="上传的商品原图"/><div><p>{turn.prompt}</p><div className="request-tags"><span>{turn.ratio}</span><span>{turn.scene}</span><span>{turn.count} 张</span></div></div></div><div className="user-avatar">Y</div></div>
        <div className="agent-message"><Mark small/><div className="agent-content"><div className="agent-heading">映物<span>视觉创作搭档</span>{turn.status === 'done' && <small>{turn.elapsed} 秒</small>}</div>
          {turn.status === 'working' ? <div className="progress-card" aria-live="polite"><div className="progress-top"><LoaderCircle size={18} className="spin"/><strong>{turn.label}</strong><span>{Math.max(0, Math.round((tick-turn.started)/1000))}s</span></div><p>正在为商品寻找更好的表达，通常需要 1–2 分钟。</p><div className="steps">{[{key:'upload',label:'上传商品',Icon:ImagePlus},{key:'analyze',label:'构思场景',Icon:ScanLine},{key:'generate',label:'生成画面',Icon:Images}].map((s, i) => {const stageIndex=['upload','analyze','generate'].indexOf(turn.stage);return <div key={s.key} className={`step ${stageIndex >= i ? 'reached' : ''}`}>{stageIndex > i ? <Check size={15}/> : <s.Icon size={15}/>}<span>{s.label}</span></div>;})}</div><div className="progress-line"/></div> : <p className={turn.status === 'error' ? 'error-text' : 'answer'} role={turn.status === 'error' ? 'alert' : undefined}>{turn.message}</p>}
          {!!turn.images.length && <div className="image-wall">{turn.images.map((url, i) => <figure className="result" key={url}><a href={url} target="_blank" rel="noreferrer" aria-label={`查看第 ${i+1} 张原图`}><img src={url} alt={`生成的商品场景图 ${i+1}`} style={{aspectRatio:turn.ratio.replace(':','/')}} onError={e => {e.currentTarget.alt='图片加载失败，请点击下载重试';}}/></a><figcaption><span>场景 {String(i+1).padStart(2,'0')}<small>{turn.ratio}</small></span><a className="download" href={`${url}&download=1&index=${i+1}`} download aria-label={`下载第 ${i+1} 张图片`}><Download size={15}/>下载</a></figcaption></figure>)}</div>}
          {turn.status !== 'working' && <div className="result-footer">{turn.status === 'done' && <span><Check size={14}/>创作完成 · 建议及时下载保存</span>}<button disabled={busy} onClick={() => void reuse(turn)}><RotateCcw size={14}/>{turn.status === 'error' ? '编辑后重试' : '再创作一组'}</button></div>}
        </div></div></article>)}<div ref={bottom}/></div>}
      </div>
      <div className="composer-area"><div className={`composer ${drag ? 'dragging' : ''}`} onDragOver={e=>{e.preventDefault();setDrag(true);}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);void selectFile(e.dataTransfer.files[0]);}}>
        {(preview || compressing) && <div className="attachment-row">{compressing ? <div className="attachment-processing"><LoaderCircle size={18} className="spin"/>正在为照片压缩与优化…</div> : <div className="attachment"><img src={preview} alt="待生成商品图"/><div><strong>商品参考图</strong><small>{(file!.size/1000000).toFixed(2)} MB · 已优化{originalSize>3000000 ? `（原图 ${(originalSize/1000000).toFixed(1)} MB）` : ''}</small></div><button disabled={busy} aria-label="移除商品图" onClick={()=>{setFile(null);setPreview('');}}><X size={15}/></button></div>}</div>}
        <textarea ref={textarea} value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder={turns.length ? '继续描述你的想法，试试新的光线或场景…' : '描述你想要的画面，或者直接上传商品图…'} aria-label="创作要求" maxLength={2000} disabled={busy} onKeyDown={e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();void generate();}}}/>
        <div className="composer-toolbar"><div className="composer-tools"><input ref={fileInput} className="file-input" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" onChange={e=>void selectFile(e.target.files?.[0])}/><button className="upload-button" onClick={()=>fileInput.current?.click()} disabled={busy||compressing} aria-label="上传商品图"><ImagePlus size={19}/><span>商品图</span></button><span className="tool-divider"/><label className="select-wrap"><span className="ratio-icon"/><select aria-label="图片尺寸" value={ratio} onChange={e=>setRatio(e.target.value)} disabled={busy}>{ratios.map(r=><option key={r}>{r}</option>)}</select><ChevronDown size={12}/></label><label className="select-wrap scene-select"><SlidersHorizontal size={15}/><select aria-label="场景类型" value={scene} onChange={e=>setScene(e.target.value)} disabled={busy}>{scenes.map(s=><option key={s}>{s}</option>)}</select><ChevronDown size={12}/></label><label className="select-wrap count-select"><Images size={15}/><select aria-label="生成数量" value={count} onChange={e=>setCount(Number(e.target.value))} disabled={busy}>{[1,2,3,4].map(n=><option value={n} key={n}>{n} 张</option>)}</select><ChevronDown size={12}/></label></div><button className="generate" disabled={busy||compressing} onClick={()=>void generate()}>{busy ? <LoaderCircle size={16} className="spin"/> : <Sparkles size={16}/>}<span>{busy ? '创作中' : '生成'}</span></button></div>
      </div>{error && <p className="composer-error" role="alert">{error}</p>}<div className="composer-note"><span>支持拖入商品照 · 自动压缩至 3 MB 以内</span><span>⌘ / Ctrl + Enter 生成</span></div><p className="footer-note">每一个好商品，都有不止一种打开方式。<span>映物 YINGWU</span></p></div>
    </main>
  </div>;
}
