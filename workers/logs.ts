import { setIncident } from '../functions/domain/operations'
import { digest } from '../functions/domain/jobs'
import { logEvent } from '../functions/utils/observability'
type Trace={logs?:{message:unknown[]}[];outcome?:string}
// Only our allowlisted structured records are archived; runtime exceptions may contain credentials.
export default {
 async tail(events:Trace[],env:{ARCHIVE:R2Bucket;DB?:D1Database}){
  const lines:string[]=[];let failed=false
  for(const trace of events)for(const log of trace.logs||[])for(const message of log.message){
   if(typeof message!=='string')continue
   try{
    const parsed=JSON.parse(message)
    if(!['api','consumer','scheduler'].includes(parsed.service)||!['debug','info','warn','error','fatal'].includes(parsed.level))continue
    if(parsed.level==='error'||parsed.level==='fatal')failed=true
    logEvent(parsed,line=>{if(lines.length<100)lines.push(line)})
   }catch{/* Non-structured logs are deliberately excluded. */}
  }
  if(env.DB&&(failed||events.some(event=>event.outcome&&event.outcome!=='ok'))){
   const now=new Date().toISOString()
   await env.DB.prepare("INSERT INTO service_state(name,last_activity_at) VALUES('runtime_errors',?) ON CONFLICT(name) DO UPDATE SET last_activity_at=excluded.last_activity_at").bind(now).run()
   await setIncident(env.DB,'system:runtime_errors','critical',true,now)
  }
  if(!lines.length)return
  const bytes=new Uint8Array(await new Response(new Blob([lines.join('\n')+'\n']).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
  const checksum=await digest(bytes),key=`logs/${new Date().toISOString().slice(0,10)}/${checksum}.ndjson.gz`
  await env.ARCHIVE.put(key,bytes,{httpMetadata:{contentType:'application/x-ndjson',contentEncoding:'gzip'},customMetadata:{sha256:checksum,expires_at:new Date(Date.now()+90*86400000).toISOString()}})
 },
 async scheduled(_event:ScheduledController,env:{ARCHIVE:R2Bucket}){
  // Use bucket lifecycle rules in production; this bounded sweep also works for local R2.
  const cutoff=new Date(Date.now()-90*86400000).toISOString().slice(0,10)
  const objects=await env.ARCHIVE.list({prefix:'logs/',limit:100})
  for(const object of objects.objects){if(object.key.split('/')[1]<cutoff)await env.ARCHIVE.delete(object.key)}
 }
}
