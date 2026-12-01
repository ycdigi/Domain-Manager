declare const chrome:any
export const rpc=async(message:unknown)=>{
 const response=await chrome.runtime.sendMessage(message)
 if(!response?.ok){const error=new Error(response?.error||'扩展后台没有响应') as Error&{data?:any};error.data=response?.data;throw error}
 return response.data
}
