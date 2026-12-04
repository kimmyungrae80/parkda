#!/usr/bin/env python3
"""PARKDA import CLI. All files are private staging; publishing is a separate admin RPC."""
import argparse, json, pathlib, sys, csv, io, urllib.request, urllib.error, time, os, ssl
from core import *
ROOT=pathlib.Path(__file__).resolve().parents[2]
def read(p): return json.loads(pathlib.Path(p).read_text())
def write(p,v):
    p=pathlib.Path(p); p.parent.mkdir(parents=True,exist_ok=True)
    tmp=p.with_suffix(p.suffix+'.tmp'); tmp.write_text(json.dumps(v,ensure_ascii=False,indent=2)); tmp.replace(p)
def http(url,headers=None,body=None):
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url,headers=headers or {},data=body),timeout=25,context=ssl.create_default_context(cafile=os.environ.get('SSL_CERT_FILE') or ('/etc/ssl/cert.pem' if pathlib.Path('/etc/ssl/cert.pem').exists() else None))) as r: return r.read().decode()
        except urllib.error.HTTPError as e:
            if e.code not in (429,500,502,503,504) or attempt==2: raise
            time.sleep(min(30,max(2**attempt,int(e.headers.get('Retry-After','2')))))
        except (TimeoutError,urllib.error.URLError):
            if attempt==2: raise
            time.sleep(2**attempt)
def receipt(p,source,purpose):
    if not p: raise ValueError('permission_receipt_required: 반복 수집·재이용 허락 증빙 JSON을 지정하세요')
    r=read(p)
    if r.get('source')!=source or not r.get(purpose) or not r.get('evidence_url') or not r.get('approved_by'): raise ValueError('permission_receipt_invalid')
    if date.fromisoformat(r['expires_at'])<date.today(): raise ValueError('permission_expired')
    return r

