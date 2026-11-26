import importlib.util, json, os, tempfile, unittest
spec = importlib.util.spec_from_file_location('sala', os.path.join(os.path.dirname(__file__), 'escucha-sala.py'))
sala = importlib.util.module_from_spec(spec); spec.loader.exec_module(sala)

class Sala(unittest.TestCase):
    def setUp(self):
        # Copia mínima con la misma forma que control/admiradesk/lanzadera.json de admira-store (la fuente real).
        self.t = tempfile.NamedTemporaryFile('w', suffix='.json', delete=False)
        json.dump({'carruseles': {'sala': {'destinos': [
            {'e': 'Philips', 'pantalla': 'terminator-philips', 'monitor': 2},
            {'e': 'Pizarra', 'pantalla': 'terminator-pizarra', 'monitor': 3}]}},
            'sala': {'contenidos': {'canal': {'url': 'https://admira.tv/canal.html?screen={pantalla}'}}}}, self.t); self.t.close()
        self.p, self.c = sala.cargar(self.t.name)
    def tearDown(self): os.unlink(self.t.name)
    def test_lista_blanca(self):
        self.assertEqual(sala.resolver('abrir-canal', 'terminator-philips', self.p, self.c),
                         ('abrir', 'https://admira.tv/canal.html?screen=terminator-philips'))
        self.assertEqual(sala.resolver('abrir-https://malo', 'terminator-philips', self.p, self.c)[0], None)
        self.assertEqual(sala.resolver('abrir-canal', 'macstudio', self.p, self.c)[0], None)
        self.assertEqual(sala.resolver('rm -rf', 'terminator-pizarra', self.p, self.c)[0], None)
        self.assertEqual(sala.resolver('cerrar', 'terminator-pizarra', self.p, self.c), ('cerrar', None))
    def test_monitores(self):
        self.assertEqual({d['e']: d['monitor'] for d in self.p.values()}, {'Philips': 2, 'Pizarra': 3})

if __name__ == '__main__': unittest.main()
