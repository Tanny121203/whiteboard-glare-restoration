export type Model = {id:string;name:string;family:string}
export type Config = {models:Model[];default_model:string;research_default:string;profile:string;settings:{max_edge:number;tile:number;overlap:number;steps:number;amp:boolean}}
export type Health = {status:string;device:string;weights_verified:boolean;profile:string}
export type Result = {model:Model;blob:Blob;inference:number|null;processing:number|null;elapsed:number;width:number|null;height:number|null;device:string|null}
const base = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '')
function endpoint(path:string) {
  if (!base && import.meta.env.PROD && !['localhost','127.0.0.1','::1','[::1]'].includes(location.hostname)) throw new Error('Backend URL is not configured. Set VITE_API_URL to the deployed HTTPS API and rebuild.')
  return base+path
}
async function checked(r:Response) {
  if (!r.ok) {
    let detail = ''
    try { const body=await r.json(); if(typeof body.detail==='string')detail=body.detail } catch { /* not JSON */ }
    throw new Error(detail||('API request failed ('+r.status+').'))
  }
  return r
}
export async function connect():Promise<{config:Config;health:Health}> {
  const signal=AbortSignal.timeout(15000)
  const [h,c]=await Promise.all([fetch(endpoint('/health'),{signal,cache:'no-store'}).then(checked),fetch(endpoint('/api/models'),{signal,cache:'no-store'}).then(checked)])
  const health:Health=await h.json(),config:Config=await c.json()
  if(health.status!=='ready'||!Array.isArray(config.models)||!config.models.length||!config.settings)throw new Error('Backend is not ready or returned an unexpected configuration.')
  return {health,config}
}
export async function restore(file:File,model:Model):Promise<Result> {
  const fd=new FormData();fd.append('file',file,file.name)
  const start=performance.now()
  // No short timeout: CPU diffusion and transformer inference can take several minutes.
  const r=await checked(await fetch(endpoint('/api/restore/'+encodeURIComponent(model.id)),{method:'POST',body:fd,cache:'no-store'}))
  if(!r.headers.get('content-type')?.startsWith('image/png'))throw new Error('Expected a PNG image from the API.')
  const blob=await r.blob()
  if(!blob.size)throw new Error('Backend returned an empty image.')
  const num=(name:string)=>{const s=r.headers.get(name);return s!==null&&Number.isFinite(Number(s))?Number(s):null}
  return {model,blob,inference:num('X-Inference-Seconds'),processing:num('X-Processing-Seconds'),elapsed:(performance.now()-start)/1000,width:num('X-Output-Width'),height:num('X-Output-Height'),device:r.headers.get('X-Device')}
}
export function errorText(e:unknown) {return e instanceof Error?e.message:String(e)}
