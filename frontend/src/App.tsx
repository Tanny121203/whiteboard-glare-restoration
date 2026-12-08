import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowLeft, ArrowLeftRight, Camera, Check, CircleAlert, ImagePlus, Layers, LoaderCircle, Minus, Plus, RefreshCw, ScanLine, Settings2, SwitchCamera, X } from 'lucide-react'
import { Button } from './components/ui/button'
import { configureBackend, connect, errorText, restore, type Config, type Health, type Result } from './api'

type Stage = 'capture'|'review'|'results'|'compare'
type InstallPrompt = Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>}
function useUrl(blob?: Blob|null) {
  const [url,setUrl]=useState('')
  useEffect(()=>{if(!blob){setUrl('');return}const next=URL.createObjectURL(blob);setUrl(next);return()=>URL.revokeObjectURL(next)},[blob])
  return url
}
function duration(n:number){return n<60?n.toFixed(1)+' s':Math.floor(n/60)+'m '+Math.floor(n%60)+'s'}
function ModelTab({result,active,recommended,onClick}:{result:Result;active:boolean;recommended:boolean;onClick:()=>void}){
  const url=useUrl(result.blob)
  return <button className={'model-tab '+(active?'chosen':'')} onClick={onClick} aria-pressed={active}><img src={url} alt=""/><span><b>{result.model.name}</b><small>{duration(result.inference??result.elapsed)}{recommended?' · Validated':''}</small></span>{active&&<Check size={14}/>}</button>
}
export default function App(){
  const [stage,setStage]=useState<Stage>('capture')
  const [file,setFile]=useState<File|null>(null),[config,setConfig]=useState<Config|null>(null),[health,setHealth]=useState<Health|null>(null)
  const [connected,setConnected]=useState(false),[checking,setChecking]=useState(false),[connection,setConnection]=useState('')
  const [showConnection,setShowConnection]=useState(false),[serverUrl,setServerUrl]=useState(import.meta.env.VITE_API_URL||''),[serverKey,setServerKey]=useState('')
  const [mode,setMode]=useState('all'),[options,setOptions]=useState(false)
  const [results,setResults]=useState<Result[]>([]),[active,setActive]=useState(''),[errors,setErrors]=useState<string[]>([]),[inputError,setInputError]=useState('')
  const [busy,setBusy]=useState(false),[current,setCurrent]=useState(''),[finished,setFinished]=useState(0),[total,setTotal]=useState(0),[elapsed,setElapsed]=useState(0),[stopping,setStopping]=useState(false)
  const [cameraOn,setCameraOn]=useState(false),[cameraReady,setCameraReady]=useState(false),[cameraPending,setCameraPending]=useState(false),[facing,setFacing]=useState<'environment'|'user'>('environment'),[cameraError,setCameraError]=useState('')
  const [drag,setDrag]=useState(false),[install,setInstall]=useState<InstallPrompt|null>(null),[slider,setSlider]=useState(50),[zoom,setZoom]=useState(1),[side,setSide]=useState(false)
  const input=useRef<HTMLInputElement>(null),nativeCamera=useRef<HTMLInputElement>(null),video=useRef<HTMLVideoElement>(null),stream=useRef<MediaStream|null>(null),generation=useRef(0),running=useRef(false),stop=useRef(false),manual=useRef(false),viewport=useRef<HTMLDivElement>(null)
  const result=results.find(r=>r.model.id===active)||results[0],original=useUrl(file),restored=useUrl(result?.blob)
  const validated=result?.model.id===config?.research_default
  function closeCamera(){generation.current++;stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;if(video.current)video.current.srcObject=null;setCameraOn(false);setCameraReady(false);setCameraPending(false)}
  useEffect(()=>()=>{generation.current++;stream.current?.getTracks().forEach(t=>t.stop());stream.current=null},[])
  useEffect(()=>{if(cameraOn&&video.current&&stream.current){video.current.srcObject=stream.current;void video.current.play().catch(()=>setCameraError('Camera preview could not play. Try the device camera instead.'))}},[cameraOn,facing])
  useEffect(()=>{if(!cameraOn)return;const release=()=>{if(document.hidden)closeCamera()};document.addEventListener('visibilitychange',release);return()=>document.removeEventListener('visibilitychange',release)},[cameraOn])
  async function startCamera(next:'environment'|'user'=facing){
    closeCamera();setCameraError('')
    if(!navigator.mediaDevices?.getUserMedia){setCameraError('Live preview needs HTTPS or localhost. Use the device camera instead.');return}
    const request=++generation.current;setCameraPending(true)
    try{const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:next},width:{ideal:1920},height:{ideal:1080}},audio:false})
      if(request!==generation.current){s.getTracks().forEach(t=>t.stop());return}
      stream.current=s;setFacing(next);setCameraOn(true)
    }catch(e){if(request===generation.current)setCameraError('Camera unavailable: '+errorText(e)+'. Use the device camera or upload a photo.')}
    finally{if(request===generation.current)setCameraPending(false)}
  }
  function capture(){
    const v=video.current;if(!v||!v.videoWidth||!v.videoHeight)return
    const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;const ctx=c.getContext('2d')
    if(!ctx){setCameraError('Could not capture this frame.');return}
    ctx.drawImage(v,0,0)
    const request=generation.current
    c.toBlob(b=>{if(request!==generation.current)return;if(b)accept(new File([b],'whiteboard-'+Date.now()+'.jpg',{type:'image/jpeg'}));else setCameraError('Could not encode the photograph.')},'image/jpeg',.94)
  }
  async function check(){
    setChecking(true)
    try{const d=await connect();setConfig(d.config);setHealth(d.health);setConnected(true);setConnection('Connected');setMode(old=>old==='all'||d.config.models.some(m=>m.id===old)?old:'all')}
    catch(e){setConnected(false);setConnection(errorText(e))}
    finally{setChecking(false)}
  }
  useEffect(()=>{void check();const handler=(e:Event)=>{e.preventDefault();setInstall(e as InstallPrompt)};const installed=()=>setInstall(null);window.addEventListener('beforeinstallprompt',handler);window.addEventListener('appinstalled',installed);return()=>{window.removeEventListener('beforeinstallprompt',handler);window.removeEventListener('appinstalled',installed)}},[])
  useEffect(()=>{if(!busy)return;const start=Date.now();setElapsed(0);const id=window.setInterval(()=>setElapsed((Date.now()-start)/1000),1000);return()=>clearInterval(id)},[busy])
  useEffect(()=>{setZoom(1);setSlider(50);viewport.current?.scrollTo(0,0)},[active,stage])
  function accept(f?:File){
    if(!f||running.current)return
    setInputError('')
    if(f.size>12*1024*1024){setInputError('Choose a photograph under 12 MiB.');return}
    if(!['image/jpeg','image/png','image/webp'].includes(f.type)&&!(f.type===''&&/\.(jpe?g|png|webp)$/i.test(f.name))){setInputError('Use JPEG, PNG or WebP. Convert HEIC photographs first.');return}
    closeCamera();setCameraError('');setFile(f);setResults([]);setActive('');setErrors([]);setFinished(0);setTotal(0);setOptions(false);setStage('review')
  }
  function reset(){
    if(running.current)return
    closeCamera();setFile(null);setResults([]);setActive('');setErrors([]);setInputError('');setCameraError('');setTotal(0);setFinished(0);setStage('capture')
  }
  async function run(){
    if(!file||!config||!connected||running.current)return
    const priority=(id:string)=>id===config.default_model?0:id===config.research_default?1:2
    const models=mode==='all'?[...config.models].sort((a,b)=>priority(a.id)-priority(b.id)):config.models.filter(m=>m.id===mode)
    if(!models.length)return
    running.current=true;stop.current=false;manual.current=false;setStopping(false);setOptions(false);setBusy(true);setResults([]);setActive('');setErrors([]);setFinished(0);setTotal(models.length);setStage('results')
    try{for(const m of models){if(stop.current)break;setCurrent(m.name)
      try{const r=await restore(file,m);setResults(old=>[...old,r]);setActive(old=>!manual.current&&m.id===config.research_default?m.id:old||m.id)}
      catch(e){setErrors(old=>[...old,m.name+': '+errorText(e)])}
      finally{setFinished(n=>n+1)}
    }}finally{running.current=false;setBusy(false);setCurrent('')}
  }
  const filename=(file?.name.replace(/\.[^.]+$/,'')||'whiteboard')+'-'+result?.model.id+'.png'
  const modelName=config?.models.find(m=>m.id===mode)?.name||'One model'
  return <div className="app-shell">
    <header className="app-header"><div className="brand"><span className="brand-icon"><ScanLine size={21}/></span><div><b>Clearboard<span>.</span></b><small>Whiteboard restoration</small></div></div><div className="header-actions">{install&&<Button variant="ghost" aria-label="Install app" onClick={async()=>{await install.prompt();await install.userChoice;setInstall(null)}}><ArrowDownToLine size={18}/></Button>}<button className={'connection '+(connected?'online':'')} onClick={()=>setShowConnection(v=>!v)} disabled={busy||checking} title="Configure inference server"><span/>{checking?'Checking':connected?'Online':'Offline'}<RefreshCw size={12}/></button></div></header>
    <main className="app-main">
      {!connected&&!checking&&<div className="compact-notice" role="alert"><CircleAlert size={16}/><span>Server unavailable. <button onClick={()=>setShowConnection(true)}>Connect</button> before restoring.</span></div>}
      {showConnection&&<form className="options-panel connection-panel" onSubmit={e=>{e.preventDefault();try{configureBackend(serverUrl,serverKey);setShowConnection(false);void check()}catch(err){setConnection(errorText(err));setConnected(false)}}}><label htmlFor="server-url">Inference server (HTTPS tunnel URL)</label><input id="server-url" type="url" value={serverUrl} onChange={e=>setServerUrl(e.target.value)} placeholder="https://example.trycloudflare.com"/><label htmlFor="server-key">Presentation access key</label><input id="server-key" type="password" autoComplete="off" value={serverKey} onChange={e=>setServerKey(e.target.value)}/><p className="small-note">Only use the server address and access key supplied by your presenter. Leave both empty for local development. The key is not saved after reloading.</p>{connection&&connection!=='Connected'&&<small>{connection}</small>}<Button type="submit" disabled={busy||checking}>Connect</Button><Button type="button" variant="ghost" onClick={()=>setShowConnection(false)}>Close</Button></form>}
      <input ref={input} type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" aria-label="Upload photograph" onChange={e=>{accept(e.target.files?.[0]);e.target.value=''}} disabled={busy}/>
      <input ref={nativeCamera} type="file" className="sr-only" accept="image/*" capture="environment" aria-label="Use device camera" onChange={e=>{accept(e.target.files?.[0]);e.target.value=''}} disabled={busy}/>
      {stage==='capture'?<>
        <div className="stage-title"><span className="eyebrow">CAPTURE · RESTORE · READ</span><h1>Capture your whiteboard.</h1><p>Take a still photo or choose an existing image.</p></div>
        <div className={'viewfinder '+(drag?'dragging':'')} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);accept(e.dataTransfer.files[0])}}>
          {cameraOn?<><video ref={video} autoPlay playsInline muted onLoadedMetadata={()=>setCameraReady(true)}/><div className="frame-corners" aria-hidden="true"><i/><i/><i/><i/></div><span className="viewfinder-label">Live preview · still capture</span></>:<div className="capture-empty"><ScanLine size={54} strokeWidth={1.3}/><strong>Keep the entire board in view</strong><span>Drop a photo here, or open the camera.</span>{cameraPending?<LoaderCircle className="animate-spin" size={23}/>:<Button onClick={()=>void startCamera()}><Camera size={19}/> Open camera</Button>}</div>}
        </div>
        {(cameraError||inputError)&&<div className="compact-notice" role="alert">{inputError||cameraError}</div>}
        <div className="capture-controls">
          <button className="tool-action" onClick={()=>input.current?.click()}><ImagePlus size={24}/><span>Upload</span></button>
          <button className="shutter" aria-label={cameraOn?'Capture still photograph':'Open camera'} disabled={cameraPending||(cameraOn&&!cameraReady)} onClick={()=>cameraOn?capture():void startCamera()}><Camera size={28}/></button>
          {cameraOn?<button className="tool-action" onClick={()=>void startCamera(facing==='environment'?'user':'environment')}><SwitchCamera size={24}/><span>Switch</span></button>:<button className="tool-action" onClick={()=>nativeCamera.current?.click()}><Camera size={24}/><span>Device camera</span></button>}
        </div>
        <p className="small-note">{cameraOn?<button onClick={closeCamera}>Close camera</button>:'Live camera requires permission and a secure connection.'} · No video is sent to the server.</p>
      </>:stage==='review'?<>
        <div className="stage-bar"><Button variant="ghost" onClick={reset}><ArrowLeft size={18}/> Retake</Button><span>Review photograph</span><Button variant="ghost" aria-label="Restoration settings" onClick={()=>setOptions(v=>!v)}><Settings2 size={19}/></Button></div>
        <div className="photo-area"><img src={original} alt="Photograph to restore"/></div>
        {options&&<div className="options-panel"><label htmlFor="mode">Processing mode</label><select id="mode" value={mode} onChange={e=>setMode(e.target.value)}><option value="all">All three models (recommended)</option>{config?.models.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select><small>{health?.device||'Unknown device'} · {config?.profile||'Not connected'} · {config?.settings.max_edge||'—'} px maximum</small></div>}
        <div className="bottom-actions"><p className="small-note">{mode==='all'?'All three models will process this photo.':modelName+' will process this photo.'} {config?.profile==='preview'?'CPU preview may take several minutes.':''} Your photo is sent to the inference server.</p><Button className="primary-action" onClick={()=>void run()} disabled={!connected||!file}><ScanLine size={20}/> Restore whiteboard</Button></div>
      </>:<>
        <div className="stage-bar"><Button variant="ghost" onClick={()=>stage==='compare'?setStage('results'):reset()} disabled={stage!=='compare'&&busy}><ArrowLeft size={18}/> {stage==='compare'?'Result':'New photo'}</Button><span>{stage==='compare'?'Compare models':result?'Restored whiteboard':'Restoring'}</span><span className="stage-spacer"/></div>
        {busy&&<div className="run-status" role="status"><LoaderCircle size={18} className="animate-spin"/><div><b>{current||'Preparing'}</b><small>{finished}/{total} requests finished · {duration(elapsed)} elapsed</small></div>{total>1&&<button disabled={stopping} onClick={()=>{stop.current=true;setStopping(true)}}>{stopping?'Stopping…':'Stop after current'}</button>}</div>}
        {stage==='compare'&&results.length>0&&<><div className="model-tabs">{results.map(r=><ModelTab key={r.model.id} result={r} active={r.model.id===result?.model.id} recommended={r.model.id===config?.research_default} onClick={()=>{manual.current=true;setActive(r.model.id)}}/>)}</div><div className="compare-tools"><button aria-pressed={!side} onClick={()=>setSide(false)}>Slider</button><button aria-pressed={side} onClick={()=>setSide(true)}>Side by side</button><span className="grow"/><button aria-label="Zoom out" disabled={zoom===1} onClick={()=>setZoom(z=>Math.max(1,z-.5))}><Minus size={16}/></button><small>{Math.round(zoom*100)}%</small><button aria-label="Zoom in" disabled={zoom===3} onClick={()=>setZoom(z=>Math.min(3,z+.5))}><Plus size={16}/></button></div></>}
        <div className={'photo-area '+(stage==='compare'?'compare-area':'')} ref={viewport} tabIndex={0} aria-label={stage==='compare'?'Image comparison':'Photograph preview'}>
          {stage==='compare'&&result?<div className="compare-canvas" style={{width:zoom*100+'%',height:zoom*100+'%'}}>
            {side?<div className="side-images"><div><img src={original} alt="Original"/><span>Original</span></div><div><img src={restored} alt="Restored"/><span>Restored</span></div></div>:<div className="wipe"><img src={original} alt="Original"/><img src={restored} alt="Restored" style={{clipPath:'inset(0 '+(100-slider)+'% 0 0)'}}/><div className="wipe-line" style={{left:slider+'%'}}><ArrowLeftRight size={18}/></div><span className="left-label">Restored</span><span className="right-label">Original</span></div>}
          </div>:<><img src={result?restored:original} alt={result?'Restored whiteboard':'Original awaiting restoration'}/>{!result&&busy&&<span className="viewfinder-label">Original · processing</span>}</>}
        </div>
        {stage==='compare'&&result&&!side&&<label className="wipe-control"><span>Original</span><input type="range" min="0" max="100" value={slider} onChange={e=>setSlider(+e.target.value)} aria-label="Amount of restored image visible"/><span>Restored</span></label>}
        {errors.length>0&&<details className="error-details" open={!result&&!busy}><summary>{errors.length} model error(s)</summary>{errors.map((e,i)=><p key={i}>{e}</p>)}</details>}
        {result?<div className="bottom-actions">
          <div className="result-meta"><div><b>{result.model.name}</b><small>{validated?'Validation-selected model':busy?'Available result':'Selected result'} · {duration(result.inference??result.elapsed)} · {result.width??'?'} × {result.height??'?'}</small></div>{stage==='results'&&<Button variant="outline" onClick={()=>setStage('compare')}><Layers size={17}/> Compare</Button>}</div>
          <Button className="primary-action" asChild><a href={restored||undefined} download={filename}><ArrowDownToLine size={19}/> Download restored image</a></Button>
          <p className="safety-note">AI restoration may alter writing. Verify important details against the original.</p>
        </div>:!busy?<div className="bottom-actions"><p className="small-note">No restoration completed. Check the errors above.</p><Button className="primary-action" onClick={()=>setStage('review')}>Try again</Button></div>:<p className="small-note">Results appear as each model finishes. CPU inference can be slow.</p>}
      </>}
    </main>
    <footer className="app-footer">Clearboard · Group 10 <span>{config?.profile==='preview'?'CPU preview':config?.profile==='research'?'Research settings':'Research prototype'}</span></footer>
  </div>
}
