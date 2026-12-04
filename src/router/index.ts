import { createRouter, createWebHistory } from 'vue-router'
import Login from '../views/Login.vue'
import WorkspaceLayout from '../layouts/WorkspaceLayout.vue'
import { clearWorkspaceCache } from '../utils/workspaceCache'
let loggingOut = false
import {forgetBusinessReplica,hasSharedCache} from '../utils/localCache'
import { useAuth } from '../utils/auth'

const router = createRouter({
    history: createWebHistory(),
    scrollBehavior(to, from, saved) { return saved || (to.path === from.path ? undefined : { top: 0 }) },
    routes: [
        {
            path: '/',
            redirect: '/login'
        },
        {
            path: '/login',
            name: 'Login',
            component: Login
        },
        {
            path: '/',
            component: WorkspaceLayout,
            meta: { requiresAuth: true },
            children: [
                { path: 'prompts', name: 'Prompts', component: () => import('../views/Prompts.vue') },
                { path: 'articles', name: 'Articles', component: () => import('../views/Articles.vue') },
                { path: 'keywords', name: 'Keywords', component: () => import('../views/Keywords.vue') },
                { path: 'finance', name: 'Finance', component: () => import('../views/Finance.vue') },
                { path: 'website-management', name: 'WebsiteManagement', component: () => import('../views/WebsiteManagement.vue') },
                { path: 'home', name: 'Home', component: () => import('../views/Home.vue') },
                { path: 'work', name: 'WorkQueue', component: () => import('../views/WorkQueue.vue') },
                { path: 'batches', name: 'Batches', component: () => import('../views/Batches.vue') },
                { path: 'batches/:id', name: 'BatchDetail', component: () => import('../views/BatchDetail.vue') },
                { path: 'monitor', name: 'Monitor', component: () => import('../views/Monitor.vue') },
                { path: 'domains', name: 'Domains', component: () => import('../views/Domains.vue') },
                { path: 'resources', name: 'Resources', component: () => import('../views/Resources.vue') },
                { path: 'adsense', name: 'Adsense', component: () => import('../views/Adsense.vue') },
                { path: 'data', name: 'Data', component: () => import('../views/DataManagement.vue') }
            ]
        }
    ]
})

// 路由守卫
router.beforeEach(async (to, _from, next) => {
    const auth = useAuth()
    const token = auth.getAuthToken()

    if (to.meta.requiresAuth && !token) {
        next('/login')
    } else if (to.name === 'Login' && token && !loggingOut) {
        next({ name: 'Home' })
    } else {
        next()
    }
})

router.afterEach(to => { if (to.name === 'Login' && !useAuth().getAuthToken()) clearWorkspaceCache() })

export const logoutWorkspace = async () => {
    loggingOut = true
    try {
        const failure = await router.push({ name: 'Login' })
        if (!failure) { const token=useAuth().getAuthToken()?.token;if(token&&await hasSharedCache())await forgetBusinessReplica(token);useAuth().clearAuth(); clearWorkspaceCache() }
    } finally { loggingOut = false }
}
export default router
