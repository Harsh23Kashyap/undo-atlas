from pathlib import Path
import json
records=json.loads(Path('results/records.json').read_text());summary={}
for stratum in ['primary_tracked','unsupported_writer_probe']:
 summary[stratum]={}
 for policy in ['blind','content','version','dependency']:
  rows=[r for r in records if r['stratum']==stratum and r['policy']==policy]
  summary[stratum][policy]={'histories':len(rows),'unsafe_allowed':sum(r['verdict']['allowed'] and not r['oracle_safe'] for r in rows),'safe_refused':sum(not r['verdict']['allowed'] and r['oracle_safe'] for r in rows),'safe_restored':sum(r['verdict']['allowed'] and r['oracle_safe'] for r in rows),'unsafe_refused':sum(not r['verdict']['allowed'] and not r['oracle_safe'] for r in rows),'total_refused':sum(not r['verdict']['allowed'] for r in rows)}
Path('results/summary.json').write_text(json.dumps(summary,indent=2)+'\n');print(json.dumps(summary,indent=2))
