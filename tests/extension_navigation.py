"""Navigate the extension using its current user-facing tool names."""
from playwright.sync_api import expect

def navigate(panel,label,preserve_page=False):
 nav=panel.get_by_role('navigation',name='收集入口',exact=True)
 name=label
 direct=nav.get_by_role('button',name=name,exact=True)
 if name in ['网站','GSC','Site','录入']:
  expect(direct).to_be_enabled()
  if preserve_page:direct.evaluate('el=>el.click()')
  else:direct.click()
  return
 trigger=nav.get_by_role('button',name='更多工具',exact=True)
 expect(trigger).to_be_enabled()
 if preserve_page:trigger.evaluate('el=>el.click()')
 else:trigger.click()
 item=panel.get_by_role('menuitemradio',name=name,exact=True)
 expect(item).to_be_enabled()
 if preserve_page:item.evaluate('el=>el.click()')
 else:item.click()

def expect_tool(panel,label):
 expect(panel.locator('.tool-switcher [aria-current="page"]')).to_have_text(label)
