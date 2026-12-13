"""Browser checks of anonymous mode and a synthetic authenticated response.
No licensed or actual private dataset is used by public CI."""
from pathlib import Path
import json
from playwright.sync_api import sync_playwright
root=Path('site')
data=json.loads((root/'data.json').read_text())
private=json.loads(json.dumps(data))
c=json.loads(json.dumps(data['charts'][0]))
c.update(id='synthetic_private_test',benchmark='AA Intelligence Index',version='0.0-test',label='Synthetic test benchmark',snapshot='2099-01-01')
private['charts'].append(c)
host='https://coding-agent-pareto.christorng.idv.tw/'
with sync_playwright() as pw:
    browser=pw.chromium.launch()
    for width,height in [(360,780),(1440,900)]:
        for logged in (False,True):
            page=browser.new_page(viewport={'width':width,'height':height})
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            def route(r):
                path=r.request.url.removeprefix(host).split('?')[0]
                if path=='api/private/data':
                    if logged:
                        r.fulfill(status=200,content_type='application/json',body=json.dumps(private))
                    else:
                        r.fulfill(status=401,body='Unauthorized')
                elif path=='api/private/login':
                    r.fulfill(status=401,body='Login mock')
                elif path in ('','app.js','style.css','data.json'):
                    file=root/(path or 'index.html')
                    r.fulfill(status=200,body=file.read_text(),content_type={'html':'text/html','js':'text/javascript','css':'text/css','json':'application/json'}[file.suffix[1:]])
                else:
                    r.fulfill(status=404,body='Not found')
            page.route(host+'**',route)
            page.goto(host)
            page.locator('#chart-area svg').wait_for()
            if logged:
                page.locator('#public-only').wait_for()
                assert page.locator('#private-badge').is_visible()
                assert page.locator('#private-chart-badge').is_visible()
                assert '🔒' in page.locator('#snapshot-picker option:checked').inner_text()
                assert '🔒' in page.locator('#benchmark-picker option:checked').inner_text()
                assert page.locator('#rows tr').count()>0
                assert '🔒' in page.locator('#rows tr').first.inner_text()
                page.locator('#public-only').click()
                assert not page.locator('#private-badge').is_visible()
                assert page.locator('#benchmark-picker option[value="AA Intelligence Index"]').count()==0
                page.locator('#public-only').click()
                assert page.locator('#benchmark-picker option[value="AA Intelligence Index"]').count()==1
            else:
                assert not page.locator('#public-only').is_visible()
                assert page.locator('#benchmark-picker option[value="AA Intelligence Index"]').count()==0
                assert not page.locator('#private-badge').is_visible()
                assert page.url==host
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
            assert not errors,errors
            page.close()
    browser.close()
print('Anonymous and synthetic authenticated browser checks passed')
