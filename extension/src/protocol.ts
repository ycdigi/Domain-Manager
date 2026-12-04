import {validateNotificationSettings} from './notifications'
import type { AhrefsItem } from '../../shared/ahrefs'
import {validatePanelSettings,type PanelSettings} from './panel-settings'
export type PageIdentity = { tabId: number; url: string; windowId?: number; title?: string }
type Context = { windowId?: number; expectedPage?: PageIdentity }
type Refresh = { force?: boolean }
export type BridgeRequest = Context & (
 | { type: 'STATE' | 'LOGOUT' | 'CURRENT_PAGE' | 'WATCH_COLLECTOR' | 'CAPTURE_AHREFS' | 'CAPTURE_AHREFS_KEYWORDS' | 'CAPTURE_PAGE' | 'CAPTURE_TEXT' | 'CAPTURE_RENEWAL' | 'CAPTURE_COUNTS' | 'CAPTURE_GSC_QUERIES' | 'CAPTURE_SITE_SEARCH' }
 | { type: 'LOGIN'; origin: string; username: string; password: string }
 | ({ type: 'SITES' } & Refresh)
 | ({ type: 'GSC_RESOURCES' } & Refresh)
 | ({ type: 'SWITCH_GSC_RESOURCE'; property: string } & Refresh)
 | { type: 'PREPARE_GSC'; mode: 'pages' | 'daily' }
 | { type: 'CAPTURE_GSC'; daily?: boolean }
 | ({ type: 'GSC_STATUS' | 'CONTEXT'; id: number; localOnly?: boolean } & Refresh)
 | { type: 'CACHE_DEADLINE'; keys: string[] }
 | ({ type: 'CATALOG'; kind: string; localOnly?: boolean } & Refresh)
 | ({ type: 'REFERENCE'; kind: 'site-search'|'website-income'|'adsense-income'; id:number } & Refresh)
 | ({ type: 'PROMPT_LIBRARY'; localOnly?: boolean } & Refresh)
 | { type: 'TOOL_DRAFT'; key: string; value?: unknown; owner?: string | null; withOwner?: boolean }
 | {type:'LOCAL_GSC';id?:number;snapshot?:unknown}
 | {type:'REPLICA';action:'status'|'sync'}
 | {type:'NOTIFICATIONS';action:'status'|'save'|'refresh'|'read';value?:import('./notifications').NotificationSettings}
 | { type: 'PANEL_SETTINGS'; value?: PanelSettings }
 | { type:'KEYWORD_AUTOMATION';action:'status'|'start'|'pause'|'resume'|'submit';websiteId?:number;report?:{source_url:string;report_date:string};collectionId?:string }
 | { type: 'DRAFT'; draft: unknown; owner?: string | null }
 | { type: 'PENDING_CAPTURE'; capture: { id: string; mode: string; text: string; url: string; title: string } | null }
 | { type: 'CONSUME_CAPTURE'; id: string }
 | { type: 'AHREFS_PREVIEW' | 'AHREFS_SAVE'; items: AhrefsItem[] }
 | { type: 'PROMPT_WRITE'; path:string;method:'POST'|'PATCH'|'DELETE';body?:unknown }
 | { type: 'API'; path: string; method?: string; body?: unknown }
)
const object = (value: unknown): value is Record<string, any> => Boolean(value && typeof value === 'object' && !Array.isArray(value))
const types = new Set(['PROMPT_WRITE','LOCAL_GSC','REPLICA','NOTIFICATIONS','STATE','LOGOUT','CURRENT_PAGE','WATCH_COLLECTOR','CAPTURE_AHREFS','CAPTURE_AHREFS_KEYWORDS','CAPTURE_PAGE','CAPTURE_TEXT','CAPTURE_RENEWAL','CAPTURE_COUNTS','CAPTURE_SITE_SEARCH','CAPTURE_GSC_QUERIES','LOGIN','SITES','GSC_RESOURCES','SWITCH_GSC_RESOURCE','PREPARE_GSC','CAPTURE_GSC','GSC_STATUS','CONTEXT','CACHE_DEADLINE','CATALOG','REFERENCE','PROMPT_LIBRARY','TOOL_DRAFT','PANEL_SETTINGS','KEYWORD_AUTOMATION','DRAFT','PENDING_CAPTURE','CONSUME_CAPTURE','AHREFS_PREVIEW','AHREFS_SAVE','API'])

