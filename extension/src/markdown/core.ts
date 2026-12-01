import { applyRegexRules, type RegexRule } from './markdownTransforms'
import { markdownToHtml } from './markdownEncoder'
import { segmentByProtectedRegions } from './markdownRegions'
export { defaultRegexRules, cloneRegexRules, createRegexRule, hydrateRegexRules, moveRegexRule } from './markdownTransforms'
export type { RegexRule } from './markdownTransforms'
export interface ProcessedMarkdown { markdown:string; html:string; errors:{id:string;message:string}[] }
export function processMarkdown(source:string,rules:RegexRule[]):ProcessedMarkdown {
 const errors:ProcessedMarkdown['errors']=[]
 for(const rule of rules)if(rule.enabled&&rule.pattern){try{new RegExp(rule.pattern,rule.flags)}catch{errors.push({id:rule.id,message:`${rule.name||'未命名规则'}：表达式或修饰符无效，已跳过`})}}
 const markdown=applyRegexRules(source,rules.filter(rule=>!errors.some(error=>error.id===rule.id)))
 return {markdown,html:markdownToHtml(markdown),errors}
}
export function normalizeHeadings(source:string):string {
 const parts=segmentByProtectedRegions(source),hasH2=parts.some(part=>part.active&&/^\s*###\s*H2\s*[:：]/im.test(part.text))
 return parts.map(part=>!part.active?part.text:part.text.replace(/^\s*###\s*H2\s*[:：]\s*/gim,'## ').replace(/^####\s+/gm,hasH2?'### ':'#### ')).join('\n')
}
