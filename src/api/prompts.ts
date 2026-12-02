import { cachedGet, invalidateData, setCachedValue } from '../utils/workspaceCache'
import { api } from '../utils/request'
import type { Prompt, PromptList, PromptFields, PromptCategories } from '../../shared/prompts'
export type { Prompt, PromptSummary, PromptList, PromptFields, PromptCategory, PromptCategories } from '../../shared/prompts'
export const getPrompts = (params: URLSearchParams, force=false) => cachedGet<PromptList>(`/api/prompts?${params}`,force)
export const getPrompt = (id: number, force=false) => cachedGet<Prompt>(`/api/prompts/${id}`,force)
export const getPromptCategories = (force=false) => cachedGet<PromptCategories>('/api/prompt-categories',force)
const changed = async <T>(operation: Promise<T>) => { const result=await operation; invalidateData('/api/prompts','/api/prompt-categories'); if (result && typeof result==='object' && 'id' in result) await setCachedValue(`/api/prompts/${result.id}`,result); return result }
export const savePrompt = (fields: PromptFields, id?: number) => changed(id ? api.put<Prompt>(`/api/prompts/${id}`,fields) : api.post<Prompt>('/api/prompts',fields))
export const favoritePrompt = (id: number, favorite: boolean) => changed(api.patch<Prompt>(`/api/prompts/${id}`,{is_favorite:favorite}))
export const deletePrompt = (id: number) => changed(api.delete(`/api/prompts/${id}`))
export const savePromptCategory = (name: string, id?: number) => changed(id ? api.put(`/api/prompt-categories/${id}`,{name}) : api.post('/api/prompt-categories',{name}))
export const deletePromptCategory = (id: number) => changed(api.delete(`/api/prompt-categories/${id}`))
