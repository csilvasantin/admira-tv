import json, os, tempfile, unittest
from unittest import mock
from PIL import Image
import previo_captura as pc

class Previo(unittest.TestCase):
    def test_equipo_y_pantallas(self):
        self.assertEqual(pc.pc_de_equipo('ADMIRANEXT03'), '03')
        self.assertEqual(pc.pc_de_equipo('MACSTUDIO'), '')
        self.assertEqual(pc.pantallas_de('01'), ['01', '01V'])
        self.assertEqual(pc.pantallas_de('04'), ['04'])

    def test_elige_la_ventana_del_player_sin_tocarla(self):
        v = [{'h': 1, 'proc': 'admira signage.exe', 'titulo': 'Admira.tv · Digital Signage Loop', 'w': 3840, 'hh': 1080, 'min': False},
             {'h': 2, 'proc': 'admira signage.exe', 'titulo': '', 'w': 2880, 'hh': 789, 'min': False},
             {'h': 3, 'proc': 'chrome.exe', 'titulo': 'Admira.tv · Digital Signage Loop - Google Chrome', 'w': 4000, 'hh': 2000, 'min': False}]
        self.assertEqual(pc.elegir(v, 'admira signage.exe', 'digital signage')['h'], 1)
        minim = [{'h': 1, 'proc': 'admira signage.exe', 'titulo': 'Admira.tv · Digital Signage Loop', 'w': 0, 'hh': 0, 'min': True}]
        self.assertEqual(pc.elegir(minim, 'admira signage.exe', 'digital signage'), 'min')
        self.assertIsNone(pc.elegir([], 'admira signage.exe', 'digital signage'))

    def test_previo_pequeno(self):
        self.assertEqual(pc.tam_previo(3840, 1080), (320, 90))
        self.assertEqual(pc.tam_previo(2160, 3840), (180, 320))
        self.assertEqual(pc.tam_previo(100, 50), (100, 50))
        self.assertLess(len(pc.jpeg(Image.new('RGB', (320, 90), (200, 30, 30)))), 20000)

    def test_negra_no_pasa_por_viva(self):
        self.assertTrue(pc.negra(Image.new('RGB', (10, 10))))
        self.assertFalse(pc.negra(Image.new('RGB', (10, 10), (90, 90, 90))))

    def test_tecla_con_semaforo_y_numero(self):
        foto = Image.new('RGB', (320, 90), (0, 0, 255))
        t = pc.tecla_previo('03', {'estado': 'vivo', 'semaforo': 'verde', 'edadImagenMs': 2000}, foto, marcado=True)
        self.assertEqual(t.size, (144, 144))
        self.assertEqual(t.getpixel((2, 72)), (34, 197, 94))             # borde verde
        self.assertEqual(t.getpixel((60, 8))[:2], (255, 196, 40)[:2])  # banda «EMITE»
        self.assertGreater(t.getpixel((72, 74))[2], 200)                 # el previo en el centro
        # Sin imagen viva: amarillo y SIN foto (una imagen congelada nunca pasa por «en vivo»)
        v = pc.tecla_previo('03', {'estado': 'imagen_vieja', 'semaforo': 'amarillo', 'edadImagenMs': 40000}, foto)
        self.assertEqual(v.getpixel((2, 72)), (250, 204, 21))
        self.assertLess(v.getpixel((72, 74))[2], 100)
        r = pc.tecla_previo('04', None)
        self.assertEqual(r.getpixel((2, 72)), (239, 68, 68))

    def test_componer_teclas_escribe_mapa_para_el_plugin(self):
        d = tempfile.mkdtemp()
        json.dump({'02': True}, open(os.path.join(d, 'seleccion.json'), 'w'))
        import io
        b = io.BytesIO(); Image.new('RGB', (64, 36), (10, 200, 10)).save(b, 'JPEG')
        estado = {'pantallas': {'02': {'estado': 'vivo', 'semaforo': 'verde', 'hash': 'a' * 16, 'edadImagenMs': 1000},
                                '04': {'estado': 'sin_player', 'semaforo': 'amarillo', 'edadMs': 2000}}}
        class S:
            def pedir(self, m, ruta, *a, **k):
                return (200, {}, json.dumps(estado).encode()) if ruta == '/api/win95/previo' else (200, {}, b.getvalue())
        cache = {}
        self.assertEqual(pc.componer_teclas(S(), d, cache), 6)
        m = json.load(open(os.path.join(d, 'previos-vivos.json')))['pantallas']
        self.assertEqual(sorted(m), sorted(pc.PANTALLAS))
        self.assertEqual(m['02']['on'], 'vivas/previo-02-1.png')
        self.assertTrue(os.path.exists(os.path.join(d, 'vivas', 'previo-01V-0.png')))
        self.assertEqual(m['01']['semaforo'], 'rojo')
        self.assertEqual(pc.componer_teclas(S(), d, cache), 0, 'sin cambios no se reescribe nada')

    def test_tambien_ventana_player_de_admira_exe(self):
        v = [{'h': 5, 'proc': 'admira.exe', 'titulo': 'player', 'w': 3840, 'hh': 1080, 'min': False},
             {'h': 6, 'proc': 'admira.exe', 'titulo': 'Ajustes del player', 'w': 4000, 'hh': 2000, 'min': False}]
        with mock.patch.object(pc, 'capturar', return_value=Image.new('RGB', (320, 90), (20, 120, 20))) as cap:
            info, im = pc.leer_pantalla('03', v)
        self.assertEqual(info['estado'], 'vivo'); self.assertEqual(cap.call_args[0][0]['h'], 5)
        # Admira Signage visible tiene preferencia sobre admira.exe
        v.append({'h': 1, 'proc': 'admira signage.exe', 'titulo': 'Admira.tv · Digital Signage Loop', 'w': 3840, 'hh': 1080, 'min': False})
        with mock.patch.object(pc, 'capturar', return_value=Image.new('RGB', (320, 90), (20, 120, 20))) as cap:
            pc.leer_pantalla('03', v)
        self.assertEqual(cap.call_args[0][0]['h'], 1)
        with mock.patch.object(pc, 'capturar') as cap:
            info, _ = pc.leer_pantalla('03', [{'h': 7, 'proc': 'chrome.exe', 'titulo': 'player', 'w': 900, 'hh': 600, 'min': False}])
        self.assertEqual(info['estado'], 'sin_player'); cap.assert_not_called()

if __name__ == '__main__': unittest.main()
