// Format checks never rewrite stored values. Offline conversion is a separate tool.
export const requireDraftVersion=(value:any,version:number)=>{
 if(!value||value.version!==version)throw new Error('本机草稿格式不受支持，请先导出并用离线工具处理')
 if(value.legacy&&Object.keys(value.legacy).length||value.unassignedGsc)throw new Error('本机草稿含待处理内容，请先导出并核对')
}
