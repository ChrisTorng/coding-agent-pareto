#!/usr/bin/env python3
"""Record exact metrics from explicit Terminal-Bench 4.1 submissions at a pinned Git revision."""

import argparse
import json
from datetime import date
from pathlib import Path
import subprocess


REPO = 'https://github.com/harbor-framework/terminal-bench'
SUBMISSIONS = 'leaderboard/submissions'
LEADERBOARD = 'https://www.tbench.ai/?efforts=all&version=4.1'


def git(checkout, *command):
    return subprocess.check_output(['git', '-C', str(checkout), *command], encoding='utf-8')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('checkout', type=Path)
    parser.add_argument('revision')
    parser.add_argument('snapshot_date', type=date.fromisoformat)
    args = parser.parse_args()
    revision = git(args.checkout, 'rev-parse', '--verify', args.revision + '^{commit}').strip()
    paths = git(args.checkout, 'ls-tree', '-r', '--name-only', revision, SUBMISSIONS).splitlines()
    rows = []
    for path in paths:
        if not path.endswith('.json'):
            continue
        submission = json.loads(git(args.checkout, 'show', f'{revision}:{path}'))
        if submission.get('leaderboard') != '4-1-0':
            continue
        metrics, metadata = submission['metrics'], submission['metadata']
        provider = metadata['model_org']['label']
        model = metadata['model_display']['label']
        if provider == 'Anthropic' and not model.startswith('Claude '):
            model = 'Claude ' + model
        if provider == 'GitHub' and model == 'Fusion':
            model = 'Copilot Fusion'
        rows.append({
            'model': model,
            'provider': provider,
            'agent': metadata['agent_display']['label'],
            'agent_version': submission['source_filter'].get('agent_version'),
            'effort': metadata.get('reasoning_effort'),
            'resolution_rate_pct': metrics.get('accuracy'),
            'confidence_interval_half_width_pct': metrics.get('accuracy_ci95_half_width'),
            'trial_count': metrics.get('n_trials'),
            'total_cost_usd': metrics.get('total_cost_usd'),
            'source_url': f'{REPO}/blob/{revision}/{path}',
        })
    if not rows:
        parser.error('No explicitly versioned 4.1 submissions at this revision')
    snapshot = {
        'snapshot_date': args.snapshot_date.isoformat(),
        'version': '4.1',
        'source_url': f'{REPO}/tree/{revision}/{SUBMISSIONS}',
        'leaderboard_url': LEADERBOARD,
        'license_url': f'{REPO}/blob/{revision}/LICENSE',
        'records': rows,
    }
    print(json.dumps(snapshot, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
