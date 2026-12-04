"""Cross-source candidates only; never assigns speculative PARKDA IDs."""
from core import *
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
base=ROOT/'data/imports/kpga7330'
a=json.loads((base/'a-20261205/normalize.json').read_text())['rows']
existing=[{**r,'id':'candidate-a-'+digest(r['source_key'])[:16]} for r in a]
out={s:[{'source':s,'source_key':r['source_key'],'name':r['name'],'address':r['address'],'match':match(r,existing)} for r in json.loads((base/f'{s.lower()}-20261205/normalize.json').read_text())['rows']] for s in ['B','C']}
for rows in out.values():
 for r in rows:r['match'].pop('before',None)
(base/'cross-source-candidates.json').write_text(json.dumps(out,ensure_ascii=False,indent=2))
for s,rows in out.items(): print(s,{kind:sum(r['match']['kind']==kind for r in rows) for kind in ['matched','conflict','review','duplicate','new']})
