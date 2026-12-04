type Level = 'debug'|'info'|'warn'|'error'|'fatal'
export const normalizedRoute = (route:string) => route.split('?')[0].replace(/\/[0-9]+(?=\/|$)/g,'/:id').replace(/\/[a-f0-9-]{32,36}(?=\/|$)/g,'/:id').slice(0,180)
// Only approved scalar fields cross the logging boundary; never serialize an Error or request.
export const logEvent = (input:Record<string,unknown>&{level:Level;service:string},sink?:(line:string)=>void) => {
 const row:Record<string,unknown>={timestamp:new Date().toISOString(),level:input.level,service:input.service}
 for(const field of ['trace_id','job_id','website_id','duration_ms','db_duration_ms','status','error_code','retry_count','rows_read','rows_written']){
  const value=input[field];if(typeof value==='number'&&Number.isFinite(value)||typeof value==='string'&&/^[a-zA-Z0-9_:.-]{1,100}$/.test(value))row[field]=value
 }
 if(typeof input.route==='string')row.route=normalizedRoute(input.route)
 const line=JSON.stringify(row)
 if(sink)sink(line);else if(['error','fatal'].includes(input.level))console.error(line);else if(input.level==='warn')console.warn(line);else console.log(line)
}
