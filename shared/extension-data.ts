import type { GscContext } from './gsc'
import type { WebsiteStage, SiteOwnership } from './website-classification'
import type { DomainMetadata } from './domain-renewal'

export interface ExtensionDomain extends DomainMetadata {
 id:number; website_id:number|null; domain:string; registrar:string; registrar_date:string; expiry_date:string; is_primary:number
 website_name?:string|null;website_lifecycle?:'active'|'stopped'|null
}
export interface ExtensionTask {
 id:number; title:string; task_type:string; status:string; due_at:string|null; completion_summary:string|null; result_url:string|null; article_request_id?:string|null
}
export interface ExtensionContext {
 website:{id:number;name:string;stage:WebsiteStage;lifecycle?:'active'|'stopped';platform:string;platform_other:string|null;computer_name:string|null;ownership:SiteOwnership;new_site_override:number|null;page_count:number|null;calculator_count:number|null;article_count:number|null;content_stats_updated_date:string|null;gsc_connected:string;adsense_connected:string;adsense_account_id:number|null;adsense_account_name:string|null;adsense_opened_date:string|null;next_action:string|null;next_action_due_date:string|null;next_action_status:string;github_push_url:string|null;wp_login_url:string|null;gsc_saved_at:string|null}
 gsc:{data:GscContext;saved_at:string|null}|null
 domains:ExtensionDomain[]; tasks:ExtensionTask[]
}
