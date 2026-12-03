import assert from 'node:assert/strict'
import { test, after } from 'node:test'
import { createServer } from 'vite'
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false},appType:'custom'})
after(()=>server.close())
const core=()=>server.ssrLoadModule('/extension/src/markdown/core.ts')
test('plain text removes Markdown formatting but preserves readable structure and literal code',async()=>{
 const {processMarkdown}=await core()
 const result=processMarkdown('# Title\n\n**Bold** and [link](https://example.test) &amp; 中文\n\n- item\n- second\n\n| Name | Value |\n| --- | --- |\n| A | 12 |\n\n```js\nconst value = "<tag> **literal**"\n```',[])
 assert.equal(result.text,'Title\n\nBold and link & 中文\n\nitem\nsecond\n\nName\tValue\nA\t12\n\nconst value = "<tag> **literal**"')
 assert.equal(processMarkdown('**Bold** [链接文字](https://example.test)',[]).text,'Bold 链接文字')
})
test('ordinary pages default to Markdown while collectors and explicit bindings retain their targets',async()=>{
 const {toolForPage,defaultToolBindings}=await server.ssrLoadModule('/extension/src/tool-bindings.ts')
 for(const page of ['https://example.test/article','https://chatgpt.com/','https://www.google.com/search?q=hello','https://www.google.com/search?q=site:example.test','chrome://extensions/',''])assert.equal(toolForPage(page,defaultToolBindings),'markdown',page)
 assert.equal(toolForPage('https://search.google.com/search-console/performance/search-analytics',defaultToolBindings),'gsc')
 assert.equal(toolForPage('https://app.ahrefs.com/dashboard',defaultToolBindings),'ahrefs')
 assert.equal(toolForPage('https://example.test/wp-admin/edit.php',[{pattern:'example.test/wp-admin',tool:'quick',enabled:true}]),'quick')
})
test('cleanup removes citations while preserving fenced code, inline code and both math forms',async()=>{
 const {processMarkdown,defaultRegexRules}=await core()
 const source='正文 [22]\n\n````md\n```\n[22]\n````\n\n`[22]` ``a `[22]` b`` $x[22]$ \\(x[22]\\)\n\n$$\nx[22]\n$$'
 const result=processMarkdown(source,defaultRegexRules)
 assert.ok(result.markdown.startsWith('正文\n'))
 for(const literal of ['````md\n```\n[22]\n````','`[22]`','``a `[22]` b``','$x[22]$','\\(x[22]\\)','$$\nx[22]\n$$'])assert.ok(result.markdown.includes(literal),literal)
 assert.deepEqual(result.errors,[])
})
test('invalid regex is reported and skipped without blocking valid rules or deleting rules on reload',async()=>{
 const {processMarkdown,hydrateRegexRules}=await core()
 const rules=[{id:'bad',name:'坏规则',pattern:'[',replacement:'',flags:'g',enabled:true},{id:'good',name:'替换',pattern:'hello',replacement:'你好',flags:'g',enabled:true}]
 const result=processMarkdown('hello',rules)
 assert.equal(result.markdown,'你好');assert.equal(result.errors[0].id,'bad')
 assert.deepEqual(hydrateRegexRules(rules).map(r=>r.id),['bad','good'])
 assert.deepEqual(hydrateRegexRules([]),[])
})
test('heading normalization changes only prose and retains code and math literally',async()=>{
 const {normalizeHeadings}=await core()
 assert.equal(normalizeHeadings('### H2: 标题\n#### 小标题\n\n```md\n### H2: code\n#### code\n```\n\n$$\n#### math\n$$'),'## 标题\n### 小标题\n\n```md\n### H2: code\n#### code\n```\n\n$$\n#### math\n$$')
})
test('conversion repairs missing table delimiters and glued headings, retaining task lists',async()=>{
 const {processMarkdown}=await core()
 const {html}=processMarkdown('开场。 ## 标题\n| 名称 | 点击 |\n| A | 12 |\n\n- [x] 已完成\n- [ ] 待办',[])
 assert.match(html,/<h2>标题<\/h2>/);assert.match(html,/<table>/);assert.match(html,/<td>12<\/td>/);assert.match(html,/type="checkbox"/)
})
test('raw HTML and dangerous URLs cannot create executable preview or export content',async()=>{
 const {processMarkdown}=await core()
 const {html}=processMarkdown('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[危险](javascript:alert%281%29) ![x](data:text/html;base64,AAAA) [安全](https://example.test/ "a & b")',[])
 assert.ok(!html.includes('<script>'));assert.ok(!html.includes('<img src=x'));assert.ok(!html.includes('href="javascript:'));assert.ok(!html.includes('src="data:text'))
 assert.match(html,/href="https:\/\/example.test\/"/);assert.match(html,/rel="noopener noreferrer"/);assert.match(html,/title="a &amp; b"/)
})
test('Word uses the processed result in a standalone document and HTML-based .doc format',async()=>{
 const {buildWordDocument}=await server.ssrLoadModule('/extension/src/markdown/word.ts')
 const value=buildWordDocument('<h1>中文</h1><p>正文</p>')
 assert.match(value,/<html[^>]+xmlns:w=/);assert.match(value,/<meta charset="utf-8"/);assert.match(value,/<h1>中文<\/h1>/)
})
test('global Markdown draft persists locally and logout clears it without a network request',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts')
 const state={connection:{origin:'https://example.test',token:'session'}},browser={storage:{local:{get:async()=>structuredClone(state),set:async value=>Object.assign(state,value),remove:async keys=>{for(const key of keys)delete state[key]}}}}
 const bridge=createBridge(browser,async()=>{throw new Error('must stay local')})
 await bridge({type:'TOOL_DRAFT',key:'markdown:global',value:{version:1,source:'# 私人草稿',rules:[],autoCopyHtml:false,view:'edit'}})
 assert.equal((await bridge({type:'TOOL_DRAFT',key:'markdown:global'})).source,'# 私人草稿')
 await bridge({type:'LOGOUT'});assert.equal(await bridge({type:'TOOL_DRAFT',key:'markdown:global'}),null)
})
test('a delayed Markdown save from a logged out or different user cannot resurrect private text',async()=>{
 const {createBridge}=await server.ssrLoadModule('/extension/src/bridge.ts')
 const state={draftOwner:'https://example.test|new-user'},browser={storage:{local:{get:async()=>structuredClone(state),set:async value=>Object.assign(state,value),remove:async keys=>{for(const key of keys)delete state[key]}}}}
 const bridge=createBridge(browser)
 await assert.rejects(bridge({type:'TOOL_DRAFT',key:'markdown:global',owner:'https://example.test|old-user',value:{source:'private'}}),/工作区已切换/)
 assert.equal(state.toolDrafts,undefined)
 await bridge({type:'TOOL_DRAFT',key:'markdown:global',owner:'https://example.test|new-user',value:{source:'same user after 401'}})
 assert.equal((await bridge({type:'TOOL_DRAFT',key:'markdown:global',withOwner:true})).owner,'https://example.test|new-user')
 await bridge({type:'LOGOUT'})
 await assert.rejects(bridge({type:'TOOL_DRAFT',key:'markdown:global',owner:'https://example.test|new-user',value:{source:'private'}}),/工作区已切换/)
})
test('broad user cleanup rules cannot consume inline literal content',async()=>{
 const {processMarkdown}=await core()
 const result=processMarkdown('remove `code [22]` and $math[22]$',[{id:'all',name:'remove prose',pattern:'.+',replacement:'',flags:'g',enabled:true}])
 assert.ok(result.markdown.includes('`code [22]`'))
 assert.ok(result.markdown.includes('$math[22]$'))
})
test('CRLF source retains its literal characters while HTML renders a code block',async()=>{
 const {processMarkdown}=await core()
 const result=processMarkdown('正文\r\n\r\n```text\r\nA [22]\r\n```',[])
 assert.equal(result.markdown,'正文\r\n\r\n```text\r\nA [22]\r\n```')
 assert.match(result.html,/<code[^>]*>A \[22\]/)
})
