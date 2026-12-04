import unittest
from core import *
class CoreTests(unittest.TestCase):
 def row(self,**kw): return normalize({'name':'테스트 파크골프장','address':'서울특별시 중구 테스트로 10',**kw},'A')
 def test_no_guessed_values(self):
  c=normalize({'name':'테스트'},'B'); self.assertIsNone(c['holes']);self.assertIsNone(c['latitude']);self.assertEqual(c['certification']['current_status'],'validity_unknown')
 def test_address_alias(self): self.assertEqual(addr('서울특별시 중구 테스트로 10'),addr('서울 중구 테스트로10'))
 def test_name_only_no_automatic_merge(self):
  c=self.row();r=match(c,[{'id':'keep','name':c['name'],'region':'서울','address':'서울 중구 다른로 99'}]);self.assertEqual(r['kind'],'review')
 def test_exact_preserves_id(self):
  c=self.row();r=match(c,[{**c,'id':'legacy'}]);self.assertEqual(r['target_id'],'legacy');self.assertEqual(r['kind'],'matched')
 def test_ambiguous_never_auto_merge(self):
  c=self.row();r=match(c,[{**c,'id':'one'},{**c,'id':'two'}]);self.assertEqual(r['kind'],'duplicate');self.assertIsNone(r['target_id'])
 def test_missing_fields_do_not_erase(self):
  c=self.row();r=match(c,[{**c,'id':'keep','phone':'0212345678'}]);self.assertNotIn('phone',r['changes'])
 def test_duplicate_rows(self):
  c=self.row();self.assertEqual(compare([c,c],[])[1]['kind'],'duplicate')
 def test_invalid_coords(self): self.assertIn('coordinates_outside_korea',self.row(latitude=0,longitude=0)['issues'])
 def test_cert_validity(self):
  self.assertEqual(cert_status({'listed':True,'valid_from':'2020-01-01','valid_until':'2021-01-01'}),'expired')
  self.assertNotEqual(cert_status({'listed':True,'certification_number':'1'}),'valid')
 def test_conflicting_holes(self):
  c=self.row(holes=18);self.assertEqual(match(c,[{**c,'id':'keep','holes':9}])['kind'],'conflict')
if __name__=='__main__': unittest.main()
