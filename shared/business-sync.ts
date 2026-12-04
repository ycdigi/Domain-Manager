import {backupColumns} from './backup-format'
// Monitor checks are retained business evidence; operational queues/logs and credentials are excluded.
export const businessColumns=backupColumns
export const replicaProtocol=3
export interface SyncTable {version:number;columns:string[]}
export interface SyncManifest {protocol:number;tables:Record<string,SyncTable>}
