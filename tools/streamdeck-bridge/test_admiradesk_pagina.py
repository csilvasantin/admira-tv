import importlib.util, json, os, tempfile, unittest
spec = importlib.util.spec_from_file_location('pag', os.path.join(os.path.dirname(__file__), 'admiradesk-pagina.py'))
pag = importlib.util.module_from_spec(spec); spec.loader.exec_module(pag)

class Pagina(unittest.TestCase):
    def setUp(self):
        self.t = tempfile.TemporaryDirectory(); raiz = self.t.name
        pag.COPIAS = os.path.join(raiz, 'copias')
        self.perfil = os.path.join(raiz, 'ABC-FF088C93.sdProfile')
        os.makedirs(os.path.join(self.perfil, 'Profiles', 'P1'))
        self.menu = {'Controllers': [{'Actions': {'2,1': {'UUID': 'x'}}, 'Type': 'Keypad'}], 'Name': 'Menú'}
        json.dump(self.menu, open(os.path.join(self.perfil, 'Profiles', 'P1', 'manifest.json'), 'w'))
        json.dump({'Device': {'Model': '20GAT9901'}, 'Pages': {'Current': 'p1', 'Default': 'p1', 'Pages': ['p1']}}, open(os.path.join(self.perfil, 'manifest.json'), 'w'))
        self.raiz = raiz
    def tearDown(self): self.t.cleanup()
    def test_anade_sin_tocar_lo_demas(self):
        r = pag.instalar(self.raiz); self.assertIn('instalada', r)
        man = json.load(open(os.path.join(self.perfil, 'manifest.json')))
        self.assertEqual(man['Pages']['Current'], 'p1'); self.assertEqual(len(man['Pages']['Pages']), 2)
        self.assertEqual(json.load(open(os.path.join(self.perfil, 'Profiles', 'P1', 'manifest.json'))), self.menu)
        nueva = json.load(open(os.path.join(self.perfil, 'Profiles', man['Pages']['Pages'][1].upper(), 'manifest.json')))
        acts = nueva['Controllers'][0]['Actions']
        self.assertEqual(len(acts), 32); self.assertTrue(all(a['UUID'] == pag.ACCION for a in acts.values()))
        self.assertIn('ya estaba', pag.instalar(self.raiz))
        self.assertTrue(os.listdir(pag.COPIAS))
    def test_quitar_deja_el_perfil_como_estaba(self):
        pag.instalar(self.raiz); pag.quitar(self.raiz)
        man = json.load(open(os.path.join(self.perfil, 'manifest.json')))
        self.assertEqual(man['Pages'], {'Current': 'p1', 'Default': 'p1', 'Pages': ['p1']})
        self.assertEqual(sorted(os.listdir(os.path.join(self.perfil, 'Profiles'))), ['P1'])

if __name__ == '__main__': unittest.main()
