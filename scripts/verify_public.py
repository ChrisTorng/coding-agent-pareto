import json,re
from pathlib import Path
d=json.loads(Path('site/data.json').read_text())
assert d['data_update_mode']=='public-allowlist'
assert d['charts'] and not d['static_charts']
assert 'aa_free_coverage' not in d and 'audit' not in d
for c in d['charts']:
    assert c['benchmark']=='Terminal-Bench 4.1 per trial' and c['cost_unit']=='USD/trial'
    assert not c.get('private')
    for p in c['points']:
        assert re.fullmatch(r'https://github.com/harbor-framework/terminal-bench/blob/[a-f0-9]+/leaderboard/submissions/[^/]+\.json',p['source'])
        assert p['trial_count']>0 and abs(p['cost']-p['total_cost_usd']/p['trial_count'])<1e-8
for c in d['charts']:
    assert c['platforms']==['All'] and c['separate_agents'],c['id']
    assert len({p['harness'] for p in c['points']})>=3
    assert all(p['harness'] for p in c['points'])
for a in ('All','Copilot','Kiro','Claude Code','Codex'):
    assert any(a in c['platforms'] for c in d['charts']+d['locked_charts'])
for m in d['catalog']:
    if not (codex:=m['platforms'].get('Codex')):continue
    assert codex['source'] in {'https://learn.chatgpt.com/docs/models','https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan'}
    rate=codex.get('rate')
    if rate:
        assert rate['source']=='https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business'
        assert all(k not in rate for k in ('input','output','cost','score'))
        assert all(isinstance(rate[k],(int,float)) and rate[k]>=0 for k in ('credit_input','credit_cached_input','credit_output'))
print('Public allowlist verified')

# Source revision and capture date are not new measurements.
seen=set()
for c in d['charts']:
    rows=sorted(json.dumps({k:v for k,v in p.items() if k!='source'},sort_keys=True) for p in c['points'])
    signature=json.dumps([c['benchmark'],str(c['version']),sorted(c['platforms']),c.get('cost_unit'),c.get('cost_basis'),rows])
    assert signature not in seen, 'Duplicate benchmark snapshot: '+c['id']
    seen.add(signature)

# The teaser manifest may contain identities and availability only, no private values.
assert isinstance(d.get('locked_charts'),list)
ids={c['id'] for c in d['charts']}
for c in d['locked_charts']:
    assert {'id','benchmark','version','snapshot','platforms','models'} <= set(c) <= {'id','benchmark','version','snapshot','platforms','models','coverage_default','cumulative'}
    assert all(isinstance(c[k],bool) for k in ('coverage_default','cumulative') if k in c)
    assert c['id'] not in ids
    ids.add(c['id'])
    assert all(isinstance(c[k],str) for k in ('id','benchmark','version','snapshot'))
    assert re.fullmatch(r'\d{4}-\d{2}-\d{2}',c['snapshot'])
    assert c['platforms'] and set(c['platforms'])<={'All','Copilot','Kiro','Claude Code','Codex'}
    assert c['models']
    assert all(set(m)=={'provider','model'} and all(isinstance(v,str) and v for v in m.values()) for m in c['models'])
    names=[(m['provider'],m['model']) for m in c['models']]
    assert names==sorted(set(names))
    cross=c['benchmark']=='AA Coding Agent Index' or c['benchmark']=='Terminal-Bench 4.1 per trial' or (c['benchmark']=='Terminal-Bench' and c['version']=='4.1')
    assert cross==(c['platforms']==['All'])
print('Locked chart manifest has identities only')

assert d['dataset_mode']=='cumulative-version'
versions=[(p,c['benchmark'],c['version']) for c in d['charts']+d['locked_charts'] for p in c['platforms']]
assert len(versions)==len(set(versions)), 'Duplicate version dataset'
assert all(isinstance(k,str) and isinstance(v,str) and v in ids for k,v in d['chart_aliases'].items())

