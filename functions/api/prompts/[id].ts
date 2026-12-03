import { promptApi } from '../../utils/prompt-api'
import { getPrompt, savePrompt, savePromptBody, favoritePrompt, deletePrompt, promptId } from '../../domain/prompts'
export const onRequestGet = promptApi(context => getPrompt(context.env.DB,promptId(context.params.id)))
export const onRequestPut = promptApi(async context => savePrompt(context.env.DB,await context.request.json(),promptId(context.params.id)))
export const onRequestPatch = promptApi(async context => {
 const body=await context.request.json(),id=promptId(context.params.id)
 return body&&typeof body==='object'&&Object.prototype.hasOwnProperty.call(body,'content')?savePromptBody(context.env.DB,id,body):favoritePrompt(context.env.DB,id,body)
})
export const onRequestDelete = promptApi(context => deletePrompt(context.env.DB,promptId(context.params.id)))