// Validate the envelope before touching external boundaries. Domain schemas remain with their consumers.
export function readBridgeRequest(value: unknown): BridgeRequest {
 if (!object(value) || typeof value.type !== 'string') throw new Error('扩展消息格式无效')
 if (!types.has(value.type)) throw new Error('未知操作')
 if (value.windowId !== undefined && (!Number.isSafeInteger(value.windowId) || value.windowId < 0)) throw new Error('窗口编号无效')
 for (const key of ['force','localOnly','favorite','withOwner','daily']) if (value[key] !== undefined && typeof value[key] !== 'boolean') throw new Error('扩展消息开关参数无效')
 if (value.expectedPage !== undefined && (!object(value.expectedPage) || !Number.isSafeInteger(value.expectedPage.tabId) || value.expectedPage.tabId < 0 || typeof value.expectedPage.url !== 'string')) throw new Error('当前页面标识无效，请重新读取')
 if (['TOOL_DRAFT','DRAFT'].includes(value.type) && value.owner !== undefined && value.owner !== null && typeof value.owner !== 'string') throw new Error('工作区标识无效')
 const strings = (...keys: string[]) => keys.every(key => typeof value[key] === 'string')
 switch (value.type) {
  case 'KEYWORD_AUTOMATION': if(!['status','start','pause','resume','submit'].includes(value.action)||value.action==='start'&&(!Number.isSafeInteger(value.websiteId)||value.websiteId<1)||['pause','resume','submit'].includes(value.action)&&(typeof value.collectionId!=='string'||!value.collectionId)||value.report!==undefined&&(!object(value.report)||typeof value.report.source_url!=='string'||typeof value.report.report_date!=='string'))throw new Error('自动采集参数无效');break
  case 'REPLICA': if(!['status','sync'].includes(value.action))throw Error('同步操作无效');break
  case 'NOTIFICATIONS': if(!['status','save','refresh','read'].includes(value.action))throw Error('通知操作无效');if(value.action==='save')validateNotificationSettings(value.value);break
  case 'PANEL_SETTINGS': if ('value' in value) validatePanelSettings(value.value); break
  case 'LOGIN': if (!strings('origin','username','password')) throw new Error('登录参数无效'); break
  case 'PROMPT_WRITE': if(!strings('path')||!/^\/api\/prompts(?:\/-?\d+)?$/.test(value.path)||!['POST','PATCH','DELETE'].includes(value.method))throw Error('提示词写入无效');break
  case 'API': if (!strings('path') || value.method !== undefined && typeof value.method !== 'string') throw new Error('不支持的接口参数'); break
  case 'DRAFT': if (!('draft' in value) || value.draft !== null && !object(value.draft)) throw new Error('草稿格式无效'); break
  case 'TOOL_DRAFT': if (!strings('key')) throw new Error('草稿编号无效'); break
  case 'SWITCH_GSC_RESOURCE': if (!strings('property')) throw new Error('GSC 资源无效'); break
  case 'PREPARE_GSC': if (!['pages','daily'].includes(value.mode)) throw new Error('GSC 读取模式无效'); break
  case 'CONTEXT': case 'GSC_STATUS': if (!Number.isSafeInteger(value.id) || value.id < 1) throw new Error('请选择网站'); break
  case 'REFERENCE': if (!['site-search','website-income','adsense-income'].includes(value.kind)) throw new Error('资料类型无效'); if(!Number.isSafeInteger(value.id)||value.id<1)throw new Error('资料编号无效');break
  case 'CATALOG': if (!['domains','accounts','adsense','resources','missing-github'].includes(value.kind)) throw new Error('资料类型无效'); break
  case 'CACHE_DEADLINE': if (!Array.isArray(value.keys) || value.keys.length > 8 || value.keys.some((key: unknown) => typeof key !== 'string' || !/^(sites|context:\d+|catalog:(domains|accounts|adsense|resources|missing-github))$/.test(key))) throw new Error('缓存标识无效'); break
  case 'AHREFS_PREVIEW': case 'AHREFS_SAVE': if (!Array.isArray(value.items) || !value.items.length || value.items.length > 100) throw new Error('每次处理 1–100 个域名'); break
  case 'CONSUME_CAPTURE': if (!strings('id')) throw new Error('待载入编号无效'); break
  case 'PENDING_CAPTURE': {
   const capture = value.capture
   if (capture !== null && (!object(capture) || !['id','mode','text','url','title'].every(key => typeof capture[key] === 'string'))) throw new Error('待载入内容格式无效')
   break
  }
 }
 return value as BridgeRequest
}
