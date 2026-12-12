from pathlib import Path
import json
families=['independent','overlap','aba','derived','read-ignore','rename-replace','hardlink-write','untracked-aba']
rows=[]
for family in families:
 for size in [8,64,256,1024]:
  for seed in range(4):
   rows.append({'id':f'{family}-{size}-{seed}','family':family,'size':size,'seed':seed,'stratum':'unsupported_writer_probe' if family=='untracked-aba' else 'primary_tracked','safe_to_undo':family in ['independent','read-ignore'],'before':('B'+str(seed)).ljust(size,'b'),'target':('A'+str(seed)).ljust(size,'a'),'later':('C'+str(seed)).ljust(size,'c'),'independent':('Y'+str(seed)).ljust(size,'y')})
Path('study/cohort.json').write_text(json.dumps(rows,indent=2)+'\n')
