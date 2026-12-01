import { exportStyles, downloadBlob } from './exportStyles'
export const buildWordDocument=(html:string)=>`<!doctype html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/1999/xhtml"><head><meta charset="utf-8"><title>文档</title><style>${exportStyles}</style></head><body><div class="markdown-export-document">${html}</div></body></html>`
export function exportWord(html:string){downloadBlob(new Blob(['\ufeff',buildWordDocument(html)],{type:'application/msword;charset=utf-8'}),'文档.doc')}
