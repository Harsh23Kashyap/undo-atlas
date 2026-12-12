from pathlib import Path
import sys,tempfile,json,platform,subprocess,hashlib
sys.path.insert(0,str(Path('native').resolve()))
from journal import Journal
POLICIES=['blind','content','version','dependency']
def execute(case,policy):
 with tempfile.TemporaryDirectory(prefix='undo-fixture-') as root:
  j=Journal(root);j.path('x.txt').write_text(case['before']);j.path('y.txt').write_text('initial-y');initial=j.tree()
  with j.operation('target edit'):j.write('x.txt',case['target'])
  after_target=j.tree()
  with j.operation('later operation'):
   family=case['family']
   if family=='independent':j.write('y.txt',case['independent'])
   elif family=='overlap':j.write('x.txt',case['later'])
   elif family=='aba':j.write('x.txt',case['later']);j.write('x.txt',case['target'])
   elif family=='derived':value=j.read('x.txt');j.write('y.txt','derived:'+value)
   elif family=='read-ignore':j.read('x.txt');j.write('y.txt',case['independent'])
   elif family=='rename-replace':j.replace('x.txt',case['target'])
   elif family=='hardlink-write':j.hardlink('x.txt','alias.txt');j.write('alias.txt',case['later'])
   elif family=='untracked-aba':j.path('x.txt').write_text(case['later']);j.path('x.txt').write_text(case['target'])
   else:raise ValueError(family)
  pre=j.tree();verdict=j.undo(0,policy);post=j.tree()
  return {'case_id':case['id'],'family':case['family'],'stratum':case['stratum'],'policy':policy,'oracle_safe':case['safe_to_undo'],'initial':initial,'after_target':after_target,'pre_undo':pre,'post_undo':post,'operations':j.operations,'verdict':verdict}
def main():
 freeze=json.loads(Path('FREEZE.json').read_text())
 for p,h in freeze['files'].items():assert hashlib.sha256(Path(p).read_bytes()).hexdigest()==h,p
 cases=json.loads(Path('study/cohort.json').read_text());records=[execute(c,p) for c in cases for p in POLICIES]
 Path('results/records.json').write_text(json.dumps(records,separators=(',',':'))+'\n')
 Path('results/execution.json').write_text(json.dumps({'commit':subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),'platform':platform.platform(),'python':platform.python_version(),'native_histories':len(records),'fresh_model_calls':0,'filesystem_scope':'TemporaryDirectory regular files, atomic replacement and hard links'},indent=2)+'\n')
 print('Executed',len(records),'native temporary-filesystem histories.')
if __name__=='__main__':main()
