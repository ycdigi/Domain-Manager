import html2pdf from 'html2pdf.js'
import { exportStyles } from './exportStyles'
export async function exportPdf(html:string){
 const host=document.createElement('div'),style=document.createElement('style'),content=document.createElement('div')
 host.style.cssText='position:fixed;left:-100000px;top:0;width:700px;background:white;'
 content.className='markdown-export-document';content.innerHTML=html;style.textContent=exportStyles
 for(const image of content.querySelectorAll('img'))if(/^https?:/i.test(image.src))image.crossOrigin='anonymous'
 host.append(style,content);document.body.append(host)
 try{
  await document.fonts.ready
  await Promise.all(Array.from(content.querySelectorAll('img')).map(image=>new Promise<void>((resolve,reject)=>{
   const timer=setTimeout(()=>reject(new Error('图片加载超时，请移除无法访问的图片后重试')),10000)
   const finish=()=>{clearTimeout(timer);image.naturalWidth?resolve():reject(new Error('图片加载失败，请检查图片链接或导入本机图片'))}
   if(image.complete)finish();else{image.onload=finish;image.onerror=finish}
  })))
  const options={margin:[16,14,18,14],filename:'文档.pdf',image:{type:'jpeg' as const,quality:.98},html2canvas:{scale:2,useCORS:true,backgroundColor:'#ffffff',windowWidth:800},jsPDF:{unit:'mm',format:'a4',orientation:'portrait' as const},pagebreak:{mode:['css','legacy']}}
  await html2pdf().set({...options,margin:[16,14,18,14]}).from(content).save()
 }finally{host.remove()}
}
