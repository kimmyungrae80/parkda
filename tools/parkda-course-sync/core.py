"""Pure normalization/matching; no network or database side effects."""
import re, hashlib, json, unicodedata, difflib, math
from datetime import date, datetime, timezone
SOURCES={'C':None,'A':'https://www.kpga7330.com/park-golf/courses','B':'https://www.kpga7330.com/certification/certified-courses'}
ALIASES={'서울특별시':'서울','부산광역시':'부산','대구광역시':'대구','인천광역시':'인천','광주광역시':'광주','대전광역시':'대전','울산광역시':'울산','세종특별자치시':'세종','경기도':'경기','강원특별자치도':'강원','강원도':'강원','충청북도':'충북','충청남도':'충남','전북특별자치도':'전북','전라북도':'전북','전라남도':'전남','경상북도':'경북','경상남도':'경남','제주특별자치도':'제주'}
FIELDS='operating_status opening_date expected_opening_date status_note name region city district address road_address phone operator description website holes course_count course_names size parking amenities accessibility opening_hours closed_days fee reservation_method reservation_url eligible_users resident_restrictions nonresident_access latitude longitude'.split()
def now(): return datetime.now(timezone.utc).isoformat()
def digest(obj): return hashlib.sha256(json.dumps(obj,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
def clean(v):
    if v is None: return None
    s=unicodedata.normalize('NFKC',str(v)).strip()
    return re.sub(r'\s+',' ',s) if s and s not in ('-','미상','정보없음') else None
def key(v): return re.sub(r'[\s()（）·,\-]','',clean(v) or '').lower()
def addr(v):
    v=clean(v) or ''
    for a,b in ALIASES.items(): v=v.replace(a,b)
    return key(v)
def phone(v): return re.sub(r'\D','',v or '')
def normalize(raw,source):
    if source not in SOURCES: raise ValueError('unknown_source')
    c={f:clean(raw.get(f)) for f in FIELDS}
    c['evidence']=raw.get('evidence',[])
    c['source_name']=clean(raw.get('source_name')) or ('대한파크골프협회' if source in ('A','B') else '운영기관·개장 보도 확인')
    c['name_original']=clean(raw.get('name_original') or raw.get('name'))
    c['name']=clean(raw.get('name'))
    for f in ('holes','course_count'):
        v=raw.get(f); c[f]=int(v) if v is not None and str(v).isdigit() else None
    for f in ('latitude','longitude'):
        try: c[f]=float(raw[f]) if raw.get(f) is not None else None
        except (TypeError,ValueError): c[f]=None
    c['coordinate_source']=clean(raw.get('coordinate_source'))
    c['source_certification_label']=bool(raw.get('source_certification_label'))
    # Administrative components only parsed from an address actually supplied by the source.
    parts=(c['address'] or '').split()
    if parts:
        c['region']=ALIASES.get(parts[0],c['region'] or parts[0])
        c['city']=c['city'] or (parts[1] if len(parts)>1 else None)
        c['district']=c['district'] or next((x for x in parts[1:3] if x.endswith('구')),None)
    c.update(source=source,source_url=SOURCES[source] or clean(raw.get('source_url')),detail_url=clean(raw.get('detail_url')),source_id=clean(raw.get('source_id')),collected_at=raw.get('collected_at') or now(),source_modified_at=raw.get('source_modified_at'),verified_at=None)
    # Missing native IDs are explicitly synthetic, never claimed as original IDs.
    c['source_key']=c['source_id'] or 'synthetic:'+digest([source,c['name_original'],c['address'],raw.get('certification_number')])[:24]
    if source=='B' and clean(raw.get('certification_number')):
        c['source_key']='certificate:'+key(raw['certification_number'])
    c['certification']={f:clean(raw.get(f)) for f in ('certification_number','certification_type','certification_authority','certified_at','valid_from','valid_until','certification_status','certification_url')}
    c['certification']['listed']=source=='B'
    c['certification']['current_status']=cert_status(c['certification'])
    c['issues']=validate(c)
    c['quality_score']=max(0,100-20*len(c['issues']))
    c['verification_status']='needs_review'
    return c

def cert_status(c,today=None):
    today=today or date.today()
    if not c.get('listed'): return 'unknown'
    try:
        start=date.fromisoformat(c['valid_from']); end=date.fromisoformat(c['valid_until'])
    except (ValueError,TypeError,KeyError): return 'validity_unknown'
    if end<start: return 'invalid'
    if end<today: return 'expired'
    if start>today: return 'not_yet_valid'
    return 'valid' if c.get('certification_url') and c.get('certification_number') and c.get('certification_status')=='valid' else 'validity_unknown'

def validate(c):
    issues=[]
    if not c.get('name'): issues.append('name_missing')
    if not c.get('address'): issues.append('address_missing')
    if c.get('latitude') is None or c.get('longitude') is None: issues.append('coordinates_unknown')
    elif not (33<=c['latitude']<=39.5 and 124<=c['longitude']<=132): issues.append('coordinates_outside_korea')
    elif not c.get('coordinate_source'): issues.append('coordinate_source_missing')
    if c.get('holes') is not None and not 1<=c['holes']<=180: issues.append('holes_invalid')
    if c.get('source')=='B' and c['certification']['current_status']!='valid': issues.append('certification_validity_unknown')
    if c.get('region') not in set(ALIASES.values()): issues.append('region_needs_review')
    return issues

def distance(c,e):
    try:
        lat1,lon1,lat2,lon2=[float(v) for v in (c['latitude'],c['longitude'],e['latitude'],e['longitude'])]
        a=math.sin(math.radians(lat2-lat1)/2)**2+math.cos(math.radians(lat1))*math.cos(math.radians(lat2))*math.sin(math.radians(lon2-lon1)/2)**2
        return 6371000*2*math.asin(min(1,math.sqrt(a)))
    except (KeyError,ValueError,TypeError): return None

def match(c,existing):
    scored=[]
    for e in existing:
        n=key(c.get('name')); en=key(e.get('name'))
        same_name=bool(n and n==en)
        same_addr=bool(addr(c.get('address')) and addr(c.get('address'))==addr(e.get('address')))
        same_phone=bool(phone(c.get('phone')) and phone(c.get('phone'))==phone(e.get('phone')))
        same_source=any(s.get('source')==c['source'] and s.get('source_key')==c['source_key'] for s in e.get('sources',[]))
        region=bool(c.get('region') and c.get('region')==e.get('region'))
        similarity=difflib.SequenceMatcher(None,n,en).ratio() if n and en else 0
        meters=distance(c,e)
        score=1.0 if same_source else .99 if same_name and same_addr else .95 if same_phone and same_name and region else .9 if meters is not None and meters<50 and similarity>.8 and region else .8 if same_addr and similarity>.7 else .65 if same_name and region else .55 if region and similarity>.8 else 0
        if score: scored.append((score,e))
    scored.sort(key=lambda x:(-x[0],x[1]['id']))
    if not scored: return {'kind':'new','confidence':0,'target_id':None,'candidates':[],'changes':{f:{'before':None,'after':c[f]} for f in FIELDS if c.get(f) is not None},'before':None}
    score,e=scored[0]
    tied=len(scored)>1 and score-scored[1][0]<.05
    kind='duplicate' if tied else 'matched' if score>=.95 else 'review'
    changes={f:{'before':e.get(f),'after':c[f]} for f in FIELDS if c.get(f) is not None and c[f]!=e.get(f)}
    if kind=='matched' and (any(f in changes and e.get(f) is not None for f in ('address','phone','holes')) or (distance(c,e) is not None and distance(c,e)>500)): kind='conflict'
    if c['source']=='B': changes['certification']={'before':None,'after':c['certification']}
    return {'kind':kind,'confidence':score,'target_id':e['id'] if not tied else None,'candidates':[{'id':x['id'],'name':x['name'],'address':x.get('address'),'confidence':s} for s,x in scored[:5]],'changes':changes,'before':e if not tied else None}

def compare(rows,existing):
    seen={}; result=[]
    for c in rows:
        m=match(c,existing); group=(key(c['name']),addr(c['address']))
        if group in seen or (c['source'],c['source_key']) in seen:
            m.update(kind='duplicate',duplicate_of=seen.get(group) or seen[(c['source'],c['source_key'])])
        for previous in result:
            if (key(previous['course']['name']),addr(previous['course']['address']))==group:
                previous['kind']='duplicate'
        seen[group]=c['source_key']; seen[(c['source'],c['source_key'])]=c['source_key']
        result.append({'id':digest([c['source'],c['source_key']])[:32],'course':c,**m,'review_status':'pending'})
    return result
