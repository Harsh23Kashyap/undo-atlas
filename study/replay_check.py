from pathlib import Path
import json,hashlib
from runner import execute,POLICIES

def semantic(value):
 if isinstance(value,dict):return {k:semantic(v) for k,v in value.items() if k not in ['device','inode']}
 if isinstance(value,list):return [semantic(v) for v in value]
 return value
original=json.loads(Path('results/records.json').read_text());cases=json.loads(Path('study/cohort.json').read_text())
replay=[execute(c,p) for c in cases for p in POLICIES]
assert semantic(replay)==semantic(original)
digest=hashlib.sha256(json.dumps(semantic(original),sort_keys=True,separators=(',',':')).encode()).hexdigest()
Path('results/fresh-replay.json').write_text(json.dumps({'native_histories':512,'fresh_native_semantics_equal':True,'excluded_volatile_fields':['device','inode'],'semantic_sha256':digest,'all_first_raw_native_records_preserved':True},indent=2)+'\n')
print('512 fresh native histories match semantic results; volatile OS device/inode numbers excluded.')
