"""Navigate the extension's user-facing tool menu, retaining legacy test names."""
from playwright.sync_api import expect

LABELS={'当前网站':'网站','GSC 采集':'GSC','快捷录入':'录入','提示词':'提示词','域名续费':'续费','维护地址':'维护','月收入':'收入','Markdown':'MD'}

def navigate(panel,label,preserve_page=False):
 trigger=panel.get_by_role('button',name='切换工具',exact=True)
 if preserve_page:trigger.evaluate('el=>el.click()')
 else:trigger.click()
 item=panel.get_by_role('menuitemradio',name=LABELS.get(label,label),exact=True)
 if preserve_page:item.evaluate('el=>el.click()')
 else:item.click()

def expect_tool(panel,label):
 expect(panel.get_by_role('button',name='切换工具',exact=True)).to_have_text(LABELS.get(label,label))
