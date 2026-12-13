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
data['locked_charts'].append({k:c[k] for k in ('id','benchmark','version','snapshot','platforms')}|{'models':[{'provider':'Synthetic Vendor','model':'Synthetic Model'}]})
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
                elif path in ('','app.js','style.css','data.json','favicon.svg','pareto-frontier-v2.svg','pareto-sweet-spot-v3.svg'):
                    file=root/(path or 'index.html')
                    r.fulfill(status=200,body=json.dumps(data) if path=='data.json' else file.read_text(),content_type={'html':'text/html','js':'text/javascript','css':'text/css','json':'application/json','svg':'image/svg+xml'}[file.suffix[1:]])
                else:
                    r.fulfill(status=404,body='Not found')
            page.route(host+'**',route)
            page.goto(host)
            page.locator('#chart-area svg').wait_for()
            if logged:
                page.locator('#public-only').wait_for()
                page.locator('#benchmark-picker').select_option('AA Intelligence Index')
                page.locator('#snapshot-picker').select_option('synthetic_private_test')
                assert page.locator('#private-badge').is_visible()
                assert page.locator('#rows tr').count()>0
                page.locator('#public-only').click()
            else:
                assert not page.locator('#public-only').is_visible()
                page.locator('#benchmark-picker').select_option('AA Intelligence Index')
                page.locator('#snapshot-picker').select_option('synthetic_private_test')
            assert '🔒' in page.locator('#snapshot-picker option:checked').inner_text()
            assert '🔒' in page.locator('#benchmark-picker option:checked').inner_text()
            assert page.locator('#locked-message').is_visible()
            assert page.locator('#chart-area svg').count()==0
            assert page.locator('#chart-legend').is_visible()
            assert 'Synthetic Model' in page.locator('#chart-legend').inner_text()
            assert page.locator('#rows tr').count()==0
            for id in ('reset-range','range-mode','point-mode','label-mode','x-min-value','y-max-grip','export-action','select-all'):
                assert page.locator('#'+id).is_disabled(),id
            assert page.locator('#benchmark-picker').is_enabled()
            assert page.locator('#snapshot-picker').is_enabled()
            if logged:
                page.locator('#unlock-chart').click()
                assert page.locator('#chart-area svg').is_visible()
                assert page.locator('#snapshot-picker').input_value()=='synthetic_private_test'
                assert page.locator('#export-action').is_enabled()
                assert page.locator('#rows tr').count()>0
                page.locator('#public-only').click()
            page.locator('#benchmark-picker').select_option(data['charts'][0]['benchmark'])
            assert page.locator('#chart-area svg').is_visible()
            assert page.locator('#reset-range').is_enabled()
            assert page.locator('#export-action').is_enabled()
            # Linear cost is anchored to zero even when restoring an old URL.
            assert page.evaluate("() => bounds.xmin === 0")
            assert page.locator('#x-min-value').is_disabled()
            assert page.locator('#x-min-grip').is_disabled()
            assert '$0' in page.locator('#chart-area .svg-tick').all_text_contents()
            assert page.evaluate("() => {restoreQuery(new URLSearchParams('xmin=0.01'));return bounds.xmin===0}")
            assert page.evaluate("() => {setCostScale('log');return bounds.xmin>0}")
            assert page.locator('#x-min-value').is_enabled()
            assert page.locator('#x-min-grip').is_enabled()
            assert page.evaluate("() => {setCostScale('linear');return bounds.xmin===0}")
            assert page.locator('#x-min-value').is_disabled()
            # Both public and locked snapshots follow descending capture date.
            for benchmark in page.locator('#benchmark-picker option').evaluate_all('es=>es.map(e=>e.value)'):
                page.locator('#benchmark-picker').select_option(benchmark)
                dates=page.locator('#snapshot-picker option').evaluate_all(r"es=>es.map(e=>e.textContent.match(/[0-9]{4}-[0-9]{2}-[0-9]{2}/)?.[0])")
                assert dates==sorted(dates,reverse=True),dates
            page.locator('.brand').hover()
            assert page.locator('.brand').evaluate("e=>getComputedStyle(e).textDecorationLine")=='none'
            assert page.locator('.brand .mark').get_attribute('src')==page.locator('link[rel=icon]').get_attribute('href')
            assert page.locator('.brand .mark').evaluate("e=>e.complete&&e.naturalWidth>0")
            icon=(root/'pareto-sweet-spot-v3.svg').read_text()
            assert '#20b2a4' in icon and '#ffce65' in icon and 'stroke-dasharray' in icon
            assert page.locator('link[rel=icon]').get_attribute('href')=='./pareto-sweet-spot-v3.svg'
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
            assert not errors,errors
            page.close()
    browser.close()
print('Anonymous and synthetic authenticated browser checks passed')
