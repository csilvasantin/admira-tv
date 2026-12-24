import unittest
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import puente

class TestPuenteCola(unittest.TestCase):
    def test_clasificar_carpeta_volver_pagina(self):
        self.assertEqual(puente.clasificar_tecla('com.elgato.streamdeck.profile.openchild', {}), ('carpeta', False, ''))
        self.assertEqual(puente.clasificar_tecla('com.elgato.streamdeck.profile.backtoparent', {}), ('volver', False, ''))
        self.assertEqual(puente.clasificar_tecla('com.elgato.streamdeck.page.next', {}), ('pagina', False, ''))

    def test_clasificar_web_local_vs_externa(self):
        self.assertEqual(puente.clasificar_tecla('com.elgato.streamdeck.system.website', {'path': 'http://127.0.0.1:4751/key/studio'}), ('web', False, ''))
        self.assertEqual(puente.clasificar_tecla('com.elgato.streamdeck.system.website', {'path': 'http://127.0.0.1:4753/show/play'}), ('web', False, ''))
        self.assertEqual(puente.clasificar_tecla('com.elgato.streamdeck.system.website', {'path': 'https://example.com'}), ('web', True, ''))

    def test_clasificar_power_keys(self):
        self.assertEqual(puente.clasificar_tecla('com.elgato.streamdeck.system.open', {'path': r'wscript.exe C:\ProgramData\AdmiraNeXT\sd-encender.vbs'}), ('abrir', False, 'Encender PCs'))
        self.assertEqual(puente.clasificar_tecla('com.elgato.streamdeck.system.open', {'path': r'wscript.exe C:\ProgramData\AdmiraNeXT\sd-apagar.vbs'}), ('abrir', True, 'Apagar PCs'))

    def test_clasificar_hotkey_solo_local(self):
        self.assertEqual(puente.clasificar_tecla('com.elgato.streamdeck.system.hotkey', {}), ('hotkey', True, ''))

    def test_clasificar_previos_hackeo(self):
        cat, loc, est = puente.clasificar_tecla('com.admira.previos.destino', {}, 'Hackeo')
        self.assertEqual((cat, loc, est), ('previos', False, 'Hackeo'))

if __name__ == '__main__':
    unittest.main()
