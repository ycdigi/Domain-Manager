import type { ProcessedMarkdown, RegexRule } from './core'
// A user regex can loop indefinitely. Termination must happen outside that Worker.
export class MarkdownProcessor {
 private worker:Worker|null=null
 private pending:{id:number;resolve:(value:ProcessedMarkdown)=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>}|null=null
 private version=0
 cancel(){
  if(this.pending){clearTimeout(this.pending.timer);this.pending.reject(new DOMException('已被新内容替代','AbortError'));this.pending=null;this.worker?.terminate();this.worker=null}
 }
 process(source:string,rules:RegexRule[]):Promise<ProcessedMarkdown>{
  this.cancel()
  if(!this.worker)this.worker=new Worker(new URL('./worker.ts',import.meta.url),{type:'module'})
  const worker=this.worker,id=++this.version
  return new Promise((resolve,reject)=>{
   const fail=(message:string)=>{if(this.pending?.id!==id)return;clearTimeout(this.pending.timer);this.pending=null;worker.terminate();this.worker=null;reject(new Error(message))}
   this.pending={id,resolve,reject,timer:setTimeout(()=>fail('处理超过 2 秒，已停止。请缩短内容或停用耗时规则后重试。'),2000)}
   worker.onmessage=event=>{if(!this.pending||this.pending.id!==event.data.id)return;if(event.data.error){fail(event.data.error);return}clearTimeout(this.pending.timer);this.pending=null;resolve(event.data.result)}
   worker.onerror=()=>fail('转换进程失败，请重试')
   worker.postMessage({id,source,rules})
  })
 }
 dispose(){this.cancel();this.worker?.terminate();this.worker=null}
}
