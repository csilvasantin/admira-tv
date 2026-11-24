import json, os, tempfile, unittest
from unittest.mock import patch

import previos


def ficha(sid, num, tags, **extra):
    d = {'id': sid, 'num': num, 'type': 'video', 'title': 'Pieza %s' % num, 'tags': tags,
         'thumbnail': 'https://stock.admira.store/stock/%s/poster.jpg' % sid}
    d.update(extra)
    return d


STOCK = {'items': [
    ficha('1790000000001-aaaaa', 10, ['portAventuraNeXT']),
    ficha('1790000000002-bbbbb', 11, ['#StreamDeck', 'otra']),
    ficha('1790000000003-ccccc', 12, ['streamdeck']),
    ficha('1790000000004-ddddd', 13, ['streamdeck'], prioridad=1),
    ficha('1790000000005-eeeee', 14, ['streamdeck'], oculto=True),
    ficha('1790000000006-fffff', 15, ['corsair']),
]}
PLAYLIST = {'draft': {'name': 'PortAventuraNeXT', 'items': [{'stockId': '1790000000006-fffff', 'num': 15}]}}


def traer(url, binario=False, espera=12):
    return STOCK if url.split('?')[0] == previos.STOCK else PLAYLIST


class EtiquetaStreamDeckTest(unittest.TestCase):
    def config(self, **extra):
        a = dict(previos.DEFECTO); a.update({'etiqueta_stock': 'portAventuraNeXT', 'destinos': [['02', 'pc02']]}); a.update(extra)
        return a

    def test_streamdeck_tag_goes_first_newest_first_priority_wins(self):
        with patch.object(previos, 'traer', side_effect=traer):
            lista, _ = previos.piezas(self.config())
        self.assertEqual([p['num'] for p in lista], [13, 12, 11, 15, 10])

    def test_hidden_and_untagged_are_left_out(self):
        with patch.object(previos, 'traer', side_effect=traer):
            nums = [p['num'] for p in previos.piezas(self.config())[0]]
        self.assertNotIn(14, nums)

    def test_can_be_disabled(self):
        with patch.object(previos, 'traer', side_effect=traer):
            nums = [p['num'] for p in previos.piezas(self.config(etiquetas_directas=[]))[0]]
        self.assertEqual(nums, [15, 10])

    def test_sync_installs_only_on_change(self):
        with tempfile.TemporaryDirectory() as d, patch.object(previos, 'ESTADO', os.path.join(d, 'e.json')), \
                patch.object(previos, 'COPIAS', d), patch.object(previos, 'traer', side_effect=traer):
            calls = []
            a = self.config()
            self.assertTrue(previos.sincronizar(a, calls.append)['cambio'])
            self.assertFalse(previos.sincronizar(a, calls.append)['cambio'])
            STOCK['items'].append(ficha('1790000000007-ggggg', 16, ['streamdeck']))
            try:
                self.assertTrue(previos.sincronizar(a, calls.append)['cambio'])
            finally:
                STOCK['items'].pop()
            self.assertEqual(len(calls), 2)

    def test_live_keys_change_without_restarting_the_app(self):
        # Tiempo real (Carlos, 24-nov): con el plugin, una pieza nueva solo reescribe teclas-vivas.json;
        # el perfil (y el reinicio de la app) solo se toca si cambia el número de páginas o los destinos.
        with tempfile.TemporaryDirectory() as d, patch.object(previos, 'ESTADO', os.path.join(d, 'e.json')), \
                patch.object(previos, 'VIVAS', os.path.join(d, 'v.json')), \
                patch.object(previos, 'COPIAS', d), patch.object(previos, 'traer', side_effect=traer), \
                patch.object(previos, 'vivas_activas', return_value=True), \
                patch.object(previos, 'escribir_vivas', side_effect=lambda l, a=None: open(os.path.join(d, 'v.json'), 'w').write('{}')) as vivas:
            calls = []
            a = self.config()
            self.assertTrue(previos.sincronizar(a, calls.append)['cambio'])      # primera vez: estructura nueva → instala
            STOCK['items'].append(ficha('1790000000007-ggggg', 16, ['streamdeck']))
            try:
                r = previos.sincronizar(a, calls.append)
            finally:
                STOCK['items'].pop()
            self.assertEqual((r['cambio'], r['vivo']), (True, True))
            self.assertEqual(len(calls), 1)
            self.assertEqual(vivas.call_count, 2)
            self.assertEqual([p['num'] for p in vivas.call_args[0][0]][:2], [13, 16])

    def test_live_install_has_a_plugin_key_per_slot(self):
        acc = previos.accion_viva(1, 7, 'Images/p07.png')
        self.assertEqual((acc['UUID'], acc['Settings']), ('com.admira.previos.pieza', {'pagina': 1, 'slot': 7}))

    def test_sync_without_network_touches_nothing(self):
        with tempfile.TemporaryDirectory() as d, patch.object(previos, 'ESTADO', os.path.join(d, 'e.json')), \
                patch.object(previos, 'traer', side_effect=OSError('offline')):
            calls = []
            r = previos.sincronizar(self.config(), calls.append)
        self.assertEqual((r['ok'], r['cambio'], calls), (False, False, []))


if __name__ == '__main__':
    unittest.main()
