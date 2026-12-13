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
for a in ('Copilot','Kiro','Claude Code'):
    assert any(a in c['platforms'] for c in d['charts'])
print('Public allowlist verified')
