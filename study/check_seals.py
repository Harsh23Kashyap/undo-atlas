from pathlib import Path
import json,hashlib
for name in ['FREEZE.json','FIRST_RESULTS.json']:
 d=json.loads(Path(name).read_text());d=d.get('files',d)
 for p,h in d.items():assert hashlib.sha256(Path(p).read_bytes()).hexdigest()==h,p
print('Prospective implementation/cohort and first native result seals match.')
