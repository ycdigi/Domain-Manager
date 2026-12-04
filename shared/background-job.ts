export type JobReceipt={job_id:string;state?:string}
type State={state:string;result?:unknown;last_error?:string|null}
type Runtime={visible:()=>boolean;waitVisible:()=>Promise<void>;sleep:(ms:number)=>Promise<void>;signal?:AbortSignal}
const visible=()=>typeof document==='undefined'||document.visibilityState==='visible'
const waitVisible=()=>new Promise<void>(resolve=>{if(visible())return resolve();const changed=()=>{if(visible()){document.removeEventListener('visibilitychange',changed);resolve()}};document.addEventListener('visibilitychange',changed)})
export const resolveJob=async<T>(receipt:JobReceipt,read:(path:string)=>Promise<State>,runtime:Runtime={visible,waitVisible,sleep:ms=>new Promise(resolve=>setTimeout(resolve,ms))}):Promise<T>=>{
 const started=Date.now()
 for(;;){
  if(runtime.signal?.aborted)throw new Error('状态读取已取消，后台任务继续执行：'+receipt.job_id)
  if(Date.now()-started>120000)throw new Error('任务仍在后台执行，请在系统运行状态中查看：'+receipt.job_id)
  if(!runtime.visible())await runtime.waitVisible()
  const state=await read('/api/jobs/'+receipt.job_id)
  if(state.state==='succeeded')return state.result as T
  if(state.state==='dead')throw new Error('后台任务失败：'+(state.last_error||'task_failed'))
  await runtime.sleep(2000)
 }
}
