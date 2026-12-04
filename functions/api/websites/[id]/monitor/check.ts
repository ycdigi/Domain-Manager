import { enqueueJob, digest, jobReceipt } from '../../../../domain/jobs'
import { checkOne, getMonitorDetail } from '../../../../domain/monitor'
import { monitorApi, monitorId } from '../../../../utils/monitor-api'
export const onRequestPost = monitorApi(async context => {
    const id = monitorId(context.params.id)
    if(context.env.OPERATIONS_ENABLED==='true'){
        const raw=context.request.headers.get('Idempotency-Key')||crypto.randomUUID()
        return jobReceipt(await enqueueJob(context.env.DB,{type:'monitor_check',owner:context.env.USER,payload:{website_id:id},dedupeKey:'request:'+await digest(context.env.USER+'|'+raw),resourceKey:'monitor:'+id,priority:2,traceId:(context.data as {traceId?:string})?.traceId}))
    }
    await checkOne(context.env.DB, id)
    return getMonitorDetail(context.env.DB, id)
})
