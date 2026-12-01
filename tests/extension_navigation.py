"""Navigate the extension's user-facing tool menu, retaining legacy test names."""
from playwright.sync_api import expect

LABELS={'当前网站':'网站','GSC 采集':'GSC','快捷录入':'录入','提示词':'提示词','域名续费':'续费','维护地址':'维护','月收入':'收入','Markdown':'MD'}

def navigate(panel,label,preserve_page=False):
 nav=panel.get_by_role('navigation',name='收集入口',exact=True)
 name=LABELS.get(label,label)
 direct=nav.get_by_role('button',name=name,exact=True)
 if name in ['网站','GSC','Site','录入']:
  if preserve_page:direct.evaluate('el=>el.click()')
  else:direct.click()
  return
 trigger=nav.get_by_role('button',name='更多工具',exact=True)
 if preserve_page:trigger.evaluate('el=>el.click()')
 else:trigger.click()
 item=panel.get_by_role('menuitemradio',name=name,exact=True)
 if preserve_page:item.evaluate('el=>el.click()')
 else:item.click()

def expect_tool(panel,label):
 expect(panel.locator('.tool-switcher [aria-current="page"]')).to_have_text(LABELS.get(label,label))
