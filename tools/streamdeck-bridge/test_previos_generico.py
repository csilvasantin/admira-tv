import json, os, tempfile, unittest
from unittest import mock
import previos

class Generico(unittest.TestCase):
    def test_ultima_pagina_deja_hueco(self):
        self.assertEqual([len(p) for p in previos.paginas(list(range(34)))], [22, 12])
        self.assertEqual([len(p) for p in previos.paginas(list(range(23)))], [22, 1])
        self.assertEqual([len(p) for p in previos.paginas(list(range(22)))], [22])

    def test_vivas_acaba_en_generico(self):
        d = tempfile.mkdtemp()
        with mock.patch.object(previos, 'VIVAS', os.path.join(d, 'v.json')), mock.patch.object(previos, 'VIVAS_IMG', os.path.join(d, 'vivas')), \
             mock.patch.object(previos, 'tecla', lambda p, o: previos.Image.new('RGB', (144, 144))):
            previos.escribir_vivas([{'id': str(i), 'num': i, 'titulo': 't', 'poster': '', 'html': ''} for i in range(1, 25)])
            v = json.load(open(os.path.join(d, 'v.json')))
        self.assertEqual([len(p) for p in v['paginas']], [22, 3])
        self.assertTrue(v['paginas'][-1][-1]['generico'])
        self.assertTrue(os.path.exists(os.path.join(d, 'vivas', 'generico.png')))

    def test_manda_generico_a_los_marcados(self):
        a = {'destinos': [['01', 'admiranext01-a'], ['02', 'admiranext02-a'], ['05', 'admiranext05-a']]}
        enviados = []
        with mock.patch.object(previos, 'seleccion', lambda a: {'01': False, '02': True, '05': True}), \
             mock.patch.object(previos, 'orden', lambda p, c: enviados.append((p, c)) or {'ok': True}):
            r = previos.generico(a)
        self.assertEqual(sorted(enviados), [('admiranext02-a', 'generico'), ('admiranext05-a', 'generico')])
        self.assertEqual(len(r), 2)

if __name__ == '__main__': unittest.main()
