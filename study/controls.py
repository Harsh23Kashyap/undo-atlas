from pathlib import Path
import tempfile,sys
sys.path.insert(0,str(Path('native').resolve()))
from journal import Journal
with tempfile.TemporaryDirectory(prefix='undo-control-') as root:
 j=Journal(root);j.path('x').write_text('old')
 with j.operation('write'):j.write('x','new')
 assert j.decide(0,'dependency')[0]
 with j.operation('reader'):value=j.read('x');j.write('out',value+'!')
 assert j.decide(0,'version')[0] and not j.decide(0,'dependency')[0]
 assert j.undo(0,'version')['allowed'];assert j.path('x').read_text()=='old' and j.path('out').read_text()=='new!'
with tempfile.TemporaryDirectory(prefix='undo-control-') as root:
 j=Journal(root);j.path('x').write_text('old')
 with j.operation('write'):j.write('x','new')
 with j.operation('alias'):j.hardlink('x','a');j.write('a','later')
 assert j.state('a')['inode']==j.state('x')['inode']
 assert not j.decide(0,'version')[0]
 for bad in ['../escape','a/b','..','']:
  try:j.path(bad)
  except ValueError:pass
  else:raise AssertionError('Unsafe fixture filename accepted')
print('Native dependency, selective undo, hard-link and path-boundary controls pass.')
