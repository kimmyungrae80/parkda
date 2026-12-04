#!/usr/bin/env python3
"""Apply explicitly approved public facts to PARKDA's existing static catalogue.

Ambiguous matches are held. Existing IDs and populated fields are preserved,
except the separately evidenced status/operation corrections in source C.
"""
import argparse, copy, json, pathlib, sys, re, difflib
from core import FIELDS, ALIASES, key, addr, digest, now, match
ROOT=pathlib.Path(__file__).resolve().parents[2]
CATALOGUE=ROOT/'data/verified/courses.json'
BATCH=ROOT/'data/imports/kpga7330/approved-static-20261205'

def stem(name):
    s=re.sub(r'\([^)]*\)|\[[^]]*\]','',name or '')
    for t in ('파크골프장','파크골프','생태공원','연습장'):s=s.replace(t,'')
    return key(s)

def ambiguous(c, catalogue):
    n=stem(c['name'])
    for e in catalogue:
        en=stem(e['name'])
        if key(c['name'])==key(e['name']) or (n and n==en):return True
        if addr(c.get('address')) and addr(c.get('address'))==addr(e.get('address')):return True
        if c.get('region')==e.get('region') and n and en and difflib.SequenceMatcher(None,n,en).ratio()>=.78:return True
    return not n

def source_record(c):
    return {k:v for k,v in dict(source=c['source'],source_key=c['source_key'],source_type='official_page' if c['source'] in ('A','B') else 'public_evidence',source_name=c.get('source_name') or '대한파크골프협회',source_url=c['source_url'],collected_at=c['collected_at'],source_license='공개 사실정보; 출처 문장·사진·로고 미복제',evidence=c.get('evidence',[])).items() if v is not None}

def merge(e,c,override=False):
    e=copy.deepcopy(e)
    for f in FIELDS:
        if f in ('latitude','longitude') or c.get(f) is None:continue
        if override or e.get(f) is None:e[f]=c[f]
    e.setdefault('sources',[])
    if not any(s.get('source')==c['source'] and s.get('source_key')==c['source_key'] for s in e['sources']):e['sources'].append(source_record(c))
    if c['source']=='B':
        e.setdefault('certifications',[])
        cert=copy.deepcopy(c['certification'])
        if cert not in e['certifications']:e['certifications'].append(cert)
        e['certification_status']='unknown'
    e['verified_at']='2026-12-05'
    e['review_status']='approved'
    e.setdefault('field_verification',{}).update({f:{'source_url':c['source_url'],'checked_at':'2026-12-05'} for f in FIELDS if c.get(f) is not None and f not in ('latitude','longitude') and (override or e.get(f)==c[f])})
    # Clear only flags whose corresponding fact now exists. Never invent coordinates.
    e['flags']=[f for f in e.get('flags',[]) if not (f=='address_missing' and e.get('address') or f=='holes_missing' and e.get('holes'))]
    return e

def fresh(c):
    e={f:None for f in FIELDS};e.update(id='kpga-'+digest([c['source'],c['source_key']])[:16],name=c['name'],source_name=c.get('source_name') or '대한파크골프협회',source_url=c['source_url'],source_license='공개 사실정보; 출처 표기',verification_status='official_page_checked',map_visible=False,coordinate_match='none',coordinate_source=None,flags=['coords_missing'],sources=[])
    return merge(e,c)

