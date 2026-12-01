export interface ApiEnvelope<T=unknown> { status?:number; message?:string; data?:T }
const endpoint=(value:string)=>{try{return new URL(value,'https://api.local').pathname}catch{return '/api'}}
// Never include response bodies or query values: HTML can contain private workspace data.
export async function readApiResponse<T=unknown>(response:Response,path:string):Promise<ApiEnvelope<T>> {
 const route=endpoint(path),type=response.headers.get('Content-Type')||'',text=await response.text()
 if(type.includes('text/html')||/^\s*</.test(text))throw new Error(`接口 ${route} 返回了 HTML（HTTP ${response.status}）。配套接口可能尚未部署，请检查服务地址并更新网站管理服务。`)
 let result:unknown
 try{result=JSON.parse(text)}catch{throw new Error(`接口 ${route} 响应不是有效 JSON（HTTP ${response.status}），请检查服务部署。`)}
 if(!result||typeof result!=='object'||Array.isArray(result))throw new Error(`接口 ${route} 响应格式无效（HTTP ${response.status}）`)
 const envelope=result as ApiEnvelope<T>
 if(response.ok&&!(typeof envelope.status==='number'&&envelope.status>=400)&&!Object.prototype.hasOwnProperty.call(envelope,'data'))throw new Error(`接口 ${route} 响应缺少数据，请更新配套服务。`)
 return envelope
}
