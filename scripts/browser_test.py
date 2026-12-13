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
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
            assert not errors,errors
            page.close()
    browser.close()
print('Anonymous and synthetic authenticated browser checks passed')
