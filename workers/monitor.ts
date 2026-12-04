import { consumeJob, scheduleOperations, type OperationsEnv } from '../functions/domain/job-runner'
import { pruneCollections } from '../functions/domain/collection-retention'
import { runFaviconTick } from '../functions/domain/favicons'
import { runMonitorTick } from '../functions/domain/monitor'

type MonitorEnv = OperationsEnv
export default {
    async queue(batch: MessageBatch<{job_id:string}>, env:MonitorEnv) {
        for (const message of batch.messages) {
            try { if (typeof message.body?.job_id === 'string') await consumeJob(env,message.body.job_id); message.ack() }
            catch { message.retry({delaySeconds:60}) }
        }
    },
    async scheduled(_event: ScheduledController, env: MonitorEnv) {
        if (env.OPERATIONS_ENABLED === 'true') { await scheduleOperations(env); return }
        await pruneCollections(env.DB)
        if (env.MONITOR_ENABLED !== 'true') return
        await Promise.all([runMonitorTick(env.DB), runFaviconTick(env.DB)])
    }
}
