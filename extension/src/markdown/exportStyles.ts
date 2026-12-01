// Scoped for the live PDF container; never style the sidebar's body or controls.
export const exportStyles=`
.markdown-export-document {font:14px/1.7 system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#20242b;background:#fff;overflow-wrap:anywhere;}
.markdown-export-document * {box-sizing:border-box;}
.markdown-export-document h1 {font-size:26px;margin:0 0 16px;}
.markdown-export-document h2 {font-size:21px;margin:24px 0 12px;}
.markdown-export-document h3 {font-size:17px;margin:20px 0 10px;}
.markdown-export-document h4,.markdown-export-document h5,.markdown-export-document h6 {font-size:15px;margin:16px 0 8px;}
.markdown-export-document p,.markdown-export-document ul,.markdown-export-document ol {margin:10px 0;}
.markdown-export-document table {width:100%;border-collapse:collapse;table-layout:auto;font-size:13px;margin:16px 0;}
.markdown-export-document th,.markdown-export-document td {width:auto;border:1px solid #ccd1d8;padding:8px;text-align:left;}
.markdown-export-document th {background:#f2f4f6;}
.markdown-export-document pre {white-space:pre-wrap;overflow-wrap:anywhere;background:#f3f4f6;padding:12px;font:12px/1.6 monospace;}
.markdown-export-document code {font-family:monospace;}
.markdown-export-document blockquote {margin:12px 0;border-left:3px solid #b5bdc8;padding-left:12px;color:#555;}
.markdown-export-document img {max-width:100%;height:auto;}
.markdown-export-document a {color:#075ab9;}
.markdown-export-document h1,.markdown-export-document h2,.markdown-export-document h3 {break-after:avoid;}
.markdown-export-document tr,.markdown-export-document img {break-inside:avoid;}
`
export function downloadBlob(blob:Blob,name:string){
 const url=URL.createObjectURL(blob),anchor=document.createElement('a')
 anchor.href=url;anchor.download=name;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
}
