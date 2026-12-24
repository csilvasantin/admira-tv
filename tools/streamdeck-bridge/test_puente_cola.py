# Tests del puente con cola (encargo #8378). Sin Windows, sin red y sin Pillow:
#   cd tools/streamdeck-bridge && python3 -m unittest test_puente_cola
import io, json, os, sys, tempfile, unittest, urllib.error
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import puente_cola as pc

P = 'com.elgato.streamdeck.'
TOKEN = 'sEcReT-4751-xyz'
CLAVE = 'clave-maquina-abc123'

def web(url, navegador=False, titulo='Demo'):
    return {'UUID': P + 'system.website', 'Name': 'Website', 'Settings': {'path': url, 'openInBrowser': navegador},
            'States': [{'Title': titulo}], 'State': 0}

def carpeta(hija, titulo='PortAventuraNeXT'):
    return {'UUID': P + 'profile.openchild', 'Name': 'Create Folder', 'Settings': {'ProfileUUID': hija}, 'States': [{'Title': titulo}]}

VOLVER = {'UUID': P + 'profile.backtoparent', 'Name': 'Parent Folder', 'Settings': {}, 'States': [{}]}

def escribe(ruta, datos):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, 'w', encoding='utf-8') as f: json.dump(datos, f)

def pagina(d, pid, acciones, nombre=''):
    escribe(os.path.join(d, 'Profiles', pid, 'manifest.json'), {'Name': nombre, 'Controllers': [{'Type': 'Keypad', 'Actions': acciones}]})

class Resp(io.BytesIO):
    def __init__(self, status=200, body=b'{}', headers=None):
        super().__init__(body); self.status = status; self.headers = headers or {}
    def __enter__(self): return self
    def __exit__(self, *a): return False

class Red:
    """urlopen falso: registra peticiones y responde segun una funcion."""
    def __init__(self, responde): self.peticiones, self.responde = [], responde
    def __call__(self, req, timeout=None):
        self.peticiones.append(req); return self.responde(req)

def http_error(req, code):
    return urllib.error.HTTPError(req.full_url, code, 'x', {}, io.BytesIO(b'{}'))

# ------------------------------------------------------------------ ficha
class Ficha(unittest.TestCase):
    def test_categorias(self):
        casos = [(web('http://x'), 'web', False), (carpeta('a'), 'carpeta', False), (VOLVER, 'volver', False),
                 ({'UUID': P + 'page.next'}, 'pagina', False), ({'UUID': 'com.admira.previos.destino'}, 'previos', False),
                 ({'UUID': P + 'system.hotkey', 'Name': 'Show Desktop'}, 'hotkey', True),
                 ({'UUID': P + 'system.text'}, 'hotkey', True),
                 ({'UUID': P + 'system.open', 'Settings': {'path': r'C:\Windows\System32\mspaint.exe'}}, 'abrir', True),
                 ({'UUID': P + 'system.open', 'Settings': {'path': r'wscript "C:\x\sd-apagar.vbs"'}}, 'abrir', True),
                 ({'UUID': P + 'system.open', 'Settings': {'path': r'"C:\py\pythonw.exe" "C:\a\previos.py" --saltar 12'}}, 'previos', False),
                 ({'UUID': P + 'system.multimedia'}, 'otro', False)]
        for a, cat, local in casos:
            self.assertEqual(pc.categoria(a), (cat, local), a)
            k = pc.ficha(a)
            self.assertEqual(k['a'], cat)
            self.assertEqual(k.get('l', False), local)
            self.assertNotIn('l', k) if not local else self.assertIs(k['l'], True)

    def test_etiquetas(self):
        conm = {'UUID': P + 'multiactions.routine2', 'States': [{'Title': 'Cenicienta'}, {'Title': 'Trompeta'}], 'State': 1}
        self.assertEqual(pc.ficha(conm)['e'], 'Trompeta')
        conm['State'] = 0; self.assertEqual(pc.ficha(conm)['e'], 'Cenicienta')
        sin_titulo = {'UUID': P + 'multiactions.routine2', 'States': [{'Image': 'Images/cenicienta.png'}, {'Image': 'Images/trompeta.png'}], 'State': 1}
        self.assertEqual(pc.etiqueta(sin_titulo), 'Trompeta')
        self.assertEqual(pc.etiqueta({'UUID': 'com.admira.previos.destino', 'States': [{'Title': '05V'}]}), '05V')
        self.assertEqual(pc.etiqueta({'UUID': 'x', 'Name': 'Hackeo visual', 'States': [{}]}), 'Hackeo')
        self.assertNotIn('e', pc.ficha(web('http://x', titulo='Música')))

    def test_32_teclas(self):
        k = pc.fichas_32({'0,0': web('http://x')})
        self.assertEqual(len(k), 32); self.assertEqual(k['0,0']['a'], 'web'); self.assertEqual(k['7,3']['a'], 'vacia')

