"""Browser checks of anonymous mode and a synthetic authenticated response.
No licensed or actual private dataset is used by public CI."""
from pathlib import Path
import json
import math
import xml.etree.ElementTree as ET
from playwright.sync_api import sync_playwright
root=Path('site')
data=json.loads((root/'data.json').read_text())
private=json.loads(json.dumps(data))
c=json.loads(json.dumps(data['charts'][0]))
c.update(platforms=['Copilot'],separate_agents=False,id='synthetic_private_test',benchmark='AA Intelligence Index',version='0.0-test',label='Synthetic test benchmark',snapshot='2099-01-01')
c['points']=[]
# Synthetic dense series: the real private scores are never copied into public CI.
for model,offset in [('Synthetic Alpha',0),('Synthetic Beta',4),('Synthetic Gamma',8)]:
    m={'provider':'Synthetic Vendor','model':model,'country':'US','china':False,'platforms':{'Copilot':{'status':'Synthetic','rate':None}}}
    private['catalog'].append(m)
    for i,effort in enumerate(('low','medium','high','xhigh','max')):
        c['points'].append({'provider':m['provider'],'model':model,'country':'US','china':False,'harness':'AA model evaluation','effort':effort,'score':40+i*4+offset,'cost':0.2+i*.22+offset*.015,'discount':1,'base_cost':0.2+i*.22+offset*.015,'source':'https://example.com/synthetic'})
private['charts'].append(c)
# Supply a synthetic cross-agent AA result for the authenticated default.
# The public manifest contains only benchmark/model identities, no actual values.
aa_manifest=next(x for x in data['locked_charts'] if x['benchmark']=='AA Coding Agent Index' and x['version']=='2.1')
aa_chart=json.loads(json.dumps(data['charts'][0]))
aa_chart.update({k:aa_manifest[k] for k in ('id','benchmark','version','snapshot','platforms')})
aa_chart.update(label='Synthetic cross-agent benchmark',separate_agents=True)
aa_chart['points']=[{**private['charts'][0]['points'][0], 'harness':'Synthetic Agent','score':42,'cost':0.25,'base_cost':0.25,'discount':1,'source':'https://example.com/synthetic-aa'}]
# Synthetic measurements: native exact effort takes precedence, other effort is
# reference only, unknown platform model never enters a Kiro view.
reference={**c['points'][0], 'harness':'Codex','score':99,'cost':0.01,'base_cost':0.01,'source':'https://example.com/synthetic-reference'}
native={**reference,'harness':'Kiro','score':41,'cost':0.4,'base_cost':0.4}
another={**reference,'effort':'high','score':41,'cost':0.3,'base_cost':0.3}
extreme={**reference,'model':'Synthetic Beta','score':99,'cost':100,'base_cost':100}
private['catalog'][next(i for i,m in enumerate(private['catalog']) if m['model']=='Synthetic Beta')]['platforms']['Kiro']={'status':'Active'}
missing={**reference,'model':'Not in Kiro'}
private['catalog'][next(i for i,m in enumerate(private['catalog']) if m['model']=='Synthetic Alpha')]['platforms']['Kiro']={'status':'Active'}
second={**another,'harness':'Other Agent','score':41.6,'cost':0.35,'base_cost':0.35}
aa_chart['points'].extend([reference,native,another,second,extreme,missing])
aa2_manifest=next(x for x in data['locked_charts'] if x['benchmark']=='AA Coding Agent Index' and x['version']=='2.0')
aa2={**aa_chart,**{k:aa2_manifest[k] for k in ('id','version','snapshot')},'points':[{**p,'measurement_version':'2.0'} for p in aa_chart['points'] if p.get('harness')!='Kiro']}
private['charts'].append(aa2)
private['charts'].append(aa_chart)
# Authenticated version can contain additional private measurements without duplicating the public entry.
extra=json.loads(json.dumps(private['charts'][0]['points'][0]))
extra.update(effort='synthetic-private-effort',source='https://example.com/private')
private['charts'][0]['points'].append(extra)
foreign=json.loads(json.dumps(c['points'][0]))
foreign.update(harness='Codex',effort='synthetic-foreign-effort')
c['points'].append(foreign)
data['locked_charts'].append({k:c[k] for k in ('id','benchmark','version','snapshot','platforms')}|{'models':[{'provider':'Synthetic Vendor','model':'Synthetic Model'}]})
# Codex model data here is synthetic only, including a documented-but-unscored model.
cx={**c,'platforms':['Codex'],'id':'synthetic_codex_test','snapshot':'2099-01-02',
    'label':'Synthetic Codex model benchmark','points':[{**c['points'][0]}]}
