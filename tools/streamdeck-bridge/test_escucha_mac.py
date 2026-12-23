import importlib.util, json, os, unittest
from unittest import mock

RUTA = os.path.join(os.path.dirname(__file__), 'escucha-mac.py')
spec = importlib.util.spec_from_file_location('escucha_mac', RUTA)
em = importlib.util.module_from_spec(spec); spec.loader.exec_module(em)


class Hecho:
    def __init__(self, rc=0): self.returncode = rc; self.stdout = ''; self.stderr = ''


class EscuchaMacPantallas(unittest.TestCase):
    def setUp(self):
        self.acuses = []
        p = mock.patch.object(em, 'acusar', side_effect=lambda i, o, s: self.acuses.append((i, o.get('cid'), s)))
        p.start(); self.addCleanup(p.stop)

    def test_cenicienta_solo_apaga_pantallas(self):
        with mock.patch.object(em.subprocess, 'run', return_value=Hecho()) as run:
            self.assertEqual(em.ejecutar('macstudio-vigilante', {'cid': 7, 'cmd': 'cenicienta'}), 'executed')
        # una sola llamada y es esta: ni `pmset sleepnow` (suspender) ni cierres de agentes o players
        self.assertEqual([c.args[0] for c in run.call_args_list], [['pmset', 'displaysleepnow']])
        self.assertEqual(self.acuses, [('macstudio-vigilante', 7, 'executed')])

    def test_trompeta_despierta(self):
        with mock.patch.object(em.subprocess, 'run', return_value=Hecho()) as run:
            self.assertEqual(em.ejecutar('macbookpro16-vigilante', {'cid': 8, 'cmd': 'trompeta'}), 'executed')
        self.assertEqual(run.call_args_list[0].args[0], ['caffeinate', '-u', '-t', '2'])
        self.assertEqual(self.acuses, [('macbookpro16-vigilante', 8, 'executed')])

    def test_fallo_se_acusa_failed(self):
        with mock.patch.object(em.subprocess, 'run', return_value=Hecho(1)):
            self.assertEqual(em.ejecutar('macstudio-vigilante', {'cid': 9, 'cmd': 'cenicienta'}), 'failed')
        self.assertEqual(self.acuses, [('macstudio-vigilante', 9, 'failed')])

    def test_orden_ajena_ni_se_ejecuta_ni_se_acusa(self):
        with mock.patch.object(em.subprocess, 'run', return_value=Hecho()) as run:
            self.assertIsNone(em.ejecutar('macbookpro16-vigilante', {'cid': 10, 'cmd': 'quit'}))
        run.assert_not_called(); self.assertEqual(self.acuses, [])

    def test_acuse_lleva_el_contrato_del_player(self):
        enviado = {}
        class R:
            def __enter__(s): return s
            def __exit__(s, *a): return False
            def read(s): return b'{}'
        def abrir(req, timeout):
            enviado.update(json.loads(req.data)); enviado['_url'] = req.full_url; return R()
        mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
        with mock.patch.object(mod.urllib.request, 'urlopen', side_effect=abrir):
            mod.acusar('macstudio-vigilante', {'cid': 3, 'action': 'a1', 'cmd': 'trompeta', 'queuedAt': 5}, 'executed')
        self.assertEqual(enviado['_url'], 'https://api.admira.store/locations/cmd/ack')
        self.assertEqual({k: enviado[k] for k in ('id', 'screen', 'cid', 'action', 'status')},
                         {'id': 'macstudio-vigilante', 'screen': 'macstudio-vigilante', 'cid': 3, 'action': 'a1', 'status': 'executed'})


class EscuchaMacIdentidades(unittest.TestCase):
    def salida(self, screen, equipo):
        def run(args, **_):
            h = Hecho(); h.stdout = screen if args[0] == 'defaults' else equipo; return h
        return run

    def test_mac_mini_escucha_su_pantalla_y_su_equipo(self):
        with mock.patch.object(em.subprocess, 'run', side_effect=self.salida('admiranext-mupi\n', 'MacMini\n')):
            self.assertEqual(em.identidades(), ['admiranext-mupi-vigilante', 'macmini-vigilante'])

    def test_mac_studio_una_sola_cola(self):
        with mock.patch.object(em.subprocess, 'run', side_effect=self.salida('macstudio\n', 'MacStudio\n')):
            self.assertEqual(em.identidades(), ['macstudio-vigilante'])


if __name__ == '__main__':
    unittest.main()