def build(base, imports):
    catalogue=copy.deepcopy(base); events=[]; held=[]
    for source in ['A','B']:
        envelope=imports[source]
        for item in envelope['items']:
            c=item['course']
            prior=next((e for e in catalogue if any(s.get('source')==source and s.get('source_key')==c['source_key'] for s in e.get('sources',[]))),None)
            if prior is not None:continue  # Re-running the same approved batch is a no-op.
            m=match(c,catalogue)
            target=next((e for e in catalogue if e['id']==m['target_id']),None)
            if item['kind']=='duplicate' or any(x in c.get('issues',[]) for x in ['name_missing','address_missing','region_needs_review','holes_invalid','synthetic_key_collision']):
                held.append({'source':source,'source_key':c['source_key'],'name':c['name'],'reason':'ambiguous_or_invalid_source'});continue
            if m['kind']=='matched' and target:
                idx=catalogue.index(target);catalogue[idx]=merge(target,c);events.append({'source':source,'source_key':c['source_key'],'id':target['id'],'action':'update'});continue
            if m['kind']=='new' and not ambiguous(c,catalogue):
                e=fresh(c);catalogue.append(e);events.append({'source':source,'source_key':c['source_key'],'id':e['id'],'action':'new'});continue
            held.append({'source':source,'source_key':c['source_key'],'name':c['name'],'reason':m['kind'] if m['kind']!='new' else 'possible_existing_alias'})
    # Manual evidence resolution: Jamsil sports complex, never Jamsil retention pond.
    for c in imports['C']['rows']:
        if any(any(s.get('source')=='C' and s.get('source_key')==c['source_key'] for s in e.get('sources',[])) for e in catalogue):continue
        if c['name']=='잠실운동장 파크골프장':
            targets=[e for e in catalogue if e['id']=='pg-787f2cad6ae8']
        elif c['name']=='남원파크골프장':
            targets=[e for e in catalogue if e.get('region')=='제주' and key(e['name'])==key(c['name'])]
        else:
            targets=[e for e in catalogue if key(e['name'])==key(c['name']) and e.get('region')==c['region']]
        if len(targets)==1:
            e=targets[0];idx=catalogue.index(e);catalogue[idx]=merge(e,c,override=True);events.append({'source':'C','source_key':c['source_key'],'id':e['id'],'action':'verified_correction'});continue
        if targets:
            held.append({'source':'C','source_key':c['source_key'],'name':c['name'],'reason':'multiple_targets'});continue
        # Distinct locations verified in the recent-source audit, not name-only merges.
        if c['name'] in ('월드컵공원 제2파크골프장','군위 삼국유사 파크골프장 (의흥면 이지리)') or not any(addr(e.get('address'))==addr(c['address']) and key(e['name'])==key(c['name']) for e in catalogue):
            e=fresh(c);e['verification_status']='official_page_checked' if any(x in c['source_url'] for x in ['gongdan.go.kr','ui4u.go.kr','huic.co.kr','ujcmc.or.kr','seoul.go.kr']) else 'public_report_checked';catalogue.append(e);events.append({'source':'C','source_key':c['source_key'],'id':e['id'],'action':'new_evidence_checked'})
    ids=[e['id'] for e in catalogue]
    if len(ids)!=len(set(ids)):raise ValueError('duplicate_ids')
    if not {e['id'] for e in base}<=set(ids):raise ValueError('legacy_id_loss')
    return catalogue,events,held

def main():
    p=argparse.ArgumentParser();p.add_argument('--execute',action='store_true');p.add_argument('--approval-note');a=p.parse_args()
    base=json.loads(CATALOGUE.read_text());imports={}
    for s in ['A','B','C']:
        imports[s]=json.loads((ROOT/f'data/imports/kpga7330/{s.lower()}-20261205'/('compare.json' if s in ['A','B'] else 'normalize.json')).read_text())
    result,events,held=build(base,imports)
    report={'created_at':now(),'before_count':len(base),'after_count':len(result),'added':len(result)-len(base),'updated_existing':len({e['id'] for e in events if e['id'] in {x['id'] for x in base}}),'certifications_linked':sum(len(e.get('certifications',[])) for e in result),'held':len(held),'before_sha256':digest(base),'after_sha256':digest(result),'events':events,'held_items':held,'approval_note':a.approval_note,'association_permission':'not_asserted','executed':a.execute}
    BATCH.mkdir(parents=True,exist_ok=True);(BATCH/'plan.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
    if a.execute and not events:
        print(json.dumps({'status':'already_applied','changes':0}));return
    if a.execute:
        if not a.approval_note:raise ValueError('explicit_approval_note_required')
        if not (BATCH/'before.json').exists():(BATCH/'before.json').write_text(json.dumps(base,ensure_ascii=False,indent=2))
        tmp=CATALOGUE.with_suffix('.tmp');tmp.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');tmp.replace(CATALOGUE)
        (ROOT/'data/verified/kpga-publication.json').write_text(json.dumps({k:v for k,v in report.items() if k not in ('held_items',)},ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({k:v for k,v in report.items() if k not in ('events','held_items')},ensure_ascii=False))
if __name__=='__main__':main()
