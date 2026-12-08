import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowLeftRight, Camera, Check, ChevronRight, CircleAlert, CloudOff, ImagePlus, Layers, LoaderCircle, Maximize2, Minus, Plus, RefreshCw, ScanLine, Sparkles, UploadCloud, X } from 'lucide-react'
import { Button } from './components/ui/button'
import { connect, errorText, restore, type Config, type Health, type Result } from './api'

type InstallPrompt = Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>}
function useUrl(blob:Blob|null|undefined) {
  const [url,setUrl]=useState('')
  useEffect(()=>{ if(!blob){setUrl('');return} const next=URL.createObjectURL(blob);setUrl(next);return()=>URL.revokeObjectURL(next) },[blob])
  return url
}
function formatTime(n:number) {return n<60?n.toFixed(1)+' s':Math.floor(n/60)+'m '+Math.floor(n%60)+'s'}
function Comparison({file,result}:{file:File;result:Result}) {
  const original=useUrl(file), restored=useUrl(result.blob)
  const [slider,setSlider]=useState(50),[zoom,setZoom]=useState(1)
  const [mode,setMode]=useState<'slider'|'side'>('slider')
  const viewport=useRef<HTMLDivElement>(null)
  useEffect(()=>{setSlider(50);setZoom(1);viewport.current?.scrollTo(0,0)},[file,result])
  return <div>
    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
      <div className="segmented"><button aria-pressed={mode==='slider'} onClick={()=>setMode('slider')}>Slider</button><button aria-pressed={mode==='side'} onClick={()=>setMode('side')}>Side by side</button></div>
      <div className="flex items-center gap-1">
        <Button variant="ghost" aria-label="Zoom out" onClick={()=>setZoom(z=>Math.max(1,z-.5))} disabled={zoom===1}><Minus size={16}/></Button>
        <span className="text-xs tabular-nums text-muted">{Math.round(zoom*100)}%</span>
        <Button variant="ghost" aria-label="Zoom in" onClick={()=>setZoom(z=>Math.min(3,z+.5))} disabled={zoom===3}><Plus size={16}/></Button>
        <Button variant="ghost" aria-label="Reset zoom" onClick={()=>{setZoom(1);viewport.current?.scrollTo(0,0)}}><Maximize2 size={16}/></Button>
      </div>
    </div>
    <div ref={viewport} className="image-viewport" tabIndex={0} aria-label="Scrollable image comparison">
      <div style={{width:zoom*100+'%'}} className="comparison-inner">
        {mode==='slider'?<div className="relative overflow-hidden rounded-lg bg-white">
          <img src={original} className="block w-full" alt="Original whiteboard"/>
          <img src={restored} className="absolute inset-0 h-full w-full object-fill" style={{clipPath:'inset(0 '+(100-slider)+'% 0 0)'}} alt="Restored whiteboard"/>
          <div className="absolute top-0 bottom-0 bg-white w-[2px] pointer-events-none" style={{left:slider+'%'}}><div className="slider-knob"><ArrowLeftRight size={16}/></div></div>
          <span className="image-label left-2">Restored</span><span className="image-label right-2">Original</span>
        </div>:<div className="grid grid-cols-2 gap-2"><div><p className="image-heading">Original</p><img src={original} alt="Original whiteboard"/></div><div><p className="image-heading">Restored</p><img src={restored} alt="Restored whiteboard"/></div></div>}
      </div>
    </div>
    {mode==='slider'&&<label className="mt-3 flex gap-3 items-center text-xs text-muted"><span>Original</span><input className="w-full accent-moss" type="range" min="0" max="100" value={slider} onChange={e=>setSlider(+e.target.value)} aria-label="Amount of restored image visible"/><span>Restored</span></label>}
    <p className="text-xs text-muted mt-2">Zoom in, then scroll or swipe to inspect small strokes. The comparison aligns the resized restoration to the original display.</p>
  </div>
}
function ResultTab({result,active,recommended,onClick}:{result:Result;active:boolean;recommended:boolean;onClick:()=>void}) {
  const url=useUrl(result.blob)
  return <button className={'result-tab '+(active?'selected':'')} aria-pressed={active} onClick={onClick}>
    <img src={url} alt="" loading="lazy"/><span><strong>{result.model.name}</strong>{recommended&&<small className="research-label">Validation-selected</small>}<small>{formatTime(result.inference??result.elapsed)} · {result.width??'?'} × {result.height??'?'}</small></span>{active&&<Check size={16}/>}
  </button>
}
export default function App(){
  const [file,setFile]=useState<File|null>(null),[config,setConfig]=useState<Config|null>(null),[health,setHealth]=useState<Health|null>(null)
  const [connection,setConnection]=useState('Connecting to the inference server…'),[connected,setConnected]=useState(false),[checking,setChecking]=useState(false)
  const [selected,setSelected]=useState('all'),[results,setResults]=useState<Result[]>([]),[active,setActive]=useState('')
  const [errors,setErrors]=useState<string[]>([]),[uploadError,setUploadError]=useState(''),[busy,setBusy]=useState(false),[current,setCurrent]=useState(''),[finished,setFinished]=useState(0),[total,setTotal]=useState(0)
  const [elapsed,setElapsed]=useState(0),[drag,setDrag]=useState(false),[install,setInstall]=useState<InstallPrompt|null>(null)
  const fileInput=useRef<HTMLInputElement>(null),cameraInput=useRef<HTMLInputElement>(null),stop=useRef(false),running=useRef(false),manualChoice=useRef(false)
  const original=useUrl(file),result=results.find(r=>r.model.id===active)||results[0],downloadUrl=useUrl(result?.blob)
  const recommended=config?.models.find(m=>m.id===config.research_default)
  const compareRun=total>1
  const isRecommended=result?.model.id===config?.research_default
  async function check() {
    setChecking(true)
    try{const data=await connect();setConfig(data.config);setHealth(data.health);setConnected(true);setConnection('Inference server connected');setSelected(old=>old==='all'||data.config.models.some(m=>m.id===old)?old:data.config.default_model)}
    catch(e){setConnected(false);setConnection(errorText(e))}
    finally{setChecking(false)}
  }
  useEffect(()=>{void check();const installHandler=(e:Event)=>{e.preventDefault();setInstall(e as InstallPrompt)};const installed=()=>setInstall(null);window.addEventListener('beforeinstallprompt',installHandler);window.addEventListener('appinstalled',installed);return()=>{window.removeEventListener('beforeinstallprompt',installHandler);window.removeEventListener('appinstalled',installed)}},[])
  useEffect(()=>{if(!busy)return;const start=Date.now();setElapsed(0);const id=window.setInterval(()=>setElapsed((Date.now()-start)/1000),1000);return()=>clearInterval(id)},[busy])
  function accept(f?:File){if(!f||running.current)return;setUploadError('');if(f.size>12*1024*1024){setUploadError('Choose an image smaller than 12 MiB.');return}if(!['image/jpeg','image/png','image/webp'].includes(f.type)&&!(f.type===''&&/\.(jpe?g|png|webp)$/i.test(f.name))){setUploadError('Use a JPEG, PNG or WebP photograph.');return}setFile(f);setResults([]);setActive('');setErrors([]);setFinished(0);setTotal(0)}
  function clear(){if(running.current)return;setFile(null);setResults([]);setActive('');setErrors([]);setUploadError('');setFinished(0);setTotal(0)}
  async function run(){
    if(!file||!config||!connected||running.current)return
    const priority=(id:string)=>id===config.default_model?0:id===config.research_default?1:2
    const models=selected==='all'?[...config.models].sort((a,b)=>priority(a.id)-priority(b.id)):config.models.filter(m=>m.id===selected)
    if(!models.length)return
    running.current=true;stop.current=false;manualChoice.current=false;setBusy(true);setErrors([]);setResults([]);setActive('');setFinished(0);setTotal(models.length)
    try {for(const m of models){if(stop.current)break;setCurrent(m.name)
      try{const next=await restore(file,m);setResults(old=>[...old,next]);setActive(old=>!manualChoice.current&&m.id===config.research_default?m.id:old||m.id)}
      catch(e){setErrors(old=>[...old,m.name+': '+errorText(e)])}
      finally{setFinished(n=>n+1)}
    }} finally {running.current=false;setBusy(false);setCurrent('')}
  }
  return <div className="min-h-screen">
    <header className="topbar"><div className="mx-auto max-w-[1360px] flex items-center justify-between gap-3 px-4 sm:px-7 py-4">
      <div className="flex items-center gap-3"><span className="brand-icon"><ScanLine size={23}/></span><div><div className="font-extrabold text-[20px] tracking-tight leading-none">Clearboard<span className="text-moss">.</span></div><div className="text-[11px] text-muted mt-1">Whiteboard restoration</div></div></div>
      <div className="flex items-center gap-2">{install&&<Button variant="outline" onClick={async()=>{await install.prompt();await install.userChoice;setInstall(null)}}><ArrowDownToLine size={16}/><span className="hidden sm:inline">Install app</span></Button>}<span className={'connection '+(connected?'online':'offline')} title={connection}><span/>{checking?'Checking':connected?'Connected':'Offline'}</span><Button variant="ghost" aria-label="Reconnect to backend" onClick={()=>void check()} disabled={checking}><RefreshCw size={16} className={checking?'animate-spin':''}/></Button></div>
    </div></header>
    <main className="mx-auto max-w-[1360px] px-4 sm:px-7 py-7 lg:py-10">
      <div className="hero"><div className="eyebrow"><Sparkles size={14}/> IMAGE RESTORATION WORKSPACE</div><h1>Make whiteboard writing easier to read.</h1><p>Capture or upload a whiteboard photograph once. Compare three restoration approaches and download the result that preserves your writing best.</p><div className="hero-meta"><span>3 model families</span><span>Compare with original</span><span>PNG export</span></div></div>
      {!connected&&<div className="notice mb-5" role="alert"><CloudOff size={20}/><div><strong>Inference server unavailable</strong><p>{connection}. Start the FastAPI backend, then use the reconnect button. The interface can open offline; restoration requires the server.</p></div></div>}
      {connected&&config&&<div className="profile mb-5"><span className="flex gap-2 items-center"><span className="status-dot"/><strong>{config.profile==='preview'?'CPU preview':config.profile==='research'?'Research settings':config.profile}</strong><span className="hidden sm:inline">· {health?.device} · {config.settings.max_edge}px maximum edge</span></span><span>{config.profile==='preview'?'Reduced-resolution local testing':'Configured backend inference'}</span></div>}
      <div className="workspace">
        <aside className="space-y-4">
          <section className="panel"><div className="section-title"><span>01</span><h2>Input photograph</h2></div>
            <input ref={fileInput} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Upload photograph" onChange={e=>{accept(e.target.files?.[0]);e.target.value=''}} disabled={busy}/>
            <input ref={cameraInput} className="sr-only" type="file" accept="image/*" capture="environment" aria-label="Capture photograph" onChange={e=>{accept(e.target.files?.[0]);e.target.value=''}} disabled={busy}/>
            {file?<div className="input-preview"><img src={original} alt="Selected whiteboard"/><div className="flex justify-between items-center gap-2 px-3 py-2"><div className="min-w-0"><div className="truncate text-sm font-semibold">{file.name}</div><div className="text-xs text-muted">{(file.size/1024/1024).toFixed(2)} MiB</div></div><Button variant="ghost" aria-label="Remove image" disabled={busy} onClick={clear}><X size={17}/></Button></div></div>:<button className={'dropzone '+(drag?'dragging':'')} disabled={busy} onClick={()=>fileInput.current?.click()} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);accept(e.dataTransfer.files[0])}}><span className="upload-icon"><UploadCloud size={26}/></span><strong>Drop a whiteboard photo</strong><span>or tap to browse your files</span><small>JPG, PNG, WebP · 12 MiB max</small></button>}
            <div className="grid grid-cols-2 gap-2 mt-3"><Button variant="outline" onClick={()=>fileInput.current?.click()} disabled={busy}><ImagePlus size={16}/> Upload</Button><Button variant="outline" onClick={()=>cameraInput.current?.click()} disabled={busy}><Camera size={16}/> Camera</Button></div>
            {uploadError&&<p className="error mt-2" role="alert">{uploadError}</p>}
          </section>
          <section className="panel"><div className="section-title"><span>02</span><h2>Restoration mode</h2></div><div className="space-y-2">
            {config&&<label className={'model-option compare-option '+(selected==='all'?'selected':'')}><input type="radio" name="model" checked={selected==='all'} onChange={()=>setSelected('all')} disabled={busy}/><div><strong className="flex items-center gap-1"><Layers size={15}/> Compare all three</strong><small>Full research workflow · results appear as each model finishes</small></div></label>}
            <p className="text-xs text-muted pt-2">Or run one model for a quicker individual check:</p>
            {(config?.models||[]).map(m=><label key={m.id} className={'model-option '+(selected===m.id?'selected':'')}><input type="radio" name="model" value={m.id} checked={selected===m.id} onChange={()=>setSelected(m.id)} disabled={busy}/><div><strong>{m.name}</strong><small>{m.family} · {m.id==='resnet18_cgan'?'Fast option':m.id==='residual_ddpm'?'Iterative denoising':'Attention-based restoration'}</small></div>{m.id===config?.research_default?<span className="tag">Validated</span>:m.id===config?.default_model?<span className="tag">Fast</span>:null}</label>)}
            {!config&&<p className="text-sm text-muted">Connect to the backend to load available models.</p>}
          </div><Button className="mt-4 w-full min-h-[50px]" onClick={()=>void run()} disabled={!file||!connected||busy}>{busy?<LoaderCircle size={19} className="animate-spin"/>:<Sparkles size={19}/>} {busy?'Restoring…':selected==='all'?'Compare models':'Restore photograph'}{!busy&&<ChevronRight size={18}/>}</Button>
            {selected==='all'&&config?.profile==='preview'&&<p className="text-xs text-muted mt-3">CPU preview may take several minutes, especially diffusion and transformer inference. Choose the GAN alone for a faster check.</p>}
            <p className="text-xs text-muted mt-3">Photos are sent to the configured inference server for processing. Avoid uploading sensitive information.</p>
          </section>
        </aside>
        <section className="panel results-panel"><div className="flex flex-wrap justify-between gap-3 items-start"><div className="section-title mb-0"><span>03</span><h2>Restoration results</h2></div>{result&&<Button variant="outline" asChild><a href={downloadUrl||undefined} download={(file?.name.replace(/\.[^.]+$/,'')||'whiteboard')+'-'+result.model.id+'.png'}><ArrowDownToLine size={17}/> Download PNG</a></Button>}</div>
          {busy&&<div className="processing" role="status" aria-live="polite"><LoaderCircle size={21} className="animate-spin shrink-0"/><div className="flex-1"><strong>Processing {current}</strong><p>{finished} of {total} finished · {formatTime(elapsed)} elapsed. CPU inference can take several minutes.</p></div>{total>1&&<Button variant="outline" onClick={()=>{stop.current=true;setErrors(old=>[...old,'Remaining models will be skipped after the current request.'])}}>Stop after current</Button>}</div>}
          {errors.map((e,i)=><div key={i} className="notice mt-3" role="alert"><CircleAlert size={18}/><p>{e}</p></div>)}
          {result&&file?<><div className="result-focus"><div><span className="focus-kicker">{isRecommended?'VALIDATION-SELECTED MODEL':compareRun&&busy?'AVAILABLE RESULT':'SELECTED RESULT'}</span><h3>{result.model.name}</h3><p>{isRecommended?'Selected using the original validation experiment, not a score calculated for this photograph.':compareRun&&busy&&recommended?'Results appear progressively. The validation-selected '+recommended.name+' will be highlighted when ready, unless you choose a result yourself.':'Inspect the writing and compare against the original before choosing a download.'}</p></div>{compareRun&&recommended&&results.some(r=>r.model.id===recommended.id)&&!isRecommended&&<Button variant="outline" onClick={()=>{manualChoice.current=true;setActive(recommended.id)}}>Show recommended</Button>}</div><div className="result-tabs">{results.map(r=><ResultTab key={r.model.id} result={r} active={r.model.id===result.model.id} recommended={r.model.id===config?.research_default} onClick={()=>{manualChoice.current=true;setActive(r.model.id)}}/>)}</div><Comparison file={file} result={result}/><div className="metric-grid"><div><small>Inference time</small><strong>{result.inference===null?'Not reported':formatTime(result.inference)}</strong></div><div><small>Request time</small><strong>{formatTime(result.elapsed)}</strong></div><div><small>Output resolution</small><strong>{result.width&&result.height?result.width+' × '+result.height:'Not reported'}</strong></div></div></>:<div className="empty-result">{file?<><img src={original} alt="Original input awaiting restoration" className="max-h-[310px] max-w-full object-contain rounded-xl"/><strong>{busy?'Restoration in progress':'Original photograph ready'}</strong><p>{busy?'Results will appear here as each model finishes.':'Compare all three, or choose one model for a faster check.'}</p></>:<><div className="empty-icon"><ScanLine size={40}/></div><strong>Your restored whiteboard will appear here</strong><p>Upload or capture a photograph to get started. Compare the original and restored image before using its contents.</p></>}</div>}
        </section>
      </div>
      <div className="notice caution mt-5"><CircleAlert size={19}/><p><strong>Check the original.</strong> AI restoration can alter or invent marker strokes, especially where glare completely obscures writing. Results are not guaranteed to preserve equations or text.</p></div>
      <footer className="flex flex-wrap justify-between gap-2 text-xs text-muted py-6"><span>Clearboard · Group 10 research prototype</span><span>GAN / Diffusion / Transformer</span></footer>
    </main>
  </div>
}