code_rate={'credit_input':6,'credit_cached_input':1,'credit_output':30}
models=[{'provider':'Synthetic Vendor','model':m,'country':'US','china':False,
         'platforms':{'Codex':{'status':'Synthetic','rate':code_rate}}}
        for m in (cx['points'][0]['model'],'Synthetic Unscored')]
private['catalog'].extend([models[1]])
existing=next(m for m in private['catalog'] if m['model']==models[0]['model'] and m['provider']==models[0]['provider'])
existing['platforms'].update(models[0]['platforms'])
data['catalog'].extend(models)
private['charts'].append(cx)
ki={**cx,'platforms':['Kiro'],'id':'synthetic_kiro_intelligence','label':'Synthetic Kiro model benchmark'}
private['charts'].append(ki)
data['locked_charts'].append({k:cx[k] for k in ('id','benchmark','version','snapshot','platforms')}|{'models':[{'provider':models[0]['provider'],'model':models[0]['model']}]})
# Check the icon geometry independently of rendering and browser size.
ns={'s':'http://www.w3.org/2000/svg'}
icon_tree=ET.parse(root/'pareto-sweet-spot-v4.svg')
group=icon_tree.find('s:g',ns)
assert group.get('stroke-linecap')=='round'
assert float(group.get('stroke-width'))==2.6
dash,gap=map(float,group.get('stroke-dasharray').split())
assert 3*dash+2*gap==100
assert gap*6*math.pi/100>2.6
arcs=group.findall('s:path',ns)
assert len(arcs)==3
ends=[]
for a in arcs:
    tokens=a.get('d').replace('M','').replace('A',' ').split()
    x,y,rx,ry,rotation,large,sweep,X,Y=map(float,tokens)
    assert rx==ry==18 and rotation==large==0 and sweep==1
    assert math.isclose(math.hypot(X-x,Y-y),18)
    assert X>x and Y<y and a.get('pathLength')=='100'
    ends.append(((x,y),(X,Y)))
