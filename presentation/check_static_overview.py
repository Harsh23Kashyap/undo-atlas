from html.parser import HTMLParser
from pathlib import Path
import json
import math
import re


class Overview(HTMLParser):
    def __init__(self):
        super().__init__()
        self.depth = 0
        self.rows = []
        self.current = None
        self.text_span = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'div' and attrs.get('id') == 'overview':
            self.depth = 1
            return
        if not self.depth:
            return
        if tag == 'div':
            self.depth += 1
            if attrs.get('class') == 'overview-row':
                self.current = {'labels': [], 'widths': []}
        if tag == 'span' and self.current is not None:
            style = attrs.get('style', '')
            match = re.fullmatch(r'width:([0-9.]+)%', style)
            self.text_span = not style
            if match:
                self.current['widths'].append(float(match.group(1)))
            elif self.text_span:
                self.current['labels'].append('')

    def handle_endtag(self, tag):
        if tag == 'span':
            self.text_span = False
        if tag == 'div' and self.depth:
            if self.depth == 2 and self.current is not None:
                self.rows.append(self.current)
                self.current = None
            self.depth -= 1

    def handle_data(self, text):
        if self.text_span and self.current is not None:
            self.current['labels'][-1] += text


index = json.loads(Path('website/data/index.json').read_text())
parser = Overview()
parser.feed(Path('website/index.html').read_text())
names = [('blind', 'Blind restore'), ('content', 'Content check'),
         ('version', 'Identity/version'), ('dependency', 'Read dependency')]
assert len(parser.rows) == len(names)
for row, (policy, name) in zip(parser.rows, names):
    counts = index['summary']['primary_tracked'][policy]
    unsafe, refused = counts['unsafe_allowed'], counts['safe_refused']
    assert counts['histories'] == 112
    assert row['labels'] == [name, f'{unsafe} unsafe / {refused} safe refused']
    assert len(row['widths']) == 2
    for actual, expected in zip(row['widths'], [100 * unsafe / 112, 100 * refused / 112]):
        assert math.isclose(actual, expected, abs_tol=1e-9)
print('Four initial summary rows and eight bar widths match the saved index.')
