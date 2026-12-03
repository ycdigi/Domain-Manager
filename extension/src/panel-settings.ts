export interface PanelSettings {version:1;keepAcrossTabs:boolean}
export const defaultPanelSettings:PanelSettings={version:1,keepAcrossTabs:true}
export function validatePanelSettings(value:unknown):PanelSettings {
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('侧栏设置格式无效')
 const settings=value as Record<string,unknown>
 if(settings.version!==1||typeof settings.keepAcrossTabs!=='boolean'||Object.keys(settings).some(key=>!['version','keepAcrossTabs'].includes(key)))throw new Error('侧栏设置格式或版本无效')
 return {version:1,keepAcrossTabs:settings.keepAcrossTabs}
}
export function createPanelSettings(browser:any){
 let settings={...defaultPanelSettings},applied:boolean|undefined,queue=Promise.resolve(),initialized=false
 const tabs=new Map<number,any>()
 const configureTab=(tab:any,keep:boolean)=>Number.isInteger(tab.id)&&tab.id>=0?browser.sidePanel.setOptions({tabId:tab.id,enabled:!keep,...(!keep?{path:'sidepanel.html'}:{})}):Promise.resolve()
 const configure=(keep:boolean)=>{
  if(applied===keep)return Promise.resolve()
  const pending=[browser.sidePanel.setOptions({enabled:keep,path:'sidepanel.html'}),...Array.from(tabs.values(),tab=>configureTab(tab,keep))]
  applied=keep
  return Promise.all(pending).then(()=>{},error=>{applied=undefined;throw error})
 }
 const ready=(async()=>{const {panelSettings}=await browser.storage.local.get('panelSettings');if(panelSettings!==undefined)settings=validatePanelSettings(panelSettings);for(const tab of await browser.tabs.query({}))tabs.set(tab.id,tab);await configure(settings.keepAcrossTabs);initialized=true})()
 const read=async()=>{await ready;await queue;return {...settings}}
 const save=(value:unknown)=>{
  const next=validatePanelSettings(value)
  const pending=queue.then(async()=>{await ready;await browser.storage.local.set({panelSettings:next});settings=next;return {...settings}})
  queue=pending.then(()=>{},()=>{});return pending
 }
 const open=(tab:{id?:number;windowId:number})=>{
  if(Number.isInteger(tab.id))tabs.set(tab.id!,tab)
  if(initialized&&!settings.keepAcrossTabs&&!Number.isInteger(tab.id))return Promise.reject(new Error('无法识别当前标签页，请重试'))
  const configured=initialized?configure(settings.keepAcrossTabs):Promise.resolve()
  const opening=browser.sidePanel.open(initialized&&settings.keepAcrossTabs?{windowId:tab.windowId}:Number.isInteger(tab.id)?{tabId:tab.id}:{windowId:tab.windowId})
  return Promise.all([configured,opening]).then(()=>{})
 }
 browser.tabs.onCreated.addListener((tab:any)=>{tabs.set(tab.id,tab);void ready.then(()=>configureTab(tab,applied??settings.keepAcrossTabs)).catch((error:Error)=>console.error('侧栏配置失败：',error.message))})
 browser.tabs.onRemoved?.addListener((id:number)=>tabs.delete(id))
 return {ready,read,save,open}
}
