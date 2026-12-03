#!/usr/bin/env python3
"""Fetch a complete review snapshot from the official Artificial Analysis Data API."""

import argparse
from datetime import datetime, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import tempfile
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


BASE = 'https://artificialanalysis.ai'
ENDPOINTS = {
    'coding': ('/api/v2/language/agents/coding', 'coding_agent_index_version'),
    'intelligence': ('/api/v2/language/models/free', 'intelligence_index_version'),
}


def fetch_page(url, key, page):
    request = Request(f'{url}?page={page}', headers={'x-api-key': key, 'Accept': 'application/json'})
    with urlopen(request, timeout=30) as response:
        return json.load(response)


def collect(kind, key):
    endpoint, version_field = ENDPOINTS[kind]
    url = BASE + endpoint
    first = fetch_page(url, key, 1)
    tier, version = first['tier'], first[version_field]
    total_pages = first['pagination']['total_pages']
    if not version or total_pages < 1:
        raise ValueError('API returned an invalid benchmark version or page count')

    rows = {}
    for page in range(1, total_pages + 1):
        result = first if page == 1 else fetch_page(url, key, page)
        pagination = result['pagination']
        if (result['tier'] != tier or result[version_field] != version
                or pagination['page'] != page or pagination['total_pages'] != total_pages
                or pagination['has_more'] != (page < total_pages)):
            raise ValueError(f'API version, tier, or pagination changed at page {page}; rerun the export')
        for row in result['data']:
            row_id = row['id']
            if not row_id or row_id in rows:
                raise ValueError(f'Missing or repeated row ID on page {page}; rerun the export')
            rows[row_id] = row
    if not rows:
        raise ValueError('API returned no rows')

    ordered_rows = [rows[row_id] for row_id in sorted(rows)]
    data_bytes = json.dumps(ordered_rows, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()
    return {
        'source': 'Artificial Analysis',
        'source_url': url,
        'checked_at': datetime.now(timezone.utc).isoformat(),
        'tier': tier,
        version_field: version,
        'page_count': total_pages,
        'row_count': len(ordered_rows),
        'rows_sha256': sha256(data_bytes).hexdigest(),
        'rows': ordered_rows,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('dataset', choices=ENDPOINTS)
    parser.add_argument('output', type=Path, help='JSON snapshot for licensed review')
    args = parser.parse_args()
    api_key = os.environ.get('AA_API_KEY')
    if not api_key:
        parser.exit(2, 'Set AA_API_KEY to an authorized Artificial Analysis API key.\n')

    try:
        snapshot = collect(args.dataset, api_key)
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', delete=False,
                                         dir=args.output.parent) as stream:
            temporary = Path(stream.name)
            try:
                json.dump(snapshot, stream, ensure_ascii=False, indent=2)
                stream.write('\n')
                stream.close()
                os.replace(temporary, args.output)
            finally:
                temporary.unlink(missing_ok=True)
    except HTTPError as error:
        parser.exit(1, f'Artificial Analysis API returned HTTP {error.code}. No snapshot written.\n')
    except (KeyError, ValueError, TypeError, OSError, URLError) as error:
        parser.exit(1, f'Could not complete the Artificial Analysis export: {error}\n')
    print(f"Artificial Analysis: {snapshot['row_count']} rows from {snapshot['page_count']} pages")


if __name__ == '__main__':
    main()
