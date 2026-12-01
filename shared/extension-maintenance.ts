export const maintenanceAddress=(kind:'github'|'wordpress'|'cloudflare',value:string)=>{
 const url=new URL(value);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error('地址无效')
 if(kind==='github'){
  const match=url.hostname==='github.com'&&url.pathname.match(/^\/([\w.-]+)\/([\w.-]+)(?:\/|$)/)
  if(!match)throw new Error('请选择 GitHub 仓库页面')
  return `https://github.com/${match[1]}/${match[2]!.replace(/\.git$/,'')}.git`
 }
 if(kind==='cloudflare'){
  const match=url.hostname==='dash.cloudflare.com'&&url.pathname.match(/^\/([a-z0-9]+)\/pages\/view\/([\w-]+)(?:\/|$)/i)
  if(!match)throw new Error('请打开 Cloudflare Pages 项目页面')
  return `https://dash.cloudflare.com/${match[1]}/pages/view/${match[2]}`
 }
 url.search='';url.hash=''
 if(url.pathname.includes('/wp-admin'))url.pathname=url.pathname.slice(0,url.pathname.indexOf('/wp-admin'))+'/wp-admin/'
 return url.href
}
