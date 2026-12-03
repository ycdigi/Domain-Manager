export function readWranglerJson(output){
 for(const match of output.matchAll(/(?:^|\n)\s*(\[)/g)){
  try{const parsed=JSON.parse(output.slice(match.index+match[0].lastIndexOf('[')));if(Array.isArray(parsed))return parsed}catch{}
 }
 throw new Error('Wrangler 未返回完整 JSON 结果')
}
