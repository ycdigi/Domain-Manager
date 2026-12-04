// Read-model adapter contracts only. Workers' DOM globals must not replace Chrome DOM types.
export {}
declare global {
 interface D1Result<T=Record<string,unknown>> {results:T[];success:boolean;meta:{changes:number;[key:string]:unknown}}
 interface D1PreparedStatement {bind(...values:unknown[]):D1PreparedStatement;first<T=Record<string,unknown>>(column?:string):Promise<T|null>;all<T=Record<string,unknown>>():Promise<D1Result<T>>;run<T=Record<string,unknown>>():Promise<D1Result<T>>}
 interface D1Database {prepare(sql:string):D1PreparedStatement;batch<T=unknown>(statements:D1PreparedStatement[]):Promise<D1Result<T>[]>}
 interface Queue<T=unknown>{send(body:T):Promise<void>;sendBatch(messages:{body:T}[]):Promise<void>}
 interface R2Bucket {put(key:string,value:unknown,options?:unknown):Promise<unknown>;get(key:string):Promise<{body:ReadableStream;arrayBuffer():Promise<ArrayBuffer>}|null>;delete(key:string):Promise<void>;list(options?:unknown):Promise<{objects:{key:string}[]}>}
 type EventContext<E,P,D>={env:E;params:Record<string,string|string[]>;data:D;request:Request;waitUntil(promise:Promise<unknown>):void;next():Promise<Response>}
 type PagesFunction<E=unknown,P=string,D=Record<string,unknown>>=(context:EventContext<E,P,D>)=>Response|Promise<Response>
}