# ------------------------------------------------------------------ pagina
class PaginaRobusta(unittest.TestCase):
    def setUp(self): self.d = tempfile.mkdtemp()
    def test_current_con_otro_formato(self):
        pagina(self.d, 'AAAA-BBBB', {})
        self.assertEqual(pc.resolver_pagina(self.d, {'Pages': {'Current': '{aaaa-bbbb}'}})[2], 'current')
    def test_respaldo_default_primera_cualquiera(self):
        pagina(self.d, 'DEF', {}); pagina(self.d, 'UNO', {})
        _, pd, fuente = pc.resolver_pagina(self.d, {'Pages': {'Current': 'nada', 'Default': 'def', 'Pages': ['uno']}})
        self.assertEqual((pd.lower(), fuente), (os.path.join(self.d, 'Profiles', 'DEF').lower(), 'default'))   # macOS: sin mayusculas
        self.assertEqual(pc.resolver_pagina(self.d, {'Pages': {'Current': 'nada', 'Pages': ['uno']}})[2], 'primera')
        self.assertEqual(pc.resolver_pagina(self.d, {'Pages': {}})[2], 'cualquiera')
    def test_sin_paginas(self):
        self.assertEqual(pc.resolver_pagina(self.d, {'Pages': {'Current': 'x'}}), ('x', None, None))

# ------------------------------------------------------------------ token
class Token(unittest.TestCase):
    def test_separa_token(self):
        u, t = pc.separar_token('http://127.0.0.1:4751/demo?app=studio&token=%s' % TOKEN)
        self.assertEqual((u, t), ('http://127.0.0.1:4751/demo?app=studio', TOKEN))
        self.assertEqual(pc.separar_token('http://x/a?b=1'), ('http://x/a?b=1', None))

    def test_cabecera_y_respaldo_401(self):
        red = Red(lambda r: (_ for _ in ()).throw(http_error(r, 401)) if r.get_header('X-admira-token') else Resp(200))
        st, via = pc.pedir_web('http://127.0.0.1:4751/demo?token=' + TOKEN, red)
        self.assertEqual((st, via), (200, 'original'))
        primera, segunda = red.peticiones
        self.assertNotIn(TOKEN, primera.full_url); self.assertEqual(primera.get_header('X-admira-token'), TOKEN)
        self.assertIn(TOKEN, segunda.full_url)

    def test_cabecera_aceptada(self):
        red = Red(lambda r: Resp(204))
        self.assertEqual(pc.pedir_web('http://127.0.0.1:4753/show?clave=' + TOKEN, red), (204, 'cabecera'))
        self.assertEqual(len(red.peticiones), 1)

    def test_secreto_local_para_4751(self):
        f = os.path.join(tempfile.mkdtemp(), 'token-4751.txt')
        with open(f, 'w') as h: h.write(TOKEN + '\n')
        self.assertEqual(pc.secreto_4751({}, f), TOKEN)
        self.assertEqual(pc.secreto_4751({'ADMIRA_4751_TOKEN': 'env'}, f), 'env')
        red = Red(lambda r: Resp(200))
        self.assertEqual(pc.pedir_web('http://localhost:4751/musica', red, secreto=TOKEN)[1], 'cabecera')
        self.assertEqual(red.peticiones[0].get_header('X-admira-token'), TOKEN)
        red = Red(lambda r: Resp(200))   # el secreto del 4751 no viaja a otros servidores
        self.assertEqual(pc.pedir_web('https://otro.example/x', red, secreto=TOKEN)[1], 'directa')
        self.assertIsNone(red.peticiones[0].get_header('X-admira-token'))

    def test_limpia(self):
        t = pc.limpia('GET http://h/x?token=%s&a=1 Bearer %s' % (TOKEN, CLAVE), secretos=(CLAVE,))
        self.assertNotIn(TOKEN, t); self.assertNotIn(CLAVE, t)

