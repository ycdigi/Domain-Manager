import { processMarkdown } from './core'
self.onmessage=event=>{
 const {id,source,rules}=event.data
 try{self.postMessage({id,result:processMarkdown(source,rules)})}
 catch(error){self.postMessage({id,error:error instanceof Error?error.message:'转换失败'})}
}