def main():
    p=argparse.ArgumentParser(description=__doc__); p.add_argument('command',choices=['inspect','fetch','normalize','compare','validate','preview','import','report','rollback'])
    p.add_argument('--source',choices=['A','B','C'],default='A'); p.add_argument('--input'); p.add_argument('--output'); p.add_argument('--permission'); p.add_argument('--batch',default='latest'); p.add_argument('--snapshot',default=str(ROOT/'data/verified/courses.json')); p.add_argument('--token-env',default='PARKDA_ADMIN_JWT'); p.add_argument('--api'); p.add_argument('--item'); p.add_argument('--execute',action='store_true')
    a=p.parse_args(); base=ROOT/'data/imports/kpga7330'/a.batch
    if '/' in a.batch or '..' in a.batch: raise ValueError('invalid_batch')
    out=pathlib.Path(a.output) if a.output else base/(a.command+'.json')
    if a.command=='inspect':
        result={'source':a.source,'url':SOURCES[a.source],'inspected_at':now(),'robots_url':'https://www.kpga7330.com/robots.txt','terms_url':'https://www.kpga7330.com/terms','permission':'unconfirmed','automated_collection_enabled':False}
        try: result['robots']=http(result['robots_url'])
        except urllib.error.HTTPError as e: result['robots_http_status']=e.code
        # HTTP response is evidence only, not a substitute for rendered browser inspection.
        result['html_bytes']=len(http(SOURCES[a.source]).encode()); result['browser_audit']='docs/KPGA_SOURCE_AUDIT.md'
    elif a.command=='fetch':
        rights=receipt(a.permission,a.source,'collection_allowed')
        if not a.input: raise ValueError('input_required: 승인된 공개 JSON/CSV 다운로드 URL 또는 브라우저 DOM export JSON')
        if a.input.startswith('https://'):
            if a.input not in rights.get('download_urls',[]): raise ValueError('download_url_not_in_permission')
            content=http(a.input)
        else: content=pathlib.Path(a.input).read_text()
        rows=list(csv.DictReader(io.StringIO(content))) if a.input.endswith('.csv') else json.loads(content)
        envelope=rows if isinstance(rows,dict) else {'rows':rows,'complete':False,'expected_count':None}
        if not isinstance(envelope.get('rows'),list): raise ValueError('rows_required')
        result={**envelope,'source':a.source,'fetched_at':now(),'permission':rights,'sha256':digest(envelope['rows'])}
    elif a.command=='normalize':
        raw=read(a.input or base/'fetch.json'); rows=[normalize(r,raw['source']) for r in raw['rows']]
        seen={}
        for c in rows:
            original=c['source_key']; seen[original]=seen.get(original,0)+1
            if seen[original]>1:
                c['source_key']=original+':occurrence-'+str(seen[original]);c['issues'].append('synthetic_key_collision');c['quality_score']=max(0,c['quality_score']-20)
        result={**raw,'rows':rows,'synthetic_key_collisions':sum(v-1 for v in seen.values())}

    elif a.command=='compare':
        raw=read(a.input or base/'normalize.json'); existing=read(a.snapshot)
        result={**raw,'baseline_sha256':digest(existing),'baseline_count':len(existing),'items':compare(raw['rows'],existing)}
        prior={s.get('source_key') for e in existing for s in e.get('sources',[]) if s.get('source')==raw['source']}
        result['missing_from_source']=sorted(prior-{r['source_key'] for r in raw['rows']}) if raw.get('complete') else []
        result['missing_means_closed']=False
    elif a.command in ('validate','preview','report'):
        raw=read(a.input or base/'compare.json'); rows=raw['rows']; counts={k:sum(i['kind']==k for i in raw.get('items',[])) for k in ['new','matched','duplicate','conflict','review']}
        expected=raw.get('expected_count'); unique=len({r['source_key'] for r in rows})
        result={'source':raw['source'],'expected_count':expected,'actual_count':len(rows),'unique_count':unique,'complete':bool(raw.get('complete') and expected is not None and expected==len(rows)==unique),'success_rate':round(len(rows)/expected,4) if expected else None,'counts':counts,'issues':{r['source_key']:validate(r) for r in rows if validate(r)},'pending':len(raw.get('items',[])),'imported':0,'production_writes':0}
        if a.command=='preview': result['items']=raw.get('items',[])
        if a.command=='report':
            result['republication_permission']=raw.get('permission',{}).get('republication_allowed',False)
            result['staging_uploaded']=False
    elif a.command=='import':
        raw=read(a.input or base/'compare.json'); rights=receipt(a.permission,raw['source'],'collection_allowed')
        if not raw.get('complete') or raw.get('expected_count')!=len(raw['rows']) or len({x['source_key'] for x in raw['rows']})!=len(raw['rows']): raise ValueError('incomplete_or_duplicate_batch')
        # This uploads staging only. No CLI switches bypass individual admin review.
        result={'action':'stage_only','items':len(raw['items']),'production_writes':0,'requires_admin_review':True}
        if a.execute:
            url=os.environ.get('PARKDA_STAGING_SUPABASE_URL',''); token=os.environ.get('PARKDA_STAGING_SERVICE_KEY','')
            if not url.startswith('https://') or not token: raise ValueError('staging_credentials_required')
            if 'szoxnkarkdxirbyxmzgr' in url: raise ValueError('production_database_forbidden')
            payload={'payload':{**raw,'permission':rights,'id':digest([a.batch,raw['source'],raw.get('sha256')])[:32]}}
            result['response']=json.loads(http(url+'/rest/v1/rpc/stage_course_batch',{'apikey':token,'Authorization':'Bearer '+token,'Content-Type':'application/json'},json.dumps(payload).encode()))
    else:
        if not a.api or not a.item: raise ValueError('api_and_item_required')
        result={'action':'rollback','item':a.item,'execute':a.execute}
        if a.execute:
            token=os.environ.get(a.token_env)
            if not token: raise ValueError('admin_jwt_required')
            result['response']=json.loads(http(a.api,{'Authorization':'Bearer '+token,'Content-Type':'application/json'},json.dumps({'action':'rollback','id':a.item}).encode()))
    write(out,result); print(json.dumps({'output':str(out),'summary':{k:v for k,v in result.items() if k not in ('rows','items','permission','issues','html_bytes','robots')}},ensure_ascii=False))
if __name__=='__main__':
    try: main()
    except Exception as e: print(json.dumps({'error':str(e)},ensure_ascii=False),file=sys.stderr); sys.exit(1)