# ------------------------------------------------------------------ ejecutor
class Ejecutor(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp(); self.t = [1000.0]; self.logs = []; self.abiertos = []; self.lanzados = []
        self.paginas = ['p1', 'p2']
        pagina(self.d, 'P1', {
            '0,0': web('http://127.0.0.1:4751/demo-studio?token=' + TOKEN),
            '1,0': web('https://www.admira.store/x', navegador=True),
            '2,0': carpeta('cafe-0001'),
            '3,0': {'UUID': P + 'system.hotkey', 'Name': 'Undo', 'Settings': {'Hotkeys': [{'KeyCtrl': True, 'VKeyCode': 90}]}, 'States': [{}]},
            '4,0': {'UUID': P + 'system.open', 'Name': 'Open', 'Settings': {'path': r'wscript.exe "C:\a\sd-apagar.vbs"'}, 'States': [{}]},
            '5,0': {'UUID': P + 'page.next', 'States': [{}]},
            '6,0': {'UUID': 'com.admira.previos.destino', 'Settings': {'slot': 1}, 'States': [{'Title': '05V'}]},
            '7,0': web('http://127.0.0.1:8765/player'),
        }, 'Inicio')
        pagina(self.d, 'P2', {}, 'Segunda')
        pagina(self.d, 'CAFE-0001', {'0,0': VOLVER, '1,0': carpeta('cafe-0002', 'Más')}, 'PortAventuraNeXT')
        pagina(self.d, 'CAFE-0002', {'0,0': VOLVER}, 'PortAventuraNeXT 2')
        self.man = {'Pages': {'Current': 'p1', 'Pages': self.paginas}}
        self.red = Red(self.responde); self.plugin = {'reposo': False}
        self.reposo = ['activo']
        self.e = pc.Ejecutor(self.fisica, vista=pc.Vista(reloj=lambda: self.t[0]), log=self.logs.append,
                             secretos=lambda: (CLAVE, TOKEN), reloj=lambda: self.t[0], abrir_url=self.red,
                             startfile=self.abiertos.append, popen=lambda args, **k: self.lanzados.append(args),
                             teclas=lambda vks: self.abiertos.append(('vk', vks)) or True, raton=lambda: True,
                             reposo=lambda: self.reposo[0], secreto_web=lambda: None, esperar=lambda s: None,
                             vivas=lambda: ({'carrusel': {'por_fila': 6, 'destinos': [{'e': '05V'}]}}, 0, {}),
                             dir_previos=self.d)

    def fisica(self):
        pd = os.path.join(self.d, 'Profiles', 'P1')
        return self.d, self.man, 'p1', pd, self.paginas

    def responde(self, r):
        if r.full_url.endswith('/estado'):
            return Resp(200, json.dumps({'revision': 'r1', 'reposo': self.plugin['reposo'], 'habilitadas': ['6,0'],
                                         'terminator': {'abierta': False, 'revision': 7}}).encode())
        if r.full_url.endswith('/pulsar'):
            if self.plugin['reposo']: raise urllib.error.HTTPError(r.full_url, 409, 'x', {}, io.BytesIO(b'{"error":"El Stream Deck est\\u00e1 en reposo"}'))
            return Resp(202, b'{"ok":true}')
        if r.get_header('X-admira-token'): raise http_error(r, 403)
        return Resp(200)

    def orden(self, **k):
        o = {'id': 'o1', 'ts': int(self.t[0] * 1000), 'estado': 'entregado', 'accion': 'pulsar', 'pagina': '', 'confirmar': False}
        o.update(k); return o

    def todo_el_texto(self):
        return '\n'.join(self.logs)

    def test_web_segundo_plano_con_respaldo(self):
        r = self.e.ejecutar(self.orden(col=0, fila=0))
        self.assertEqual(r['estado'], 'executed'); self.assertIn('original', r['detalle'])
        self.assertNotIn(TOKEN, r['detalle'] + self.todo_el_texto())

    def test_web_en_navegador(self):
        self.assertEqual(self.e.ejecutar(self.orden(col=1, fila=0))['estado'], 'executed')
        self.assertEqual(self.abiertos, ['https://www.admira.store/x'])

    def test_puerto_del_player_bloqueado(self):
        r = self.e.ejecutar(self.orden(col=7, fila=0))
        self.assertEqual((r['estado'], r['detalle']), ('blocked', 'puerto_protegido')); self.assertEqual(self.red.peticiones, [])

    def test_solo_local_sin_confirmar(self):
        for col in (3, 4):
            r = self.e.ejecutar(self.orden(col=col, fila=0))
            self.assertEqual((r['estado'], r['detalle']), ('blocked', 'solo_local'))
        self.assertEqual(self.abiertos + self.lanzados, [])

    def test_solo_local_confirmado(self):
        self.assertEqual(self.e.ejecutar(self.orden(col=3, fila=0, confirmar=True))['estado'], 'executed')
        self.assertEqual(self.abiertos, [('vk', [0x11, 90])])
        self.assertEqual(self.e.ejecutar(self.orden(col=4, fila=0, confirmar=True))['estado'], 'executed')
        self.assertEqual(self.lanzados, [['wscript.exe', r'C:\a\sd-apagar.vbs']])

    def test_hotkey_no_soportada_fuera_de_windows(self):
        self.e.teclas = pc.enviar_teclas_windows if os.name != 'nt' else (lambda v: False)
        r = self.e.ejecutar(self.orden(col=3, fila=0, confirmar=True))
        self.assertEqual((r['estado'], r['detalle']), ('failed', 'hotkey_no_soportada'))

    def test_carpeta_virtual_y_caducidad(self):
        r = self.e.ejecutar(self.orden(accion='carpeta', col=2, fila=0))
        self.assertEqual((r['estado'], r['detalle']), ('executed', 'carpeta virtual: PortAventuraNeXT'))
        v = self.e.vista.actual(); self.assertEqual(v['pageId'], 'cafe-0001'); self.assertTrue(v['folder'])
        # la orden siguiente ve la carpeta: su pageId manda
        self.assertEqual(self.e.ejecutar(self.orden(col=1, fila=0, pagina='cafe-0001'))['detalle'], 'carpeta virtual: PortAventuraNeXT 2')
        self.assertEqual(self.e.ejecutar(self.orden(col=0, fila=0))['detalle'], 'carpeta virtual: PortAventuraNeXT')   # tecla volver
        self.assertEqual(self.e.ejecutar(self.orden(accion='volver'))['detalle'], 'carpeta virtual: pagina fisica')
        self.assertIsNone(self.e.vista.actual())
        self.assertEqual(self.e.ejecutar(self.orden(accion='volver'))['estado'], 'failed')
        self.e.ejecutar(self.orden(col=2, fila=0)); self.t[0] += 61
        self.assertIsNone(self.e.vista.actual())   # 60 s sin uso: vuelve a la pagina fisica

    def test_pagina_virtual(self):
        r = self.e.ejecutar(self.orden(col=5, fila=0))
        self.assertEqual((r['estado'], r['detalle']), ('executed', 'pagina virtual: Segunda'))
        self.assertEqual(self.e.vista.actual()['pageIndex'], 1)

    def test_pagina_cambiada(self):
        r = self.e.ejecutar(self.orden(col=0, fila=0, pagina='otra'))
        self.assertEqual((r['estado'], r['detalle']), ('failed', 'pagina_cambiada'))

    def test_caducada_y_desconocida(self):
        self.assertEqual(self.e.ejecutar(self.orden(col=0, fila=0, ts=int(self.t[0] * 1000) - 20001))['detalle'], 'caducada')
        self.assertEqual(self.e.ejecutar(self.orden(accion='bailar'))['detalle'], 'accion_desconocida')
        self.assertEqual(self.e.ejecutar(self.orden(col=0, fila=3))['detalle'], 'tecla_vacia')

    def test_previos_por_el_plugin(self):
        r = self.e.ejecutar(self.orden(col=6, fila=0))
        self.assertEqual(r['estado'], 'executed')
        post = self.red.peticiones[-1]
        self.assertEqual(post.get_header('Origin'), 'http://127.0.0.1:18742')
        self.assertEqual(post.get_header('Content-type'), 'application/json')
        self.assertEqual(post.get_header('Host'), '127.0.0.1:18742')
        self.assertEqual(json.loads(post.data), {'pos': '6,0', 'revision': 'r1', 'revisionMando': 7})

    def test_previos_en_reposo_despierta_y_reintenta(self):
        self.plugin['reposo'] = True; self.reposo[0] = 'reposo'
        def raton():
            self.plugin['reposo'] = False; self.reposo[0] = 'activo'; return True
        self.e.raton = raton
        self.assertEqual(self.e.ejecutar(self.orden(col=6, fila=0))['estado'], 'executed')

    def test_previos_sin_plugin_lanza_previos_py(self):
        self.e.abrir_url = Red(lambda r: (_ for _ in ()).throw(OSError('refused')))
        r = self.e.ejecutar(self.orden(col=6, fila=0))
        self.assertEqual((r['estado'], r['detalle']), ('executed', 'previos.py --destino 05V on'))
        self.assertEqual(self.lanzados[-1][1:], [os.path.join(self.d, 'previos.py'), '--destino', '05V', 'on'])

    def test_despertar(self):
        self.reposo[0] = 'reposo'
        self.e.raton = lambda: True   # el reposo sigue
        self.assertEqual(self.e.ejecutar(self.orden(accion='despertar'))['detalle'], 'reposo_persiste')
        self.e.raton = lambda: self.reposo.__setitem__(0, 'activo') or True
        self.assertEqual(self.e.ejecutar(self.orden(accion='despertar'))['detalle'], 'despertado')
        self.assertEqual(self.e.ejecutar(self.orden(accion='despertar'))['detalle'], 'ya_activo')

    def test_excepcion_sin_secretos(self):
        def falla(): raise RuntimeError('fallo con token=%s y %s' % (TOKEN, CLAVE))
        self.e.fisica = falla
        r = self.e.ejecutar(self.orden(col=0, fila=0))
        self.assertEqual(r['estado'], 'failed'); self.assertLessEqual(len(r['detalle']), 160)
        self.assertNotIn(TOKEN, r['detalle'] + self.todo_el_texto()); self.assertNotIn(CLAVE, r['detalle'] + self.todo_el_texto())

# ------------------------------------------------------------------ cola
class Cola(unittest.TestCase):
    def test_bucle_recoge_ejecuta_y_acusa(self):
        enviados = []; parar = __import__('threading').Event()
        def responde(r):
            if r.full_url.endswith('/ack'):
                enviados.append((r.get_header('Authorization'), json.loads(r.data))); parar.set(); return Resp(200)
            self.assertEqual(r.get_method(), 'GET')
            return Resp(200, json.dumps({'ok': True, 'ordenes': [{'id': 'z9', 'ts': 1, 'accion': 'pulsar', 'col': 0, 'fila': 0}]}).encode())
        e = pc.Ejecutor(lambda: (None, {}, '', None, []), reloj=lambda: 1000.0)
        logs = []
        pc.bucle_cola(lambda: CLAVE, e, logs.append, parar=parar, intervalo=0.01, abrir=Red(responde))
        self.assertEqual(enviados, [('Bearer ' + CLAVE, {'id': 'z9', 'estado': 'failed', 'detalle': 'caducada'})])
        self.assertNotIn(CLAVE, '\n'.join(logs))

    def test_estado_web_para_el_plugin(self):
        acts = {'6,0': {'UUID': 'com.admira.previos.destino', 'Settings': {'slot': 2}},
                '0,0': {'UUID': 'com.admira.previos.pieza', 'Settings': {'pagina': 0, 'slot': 1}},
                '1,0': web('http://x')}
        vivas = {'paginas': [[{'num': 2037}]], 'carrusel': {'por_fila': 6, 'destinos': [{'e': '01'}, {'e': '05V'}]}}
        est = pc.estado_web(acts, {}, 'h', 'r', False, 'Inicio', vivas, 0, 5)
        self.assertEqual(set(est['controles']), {'6,0', '0,0'})
        self.assertEqual(est['controles']['6,0']['objetivo'], '05V'); self.assertEqual(est['controles']['0,0']['objetivo'], '2037')
        self.assertEqual(pc.argumentos_previos(acts['0,0'], vivas, 0, {}), ['--saltar', '2037'])

if __name__ == '__main__': unittest.main()
