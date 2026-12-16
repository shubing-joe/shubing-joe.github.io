"""Recompute results.json using only Python 3's standard library and the public FRESH tables."""

import csv
import hashlib
import io
import json
from collections import Counter
from pathlib import Path
from urllib.request import urlopen

VERSION = '535ef2adf84f0d9a5d8675581f78cd6537ca46d0'
ROOT = f'https://raw.githubusercontent.com/ibs-lab/FRESH/{VERSION}/data/'
DIGESTS = {
    'FreshData.csv': '03ea6d9e289ec211a76add43a5d20411b158821b21ba0339d41b7d54f370a1cd',
    'FresHData_stat_analysis.csv': '60ed2c25a9569484d9dbdda88c59562706b14a9aa45af2f789d1de968e4cf651',
}


def read_table(name, encoding, delimiter):
    with urlopen(ROOT + name, timeout=30) as source:
        raw = source.read()
    if hashlib.sha256(raw).hexdigest() != DIGESTS[name]:
        raise ValueError(f'Unexpected file digest for {name}')
    records = csv.DictReader(io.StringIO(raw.decode(encoding)), delimiter=delimiter)
    teams = {}
    for row in records:
        if row['Study'] != 'Study 2':
            continue
        key = row['ID']
        if not key or key in teams:
            raise ValueError(f'Empty or duplicate team identifier in {name}')
        teams[key] = row
    return teams


def counts(rows, column):
    values = Counter(row[column] for row in rows)
    order = ('Yes', 'No', 'Not investigated')
    if values.keys() - set(order):
        raise ValueError(f'Unmapped response in {column}')
    return [values[label] for label in order]


def calculate():
    responses = read_table('FreshData.csv', 'utf-16', '\t')
    methods = read_table('FresHData_stat_analysis.csv', 'utf-8-sig', ';')
    common = responses.keys() & methods.keys()
    if (len(responses), len(methods), len(common)) != (38, 33, 33):
        raise ValueError('Check the study and join keys')
    cases = []
    for hypothesis in range(1, 5):
        for participant in range(1, 11):
            field = f'Study 2 Hypothesis {hypothesis} Participant {participant}'
            cases.append({
                'h': hypothesis,
                'p': participant,
                'full': counts(responses.values(), field),
                'matched': counts((responses[k] for k in common), field),
            })
    return {'version': VERSION, 'counts': ['Yes', 'No', 'Not investigated'], 'cases': cases}


if __name__ == '__main__':
    data = calculate()
    changed = [c for c in data['cases'] if (c['full'][0]-c['full'][1]) * (c['matched'][0]-c['matched'][1]) < 0]
    print('Strict reversals', len(changed), '/', len(data['cases']), changed)
    Path(__file__).with_name('results.json').write_text(json.dumps(data, indent=2) + '\n', encoding='utf-8')
