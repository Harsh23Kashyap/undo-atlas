"""Explicit-operation undo journal for controlled regular-file experiments.

This is not an arbitrary-program sandbox or syscall interposer.
"""
from pathlib import Path
from contextlib import contextmanager
import os,hashlib

class Journal:
    def __init__(self,root):
        self.root=Path(root).resolve();self.versions={};self.ids={};self.producers={};self.operations=[];self.active=None
    def path(self,name):
        if not isinstance(name,str) or '/' in name or name in ['', '.', '..']:raise ValueError('Only single relative fixture filenames are supported')
        return self.root/name
    def identity(self,name):
        stat=self.path(name).stat();key=(stat.st_dev,stat.st_ino)
        if key not in self.ids:self.ids[key]='file-'+str(len(self.ids))
        self.versions.setdefault(key,0)
        return key
    def state(self,name):
        p=self.path(name)
        if not p.exists():return None
        key=self.identity(name);data=p.read_bytes()
        return {'content':data.decode(),'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data),'identity':self.ids[key],'generation':self.versions[key],'device':key[0],'inode':key[1]}
    def tree(self):return {p.name:self.state(p.name) for p in sorted(self.root.iterdir()) if p.is_file()}
    @contextmanager
    def operation(self,label):
        if self.active is not None:raise RuntimeError('Nested operations unsupported')
        record={'id':len(self.operations),'label':label,'reads':[],'writes':[],'depends_on':[],'undone':False}
        self.operations.append(record);self.active=record
        try:yield record
        finally:self.active=None
    def read(self,name):
        if self.active is None:raise RuntimeError('Use an explicit operation')
        key=self.identity(name);producer=self.producers.get(key)
        self.active['reads'].append({'file':name,'identity':self.ids[key],'generation':self.versions[key]})
        if producer is not None and producer!=self.active['id'] and producer not in self.active['depends_on']:self.active['depends_on'].append(producer)
        return self.path(name).read_text()
    def write(self,name,text):
        if self.active is None:raise RuntimeError('Use an explicit operation')
        before=self.state(name)
        self.path(name).write_text(text)
        key=self.identity(name);self.versions[key]+=1;self.producers[key]=self.active['id']
        self.active['writes'].append({'file':name,'before':before,'after':self.state(name)})
    def replace(self,name,text):
        if self.active is None:raise RuntimeError('Use an explicit operation')
        before=self.state(name);temp=self.path('replacement.tmp');temp.write_text(text);os.replace(temp,self.path(name))
        key=self.identity(name);self.versions[key]+=1;self.producers[key]=self.active['id']
        self.active['writes'].append({'file':name,'before':before,'after':self.state(name),'kind':'replacement'})
    def hardlink(self,name,alias):
        if self.active is None:raise RuntimeError('Use an explicit operation')
        os.link(self.path(name),self.path(alias));self.identity(alias)
        self.active['writes'].append({'file':alias,'before':None,'after':self.state(alias),'kind':'hardlink'})
    def decide(self,target,policy):
        record=self.operations[target]
        if record['undone']:return False,'Operation already undone'
        change=record['writes'][0];after=change['after'];now=self.state(change['file'])
        if policy=='blind':return True,'Blind restore'
        if now is None or now['content']!=after['content']:return False,'Current content differs from recorded post-state'
        if policy=='content':return True,'Current content matches'
        if now['identity']!=after['identity'] or now['generation']!=after['generation']:return False,'File identity or tracked generation changed'
        if policy=='version':return True,'Identity and tracked generation match'
        if policy!='dependency':raise ValueError('Unknown policy')
        descendants={target}
        for op in self.operations[target+1:]:
            if descendants.intersection(op['depends_on']):
                descendants.add(op['id'])
                if op['writes'] and not op['undone']:return False,'Later traced reader has surviving writes'
        return True,'No later traced write dependency found'
    def undo(self,target,policy):
        allowed,reason=self.decide(target,policy)
        if allowed:
            change=self.operations[target]['writes'][0]
            if change['before'] is None:raise ValueError('Target must overwrite an existing file')
            self.path(change['file']).write_text(change['before']['content'])
            key=self.identity(change['file']);self.versions[key]+=1
            self.operations[target]['undone']=True
        return {'allowed':allowed,'reason':reason}
