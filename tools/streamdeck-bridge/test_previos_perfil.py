import unittest, previos

def qvariant(*partes):
    return b''.join(b'\x00' + c.encode() for p in partes for c in p + '|')

class PerfilPreferido(unittest.TestCase):
    def test_elige_el_del_xl(self):
        d = qvariant('DeviceName', 'Stream Deck', 'ESDProfilesInfo', '(ESDProfilesPreferred', 'H9ddf3097-62d5-4389-9ac9-67101f05ecdc',
                     'DeviceName', 'Stream Deck XL', 'ESDProfilesInfo', '(ESDProfilesPreferred', 'H61cb3130-3596-4c24-bb3d-a91acbfd77c2')
        self.assertEqual(previos.preferido_en(d), '61CB3130-3596-4C24-BB3D-A91ACBFD77C2')
    def test_sin_xl(self):
        self.assertIsNone(previos.preferido_en(qvariant('DeviceName', 'MCP Deck')))
    def test_carpeta_antigua_es_mia(self):
        self.assertTrue(previos.es_mia({'States': [{'Image': 'Images/admira-controller.png'}]}))
        self.assertFalse(previos.es_mia({'States': [{'Image': 'Images/otra.png'}]}))

if __name__ == '__main__': unittest.main()