assert ends[2][0]==ends[0][1]
assert ends[2][1]==ends[1][1]
assert [a.get('class') for a in arcs]==['pareto','pareto','sweet']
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
                elif path in ('','app.js','style.css','data.json','favicon.svg','pareto-frontier-v2.svg','pareto-sweet-spot-v3.svg','pareto-sweet-spot-v4.svg'):
                    file=root/(path or 'index.html')
                    r.fulfill(status=200,body=json.dumps(data) if path=='data.json' else file.read_text(),content_type={'html':'text/html','js':'text/javascript','css':'text/css','json':'application/json','svg':'image/svg+xml'}[file.suffix[1:]])
                else:
                    r.fulfill(status=404,body='Not found')
            page.route(host+'**',route)
            page.goto(host)
            page.locator('#chart-area svg').wait_for()
            assert page.locator('.platform-btn').evaluate_all("es=>es.map(e=>e.dataset.platform)")==['All','Copilot','Kiro','Claude Code','Codex']
            assert page.locator('#benchmark-picker option[value="AA Coding Agent Index"]').count()==1
            assert page.locator('#benchmark-picker option[value="AA Intelligence Index"]').count()==0
            if logged:
                page.locator('#public-only').wait_for()
            page.locator('.platform-btn[data-platform=Codex]').click()
            if logged:
                assert page.locator('#benchmark-picker').input_value()=='AA Coding Agent Index'
                page.locator('#benchmark-picker').select_option('AA Intelligence Index')
            assert page.locator('#benchmark-picker').input_value()=='AA Intelligence Index'
            assert page.locator('#benchmark-picker option[value="AA Coding Agent Index"]').count()==1
            assert page.locator('#catalog-heading').inner_text()=='Codex model catalog'
            assert 'Synthetic Unscored' in page.locator('#catalog-rows').inner_text()
            assert '6 / 1 / 30 credits / 1M tokens' in page.locator('#catalog-rows').inner_text()
            assert page.get_by_label('Model Synthetic Unscored').count()==0
            assert page.locator('#chart-area svg').is_visible()==logged
            if not logged:
                assert page.locator('#locked-message').is_visible()
                assert page.locator('#export-action').is_disabled()
            page.locator('#codex-run-links a').first.click()
            page.locator('#codex-run-filter').wait_for()
            if logged:
                page.locator('#public-only').wait_for()
            assert page.locator('#benchmark-picker').input_value()=='Terminal-Bench 4.1 per trial'
            assert page.evaluate("() => visible().length && visible().every(r=>isCodexRun(r.harness))")
            assert page.evaluate("() => document.documentElement.scrollWidth <= innerWidth + 1")
            if width<=780 and page.locator('#mobile-settings').is_visible():
                page.locator('#mobile-settings').click()
            page.locator('#export-kind').select_option('view-csv')
            with page.expect_download() as event:
                page.locator('#export-action').click()
            import csv
            with open(event.value.path(),encoding='utf-8') as exported:
                rows=list(csv.DictReader(exported))
            assert rows and all(r['harness'].strip().lower() in ('codex','codex cli','openai codex','openai codex cli') for r in rows)
            page.locator('#clear-codex-runs').click()
            assert 'harness=' not in page.url
            assert page.evaluate("() => viewPoints().some(r=>!isCodexRun(r.harness))")
            page.goto(host)
            page.locator('#chart-area svg').wait_for()
            if logged:
                page.locator('#public-only').wait_for()
                assert page.locator('#benchmark-picker').input_value()=='AA Coding Agent Index'
                assert page.evaluate("() => db.charts[0].points.some(p=>p.effort==='synthetic-private-effort')")
                assert page.evaluate("() => !db.charts.some(c=>c.platforms[0]!=='All'&&c.points.some(p=>p.harness==='Codex'))")
                page.locator('.platform-btn[data-platform=Kiro]').click()
                page.locator('#benchmark-picker').select_option('AA Coding Agent Index')
                assert page.evaluate("""() => {
                  const p=chart().points;
                  return p.filter(x=>x.model==='Synthetic Alpha').length===3 &&
                    p.some(x=>x.model==='Synthetic Alpha'&&x.harness==='Kiro'&&!x.reference) &&
                    p.some(x=>x.model==='Synthetic Alpha'&&x.harness==='Codex'&&x.reference&&x.effort==='high') &&
                    !p.some(x=>x.model==='Not in Kiro') &&
                    frontier(p).every(x=>!x.reference)&&sweetSpot(p).every(x=>!x.reference);
                }""")
                assert page.locator('.reference-point').count()>=1
                assert page.locator('.reference-point').first.get_attribute('fill')=='none'
                assert page.locator('.reference-point.frontier-member,.reference-point.sweet-member').count()==0
                # The individual-agent view averages other-harness results by
                # exact model/effort, retaining all original measurements.
                assert page.evaluate("""() => {
                    const a=viewPoints().find(p=>p.model==='Synthetic Alpha'&&p.effort==='high');
                    return a.members.length===2 && Math.abs(a.score-41.3)<1e-8 &&
                        Math.abs(a.cost-0.325)<1e-8 && rawPoints([a]).length===2;
                }""")
                avg=page.locator('.reference-average').first
                assert avg.count()==1
                assert page.locator('.reference-member').count()==0
                avg.hover()
                assert page.locator('.reference-member').count()==2
                assert 'Mean score' in page.locator('#tooltip').inner_text()
                avg.click()
                page.locator('.reference-member-hit').first.hover()
                assert 'Codex' in page.locator('#tooltip').inner_text()
                assert page.locator('.reference-member').count()==2
                page.keyboard.press('Escape')
                assert page.locator('.reference-member').count()==0
                assert page.evaluate("""() => {
                  rangeMode='all';rangeReset();
                  const ok=rawPoints(scored()).every(p=>p.cost>=bounds.xmin&&p.cost<=bounds.xmax&&p.score>=bounds.ymin&&p.score<=bounds.ymax);
                  rangeMode='pareto';rangeReset();renderContent();return ok;
                }""")
                if width>780:
                    page.locator('#fullscreen-toggle').click()
                    page.wait_for_timeout(300)
                    geom=page.evaluate("""() => {
                      const top=e=>e.getBoundingClientRect().top;
                      const mid=e=>{const r=e.getBoundingClientRect();return r.top+r.height/2};
                      return {
                        captions:[top(document.querySelector('.benchmark-field')),top(document.querySelector('.snapshot-field')),top(document.querySelector('.compact-choice legend')),top(document.querySelector('.pareto-choice legend'))],
                        controls:[mid(document.querySelector('#benchmark-picker')),mid(document.querySelector('input[name=cost-scale]')),mid(document.querySelector('#label-mode')),mid(document.querySelector('#range-mode'))],
                        axis:[mid(document.querySelector('#cost-axis-label')),mid(document.querySelector('#x-max-value'))],
                        reset:mid(document.querySelector('#reset-range')),
                        zero:mid([...document.querySelectorAll('.svg-tick')].find(e=>e.textContent==='$0'))
                      };
                    }""")
                    assert max(geom['captions'])-min(geom['captions'])<4,geom
                    assert max(geom['controls'])-min(geom['controls'])<4,geom
                    assert abs(geom['axis'][0]-geom['axis'][1])<4,geom
                    assert abs(geom['reset']-geom['zero'])<35,geom
                    page.locator('#fullscreen-toggle').click()
                    page.wait_for_timeout(200)
                else:
                    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')

                assert 'Reference' in page.locator('#rows').inner_text()
                assert page.evaluate('() => bounds.xmax < 1 && bounds.ymax < 60')
                assert page.locator('.legend-section').filter(has_text='Agents').count()==0
                assert not any('Codex' in x or '○' in x for x in page.locator('.svg-label').all_text_contents())
                original_bounds=page.evaluate('() => JSON.stringify(bounds)')
                if width<=780 and page.locator('#mobile-legend').get_attribute('aria-expanded')=='false':
                    page.locator('#mobile-legend').click()
                page.locator('#reference-toggle').click()
                assert page.locator('#reference-toggle').get_attribute('aria-pressed')=='false'
                assert page.locator('.reference-point').count()==0
                assert page.evaluate('() => JSON.stringify(bounds)')==original_bounds
                page.locator('#reference-toggle').click()
                assert page.locator('.reference-point').count()>=1
                assert page.evaluate('() => JSON.stringify(bounds)')==original_bounds
                page.locator('#version-picker').select_option('agent_index_kiro_2_0')
                assert page.evaluate('() => chart().points.every(p=>p.reference) && frontier(chart().points).length===0')
                reference_bounds=page.evaluate('() => JSON.stringify(bounds)')
                page.locator('#reference-toggle').click()
                assert page.locator('#chart-area svg').count()==1 and page.locator('.reference-point').count()==0
                assert page.evaluate('() => JSON.stringify(bounds)')==reference_bounds
                page.locator('#reference-toggle').click()
                assert page.locator('.reference-point').count()>0
                page.locator('#benchmark-picker').select_option('AA Intelligence Index')
                page.locator('#benchmark-picker').select_option('AA Coding Agent Index')
                assert page.locator('#version-picker').input_value()=='agent_index_kiro_2_0'
                page.locator('.platform-btn[data-platform=Codex]').click()
                assert page.locator('#benchmark-picker').input_value()=='AA Coding Agent Index'
                assert page.locator('#version-picker').input_value()=='agent_index_codex_2_0'
                page.locator('.platform-btn[data-platform=Kiro]').click()
                assert page.locator('#version-picker').input_value()=='agent_index_kiro_2_0'
                page.locator('#version-picker').select_option('agent_index_kiro_2_1')
                assert 'agent=Kiro' in page.url
                page.reload()
                page.locator('#public-only').wait_for()
                assert page.locator('#platform-heading').inner_text()=='Kiro'
                assert page.locator('#benchmark-picker').input_value()=='AA Coding Agent Index'
                assert page.locator('.reference-point').count()>=1
                page.locator('.platform-btn[data-platform=Copilot]').click()
                page.locator('#benchmark-picker').select_option('AA Intelligence Index')
                page.locator('#version-picker').select_option('synthetic_private_test')
                assert page.locator('#private-badge').is_visible()
                assert page.locator('#rows tr').count()>0
                if width>780:
                    page.evaluate("() => {rangeMode='all';rangeReset();renderContent()}")
                    a=page.get_by_role('button',name='Highlight Synthetic Alpha',exact=True)
                    b=page.get_by_role('button',name='Highlight Synthetic Beta',exact=True)
                    coords="() => [...document.querySelectorAll('.svg-label')].map(e=>[e.textContent,e.getAttribute('x'),e.getAttribute('y'),e.getAttribute('visibility')])"
                    before=page.evaluate(coords)
                    a.hover()
                    assert page.evaluate(coords)==before
                    a.click()
                    a.dispatch_event('mouseleave')
                    selected=page.evaluate(coords)
                    assert sum(x[3] is None for x in selected)==5,selected
                    assert all(x[0].startswith('Synthetic Alpha') for x in selected if x[3] is None)
                    b.hover()
                    assert page.evaluate(coords)==selected
                    b.click()
                    b.dispatch_event('mouseleave')
                    both=page.evaluate(coords)
                    assert sum(x[3] is None for x in both)==10,both
                    assert all(x[0].startswith(('Synthetic Alpha','Synthetic Beta')) for x in both if x[3] is None)
                    assert page.evaluate("""() => {
                        const boxes=[...document.querySelectorAll('.svg-label:not([visibility])')].map(e=>e.getBBox());
                        return boxes.every((a,i)=>boxes.slice(i+1).every(b=>a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y))
                    }""")
                    a.click();b.click();b.dispatch_event('mouseleave')
                    assert page.evaluate(coords)==before
                page.locator('#public-only').click()
            else:
                assert not page.locator('#public-only').is_visible()
                page.locator('.platform-btn[data-platform=Copilot]').click()
                assert page.locator('#benchmark-picker option[value="AA Coding Agent Index"]').count()==1
                page.locator('#benchmark-picker').select_option('AA Intelligence Index')
                page.locator('#version-picker').select_option('synthetic_private_test')
            assert '🔒' in page.locator('#version-picker option:checked').inner_text()
            assert '🔒' in page.locator('#benchmark-picker option:checked').inner_text()
            assert page.locator('#locked-message').is_visible()
            assert page.locator('#chart-area svg').count()==0
            assert page.locator('#chart-legend').is_visible()
            assert 'Synthetic Model' in page.locator('#chart-legend').inner_text()
            assert page.locator('#rows tr').count()==0
            for id in ('reset-range','range-mode','point-mode','label-mode','x-min-value','y-max-grip','export-action','select-all'):
                assert page.locator('#'+id).is_disabled(),id
            assert page.locator('#benchmark-picker').is_enabled()
            assert page.locator('#version-picker').is_enabled()
            if logged:
                page.locator('#unlock-chart').click()
                assert page.locator('#chart-area svg').is_visible()
                assert page.locator('#version-picker').input_value()=='synthetic_private_test'
                assert page.locator('#export-action').is_enabled()
                assert page.locator('#rows tr').count()>0
                page.locator('#public-only').click()
            page.locator('.platform-btn[data-platform=All]').click()
            page.locator('#benchmark-picker').select_option(data['charts'][0]['benchmark'])
            assert page.locator('#chart-area svg').is_visible()
            assert page.locator('#reset-range').is_enabled()
            assert page.locator('.axis-y #reset-range').count()==1
            assert page.locator('#export-action').is_enabled()
            if page.locator('#price-view').count():
                assert page.locator('#axis-summary ~ #price-control #price-view').count()==1
                assert page.locator('#chart-legend #price-view').count()==0
            if width>780:
                models=page.locator('.legend-section').last.locator('.legend-item[role=button]')
                if models.count()>=2:
                    models.nth(0).click()
                    models.nth(1).click()
                    models.nth(1).dispatch_event('mouseleave')
                    assert models.nth(0).get_attribute('aria-pressed')=='true'
                    assert models.nth(1).get_attribute('aria-pressed')=='true'
                    assert page.locator('.model-series.emphasis-series').count()==2
                    models.nth(0).click()
                    models.nth(1).click()
                    assert page.locator('svg.series-active').count()==0
                assert page.evaluate("() => [{provider:'OpenAI',model:'GPT-6 Sol'},{provider:'OpenAI',model:'GPT-6.2 Astra'},{provider:'OpenAI',model:'GPT-6.3 Astra'}].sort(modelCompare).map(m=>m.model).join(',')==='GPT-6.3 Astra,GPT-6.2 Astra,GPT-6 Sol'")
            assert page.evaluate("() => latestChart([{id:'partial',snapshot:'2026-12-14',version:'5.0.2'},{id:'api',snapshot:'2026-12-14',version:'5.0',coverage_default:true}]).id==='api'")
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
            # Both public and locked versions follow descending update date; one entry per version.
            for benchmark in page.locator('#benchmark-picker option').evaluate_all('es=>es.map(e=>e.value)'):
                page.locator('#benchmark-picker').select_option(benchmark)
                dates=page.locator('#version-picker option').evaluate_all(r"es=>es.map(e=>e.textContent.match(/[0-9]{4}-[0-9]{2}-[0-9]{2}/)?.[0])")
                assert dates==sorted(dates,reverse=True),dates
                versions=page.locator('#version-picker option').evaluate_all(r"es=>es.map(e=>e.textContent.match(/v([^ ]+)/)?.[1])")
                assert len(set(versions))==len(versions),versions
            page.locator('.brand').hover()
            assert page.locator('.brand').evaluate("e=>getComputedStyle(e).textDecorationLine")=='none'
            assert page.locator('.brand .mark').get_attribute('src')==page.locator('link[rel=icon]').get_attribute('href')
            assert page.locator('.brand .mark').evaluate("e=>e.complete&&e.naturalWidth>0")
            icon=(root/'pareto-sweet-spot-v4.svg').read_text()
            assert '#20b2a4' in icon and '#ffce65' in icon and 'stroke-dasharray' in icon
            assert page.locator('link[rel=icon]').get_attribute('href')=='./pareto-sweet-spot-v4.svg'
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
            # Current platform price-only models remain cataloged on both desktop and mobile,
            # and can expose precise source-backed rate tiers without becoming plotted points.
            page.locator('.platform-btn[data-platform=Kiro]').click()
            row=page.locator('#catalog-rows tr').filter(has_text='Claude Sonnet 5.6')
            assert row.count()==1 and '×1.3 credits' in row.inner_text()
            row.locator('summary').click()
            assert 'Default: ×1.3 Kiro credits' in row.inner_text()
            page.locator('.platform-btn[data-platform=Copilot]').click()
            row=page.locator('#catalog-rows tr').filter(has_text='Claude Sonnet 5.6')
            assert row.count()==1 and '$2 / $10' in row.inner_text()
            row.locator('summary').click()
            assert 'Cache read $0.1' in row.inner_text() and 'Cache write' in row.inner_text()
            page.locator('.platform-btn[data-platform=Codex]').click()
            row=page.locator('#catalog-rows tr').filter(has_text='GPT-5.6 Luna')
            assert row.count()==1 and '5 / 0.5 / 30 credits / 1M tokens' in row.inner_text()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
            assert not errors,errors
            page.close()
    browser.close()
print('Anonymous and synthetic authenticated browser checks passed')

