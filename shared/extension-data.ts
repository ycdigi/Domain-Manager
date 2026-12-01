export interface ExtensionDomain {
 id:number; website_id:number|null; domain:string; registrar:string; registrar_date:string; expiry_date:string; is_primary:number
}
export interface ExtensionTask {
 id:number; title:string; task_type:string; status:string; due_at:string|null; completion_summary:string|null; result_url:string|null
}
export interface ExtensionContext {
 website:{id:number;name:string;stage:string;platform:string;next_action:string|null;next_action_due_date:string|null;next_action_status:string;github_push_url:string|null;wp_login_url:string|null;gsc_saved_at:string|null}
 domains:ExtensionDomain[]; tasks:ExtensionTask[]
}
