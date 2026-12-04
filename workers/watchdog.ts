import { watchdog } from '../functions/domain/operations'
import type { OperationsEnv } from '../functions/domain/job-runner'
export default { async scheduled(_event:ScheduledController,env:OperationsEnv){await watchdog(env)} }
