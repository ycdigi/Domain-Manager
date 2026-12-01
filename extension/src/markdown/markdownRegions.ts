// Literal regions shared by cleanup, heading normalization and HTML conversion.
export const FENCE_PATTERN = /^\s{0,3}(`{3,}|~{3,})/
export const MATH_OPEN = /^(?:\\\[|\$\$)\s*$/
export const MATH_CLOSE = /^(?:\\\]|\$\$)\s*$/
export interface Region { text:string; active:boolean }
export function segmentByProtectedRegions(input:string):Region[] {
 const regions:Region[]=[],lines=input.split('\n')
 let fence='',math='',buffer:string[]=[],active=true
 const flush=()=>{if(buffer.length){regions.push({text:buffer.join('\n'),active});buffer=[]}}
 for(const line of lines){
  const trimmed=line.trim(),opening=FENCE_PATTERN.exec(line)
  let next=true
  if(fence){next=false;if(new RegExp(`^\\s{0,3}${fence[0]}{${fence.length},}\\s*$`).test(line))fence=''}
  else if(math){next=false;if(trimmed===math)math=''}
  else if(opening){next=false;fence=opening[1]}
  else if(MATH_OPEN.test(trimmed)){next=false;math=trimmed==='$$'?'$$':'\\]'}
  if(next!==active){flush();active=next}buffer.push(line)
 }
 flush();return regions
}
const inlineLiteral = /(`+)([^\n]*?)\1(?!`)|\\\([^\n]*?\\\)|\$[^$\n]+\$/g
export function transformOutsideInline(text:string, transform:(value:string)=>string):string {
 let output='',offset=0
 for(const match of text.matchAll(inlineLiteral)){output+=transform(text.slice(offset,match.index))+match[0];offset=match.index!+match[0].length}
 return output+transform(text.slice(offset))
}
export function maskInlineVerbatim(text:string):{masked:string;restore:(value:string)=>string} {
 const values:string[]=[],prefix='\u0000markdown-literal-'
 const masked=text.replace(inlineLiteral,match=>`${prefix}${values.push(match)-1}\u0000`)
 return {masked,restore:value=>value.replace(/\u0000markdown-literal-(\d+)\u0000/g,(_,index)=>values[Number(index)]??'')}
}
export const joinBrokenLinkTarget=(input:string)=>input.replace(/\]\s*\n\s*\((?=(?:https?:|mailto:|tel:|#|\/|\.\/|\.\.\/))/g,'](')
export const joinBrokenLinkText=(input:string)=>input.replace(/\[([^\[\]\n]*?)\n([^\[\]\n]*?)\]/g,'[$1 $2]')
