import json, os, tempfile, unittest
from unittest.mock import patch

import previos


def config():
    a = dict(previos.DEFECTO)
    a['destinos'] = [['0%d' % n, 'pc0%d' % n] for n in range(1, 6)] + [['05V', 'pc05-b', 'vertical'], ['MBP14', 'mac', 'portátil']]
    a['de_inicio'] = ['02']
    a['grupos'] = {d[0]: d[2] for d in a['destinos'] if len(d) > 2}
    a['destinos'] = [d[:2] for d in a['destinos']]
    return a


class CarruselPlayersTest(unittest.TestCase):
    def test_order_and_send_to_all_at_the_end(self):
        a = config()
        self.assertEqual([e for e, _ in previos.carrusel(a)], ['01', '02', '03', '04', '05', '05V', 'MBP14', 'TODOS'])
        self.assertEqual(previos.paginas_carrusel(a), 2)   # 6 players por página entre las dos flechas
        self.assertEqual(previos.fila_carrusel(a, 1).size, (previos.COLS * previos.PX, previos.PX))

    def test_send_to_all_marks_everyone_and_restores_previous(self):
        a = config()
        with tempfile.TemporaryDirectory() as d, patch.object(previos, 'SELECCION', os.path.join(d, 's.json')), \
                patch.object(previos, 'PREVIA', os.path.join(d, 'p.json')):
            self.assertEqual(previos.seleccion(a)['02'], True)
            self.assertTrue(all(previos.marcar(a, 'TODOS', True).values()))
            sel = previos.marcar(a, 'TODOS', False)
            self.assertEqual([e for e, v in sel.items() if v], ['02'])
            self.assertTrue(previos.marcar(a, 'MBP14', True)['MBP14'])

    def test_live_profile_uses_plugin_keys_in_bottom_row(self):
        acc = previos.accion_plugin('flecha', 'Players', {'dir': 1}, 'Images/c7.png')
        self.assertEqual((acc['UUID'], acc['Settings']), ('com.admira.previos.flecha', {'dir': 1}))

    def test_three_column_destinations_are_accepted(self):
        with tempfile.TemporaryDirectory() as d, patch.object(previos, 'AQUI', d):
            open(os.path.join(d, 'previos.json'), 'w').write(json.dumps({'destinos': [['05V', 'pc05-b', 'vertical'], ['02', 'pc02']]}))
            a = previos.ajustes()
        self.assertEqual((a['destinos'], a['grupos']), ([['05V', 'pc05-b'], ['02', 'pc02']], {'05V': 'vertical'}))


if __name__ == '__main__':
    unittest.main()
