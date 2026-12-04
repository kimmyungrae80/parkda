import unittest,json,pathlib,importlib.util
ROOT=pathlib.Path(__file__).resolve().parents[2]
class PublicationTests(unittest.TestCase):
 def setUp(self):
  self.rows=json.loads((ROOT/'data/verified/courses.json').read_text());self.manifest=json.loads((ROOT/'data/verified/kpga-publication.json').read_text())
 def test_all_original_ids_remain(self):
  before=json.loads((ROOT/'tests/fixtures/course_ids_before_kpga.json').read_text());ids=[r['id'] for r in self.rows]
  self.assertEqual(len(ids),len(set(ids)));self.assertTrue(set(before)<=set(ids));self.assertEqual(len(ids),self.manifest['after_count'])
 def test_namwon_is_36_holes_with_evidence(self):
  rows=[r for r in self.rows if r['region']=='제주' and r['name']=='남원파크골프장'];self.assertEqual(len(rows),1);self.assertEqual(rows[0]['holes'],36);self.assertTrue(any(s.get('source')=='C' for s in rows[0]['sources']))
 def test_jamsil_original_id_retained_and_closed(self):
  r=next(r for r in self.rows if r['id']=='pg-787f2cad6ae8');self.assertEqual(r['operating_status'],'temporarily_closed')
 def test_planned_course_is_not_claimed_open(self):
  r=next(r for r in self.rows if '의흥면 이지리' in r['name']);self.assertEqual(r['holes'],81);self.assertEqual(r['operating_status'],'planned')
 def test_no_invented_coordinates_or_current_certification(self):
  for r in self.rows:
   if r['id'].startswith('kpga-'):
    self.assertFalse(r['map_visible']);self.assertIsNone(r.get('latitude'));self.assertIsNone(r.get('longitude'))
   for c in r.get('certifications',[]):self.assertNotEqual(c['current_status'],'valid')
 def test_same_batch_is_idempotent(self):
  inputs=ROOT/'data/imports/kpga7330'
  if not (inputs/'a-20261205/compare.json').exists():self.skipTest('private import files not present')
  spec=importlib.util.spec_from_file_location('publish_static',ROOT/'tools/parkda-course-sync/publish-static.py');mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
  imports={s:json.loads((inputs/f'{s.lower()}-20261205'/('compare.json' if s in ('A','B') else 'normalize.json')).read_text()) for s in ['A','B','C']}
  result,events,_=mod.build(self.rows,imports);self.assertEqual(result,self.rows);self.assertEqual(events,[])
if __name__=='__main__':unittest.main()
