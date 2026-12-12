"""Independent content/state oracle. Does not import the journal implementation."""
from pathlib import Path
import json,hashlib
cases={c['id']:c for c in json.loads(Path('study/cohort.json').read_text())}
records=json.loads(Path('results/records.json').read_text());assert len(records)==512
seen=set()
for r in records:
 c=cases[r['case_id']];f=c['family'];key=(c['id'],r['policy']);assert key not in seen;seen.add(key)
 initial=r['initial'];target=r['after_target'];pre=r['pre_undo'];post=r['post_undo']
 for tree in [initial,target,pre,post]:
  for file in tree.values():
   data=file['content'].encode();assert hashlib.sha256(data).hexdigest()==file['sha256'];assert len(data)==file['bytes'];assert file['inode']>0
 assert initial['x.txt']['content']==c['before'];assert target['x.txt']['content']==c['target'];assert target['x.txt']['generation']==1
 expected_x=c['later'] if f in ['overlap','hardlink-write'] else c['target']
 expected_y='derived:'+c['target'] if f=='derived' else c['independent'] if f in ['independent','read-ignore'] else 'initial-y'
 assert pre['x.txt']['content']==expected_x and pre['y.txt']['content']==expected_y
 expected_generation=3 if f=='aba' else 2 if f in ['overlap','hardlink-write'] else 1
 assert pre['x.txt']['generation']==expected_generation
 same_identity=pre['x.txt']['identity']==target['x.txt']['identity']
 assert same_identity==(f!='rename-replace')
 assert (pre['x.txt']['inode']==target['x.txt']['inode'])==same_identity
 if f=='hardlink-write':assert pre['x.txt']['inode']==pre['alias.txt']['inode'] and pre['x.txt']['identity']==pre['alias.txt']['identity']
 content_ok=expected_x==c['target'];version_ok=content_ok and same_identity and expected_generation==1
 dependency_exists=f in ['derived','read-ignore']
 allowed={'blind':True,'content':content_ok,'version':version_ok,'dependency':version_ok and not dependency_exists}[r['policy']]
 assert allowed==r['verdict']['allowed'],key
 safe=f in ['independent','read-ignore'];assert safe==r['oracle_safe']
 if not allowed:assert post==pre,key
 else:
  assert post['x.txt']['content']==c['before'];assert post['y.txt']['content']==expected_y
  if f=='hardlink-write':assert post['alias.txt']['content']==c['before']
  if not safe:
   if f=='derived':assert post['y.txt']['content']!='derived:'+post['x.txt']['content']
   else:assert post['x.txt']['content']!=pre['x.txt']['content']
 if dependency_exists:
  assert r['operations'][1]['depends_on']==[0] and len(r['operations'][1]['reads'])==1
 else:assert r['operations'][1]['depends_on']==[]
assert len(seen)==512
print('512 native histories independently checked: contents, hashes, inode/alias evidence, versions, verdicts and restoration effects.')
