# Logica pura del puente Stream Deck XL (encargo #8378, 23-dic-2026). Sin PIL: se prueba en cualquier equipo con
#   python3 -m unittest test_puente_cola
# Tres piezas, las usa puente.py (que corre en AdmiraNeXT01 con pythonw):
#  1) Ficha de cada tecla: categoria (a), «solo local» (l) y etiqueta de estado (e), y resolucion robusta de la
#     pagina activa del perfil Elgato (Pages.Current -> Pages.Default -> primera de Pages.Pages -> cualquiera).
#  2) Vista virtual: el gemelo puede abrir carpetas/paginas sin mover el deck fisico (Elgato no deja cambiar la
#     carpeta del XL desde fuera). Caduca a los 60 s sin uso y vuelve a la pagina fisica.
#  3) Ejecutor de la cola de admira.store (GET /api/cola + POST /api/cola/ack con la clave Bearer de la maquina):
#     ejecuta en el 01 exactamente lo que haria la tecla fisica en (col, fila).
# Nunca toca el player, el kiosko, admira.exe ni los puertos :8765/:4749. Nunca escribe tokens ni claves en el log
# ni en el «detalle» del acuse.
import os, re, json, glob, time, shlex, threading, subprocess, urllib.request, urllib.error, urllib.parse

PREFIJO = 'com.elgato.streamdeck.'
COLS, ROWS = 8, 4
COLA = 'https://www.admira.store/objeto/stream-deck/api/cola'
ACK = COLA + '/ack'
CADUCA_MS = 20000
VISTA_TTL = 60.0
CONTROL_WEB = 'http://127.0.0.1:18742'
PUERTOS_PROHIBIDOS = {8765, 4749}            # player y kiosko: el puente no los toca nunca
PROHIBIDOS_ABRIR = ('admira.exe',)            # el player
PARAMS_TOKEN = {'token', 'key', 'clave', 'access_token', 'apikey', 'api_key', 'auth'}
SECRETO_4751 = os.path.join(os.environ.get('LOCALAPPDATA', ''), 'AdmiraStreamDeck', 'token-4751.txt')
ETIQUETAS = ['Cenicienta', 'Trompeta', 'Hackeo', 'Terminator', '05V', '01V']

# ------------------------------------------------------------------ utilidades
def recorta(s, n=80): return re.sub(r'\s+', ' ', str(s or '')).strip()[:n]

def jload(p):
    with open(p, encoding='utf-8-sig') as f: return json.load(f)

_RE_SECRETO = re.compile(r'(?i)\b(%s)=([^&\s"\']+)' % '|'.join(sorted(PARAMS_TOKEN, key=len, reverse=True)))
_RE_BEARER = re.compile(r'(?i)(bearer\s+)\S+')

def limpia(texto, n=160, secretos=()):
    """Texto apto para log/acuse: sin valores de token=..., sin Bearer y sin los secretos conocidos."""
    t = str(texto or '')
    for s in secretos:
        if s and len(s) >= 4: t = t.replace(s, '***')
    t = _RE_SECRETO.sub(lambda m: m.group(1) + '=***', t)
    t = _RE_BEARER.sub(r'\1***', t)
    return recorta(t, n)

def url_corta(url):
    """Para el log: esquema://host[:puerto]/ruta, sin query."""
    try:
        p = urllib.parse.urlsplit(url)
        return '%s://%s%s' % (p.scheme, p.netloc.rsplit('@', 1)[-1], p.path)
    except Exception: return '?'

# ------------------------------------------------------------------ 1) ficha de las teclas
def _comando_previos(path):
    """Un system.open que lanza previos.py (paginas sin plugin) es una tecla de previos, no «solo local»."""
    return 'previos.py' in str(path or '').lower()

def _anidadas(a):
    """Acciones de un Multi Action / Multi Action Switch (estado activo)."""
    sub = a.get('Actions') or []
    if not sub: return []
    idx = int(a.get('State', 0) or 0)
    bloque = sub[min(idx, len(sub) - 1)] if isinstance(sub[0], dict) and 'Actions' in sub[0] else {'Actions': sub}
    return [x for x in (bloque.get('Actions') or []) if isinstance(x, dict)]

def categoria(a):
    """(a, l) de una accion del manifest de Elgato."""
    uuid = str(a.get('UUID') or '')
    corto = uuid[len(PREFIJO):] if uuid.startswith(PREFIJO) else uuid
    ajustes = a.get('Settings') or {}
    if corto == 'system.website': return 'web', False
    if corto == 'profile.openchild': return 'carpeta', False
    if corto == 'profile.backtoparent': return 'volver', False
    if corto.startswith('page.'): return 'pagina', False
    if uuid.startswith('com.admira.previos.'): return 'previos', False
    if corto == 'system.open':
        if _comando_previos(ajustes.get('path')): return 'previos', False
        return 'abrir', True
    if corto in ('system.hotkey', 'system.hotkeyswitch', 'system.text'): return 'hotkey', True
    if corto.startswith('multiactions.'):
        hijas = _anidadas(a)
        if hijas and all(categoria(h) == ('previos', False) for h in hijas): return 'previos', False
        if any(categoria(h)[1] for h in hijas): return 'otro', True
    return 'otro', False

def _busca_etiqueta(texto):
    t = str(texto or '').lower()
    for e in ETIQUETAS:
        if re.search(r'(?<![a-z0-9])' + re.escape(e.lower()) + r'(?![a-z0-9])', t): return e
    return None

def etiqueta(a):
    """Etiqueta corta del estado (e): Cenicienta/Trompeta en el conmutador de pantallas, Hackeo, 05V... o None."""
    st = a.get('States') or [{}]
    idx = min(int(a.get('State', 0) or 0), len(st) - 1) if st else 0
    titulo = (st[idx] or {}).get('Title') if st else ''
    e = _busca_etiqueta(titulo)
    if e: return e
    if len(st) >= 2:
        if str(titulo or '').strip(): return recorta(str(titulo).split('\n')[0], 24)
        # Conmutador sin titulo: etiqueta por la imagen del estado activo (p. ej. Images/cenicienta.png)
        e = _busca_etiqueta(re.sub(r'[_\-./\\]', ' ', str((st[idx] or {}).get('Image') or '')))
        if e: return e
        return None
    ajustes = a.get('Settings') or {}
    for v in [a.get('Name')] + [v for v in ajustes.values() if isinstance(v, (str, int))]:
        e = _busca_etiqueta(v)
        if e: return e
    if str(a.get('UUID') or '').endswith('previos.destino') and str(titulo or '').strip():
        return recorta(titulo, 24)   # el titulo de un selector de destino es la pantalla (01, 05V, MBP14...)
    return None

def ficha(a):
    """Ficha que se publica por tecla: n, u, t, s, i, a, l (solo si True) y e (si se conoce)."""
    st = a.get('States') or [{}]
    idx = min(int(a.get('State', 0) or 0), len(st) - 1) if st else 0
    s = st[idx] if st else {}
    uuid = str(a.get('UUID') or '')
    cat, local = categoria(a)
    k = {'n': recorta(a.get('Name'), 40), 'u': recorta(uuid[len(PREFIJO):] if uuid.startswith(PREFIJO) else uuid, 60),
         't': recorta((s or {}).get('Title'), 80), 's': len(st), 'i': idx, 'a': cat}
    if local: k['l'] = True
    e = etiqueta(a)
    if e: k['e'] = e
    return k

FICHA_VACIA = {'n': '', 'u': '', 't': '', 's': 1, 'i': 0, 'a': 'vacia'}

def leer_acciones(pd):
    """{'col,fila': accion} de una pagina (directorio Profiles/<ID>)."""
    pm = jload(os.path.join(pd, 'manifest.json'))
    acts = ((pm.get('Controllers') or [{}])[0].get('Actions') or {})
    salida = {}
    for pos, a in acts.items():
        try: col, row = [int(x) for x in pos.split(',')]
        except Exception: continue
        if 0 <= col < COLS and 0 <= row < ROWS and isinstance(a, dict): salida['%d,%d' % (col, row)] = a
    return salida, recorta(pm.get('Name'), 60)

def fichas_32(acciones):
    """Las 32 posiciones siempre: las vacias con a='vacia' para que el gemelo tenga la rejilla completa."""
    return {'%d,%d' % (c, f): (ficha(acciones['%d,%d' % (c, f)]) if '%d,%d' % (c, f) in acciones else dict(FICHA_VACIA))
            for f in range(ROWS) for c in range(COLS)}

def _dir_pagina(d, pid):
    """Directorio Profiles/<pid> sin depender de mayusculas/minusculas ni llaves {}."""
    pid = str(pid or '').strip().strip('{}')
    if not pid: return None
    base = os.path.join(d, 'Profiles')
    for c in (pid, pid.upper(), pid.lower()):
        pd = os.path.join(base, c)
        if os.path.isdir(pd) and os.path.exists(os.path.join(pd, 'manifest.json')): return pd
    for pd in glob.glob(os.path.join(base, '*')):
        n = os.path.basename(pd).lower().strip('{}')
        if n.endswith('.sdprofile'): n = n[:-10]
        if n == pid.lower() and os.path.exists(os.path.join(pd, 'manifest.json')): return pd
    return None

def resolver_pagina(d, man):
    """(pageId, dir, fuente). fuente: current | default | primera | cualquiera | None (sin paginas)."""
    pages = (man.get('Pages') or {}) if isinstance(man, dict) else {}
    cur, defe = pages.get('Current') or '', pages.get('Default') or ''
    lista = [p for p in (pages.get('Pages') or []) if p]
    for pid, fuente in ((cur, 'current'), (defe, 'default')) + tuple((p, 'primera') for p in lista[:1]):
        pd = _dir_pagina(d, pid)
        if pd: return str(pid).strip('{}'), pd, fuente
    for p in lista[1:]:
        pd = _dir_pagina(d, p)
        if pd: return str(p).strip('{}'), pd, 'cualquiera'
    for pd in sorted(glob.glob(os.path.join(d, 'Profiles', '*'))):
        if os.path.exists(os.path.join(pd, 'manifest.json')):
            return os.path.basename(pd).lower(), pd, 'cualquiera'
    return cur, None, None

def carpeta_hija(d, ajustes, perfiles=None):
    """Pagina de una carpeta (profile.openchild, Settings.ProfileUUID). ProfilesV3 la guarda como Profiles/<UUID>
    junto a las paginas del perfil; las versiones antiguas, como un .sdProfile aparte. (pageId, dir) o (id, None)."""
    hija = str((ajustes or {}).get('ProfileUUID') or '').strip('{}')
    if not hija: return '', None
    pd = _dir_pagina(d, hija)
    if pd: return hija.lower(), pd
    for raiz in [os.path.join(d, 'Profiles'), perfiles]:
        if not raiz: continue
        for cand in glob.glob(os.path.join(raiz, '*.sdProfile')):
            if os.path.basename(cand)[:-10].lower().strip('{}') == hija.lower():
                try: man = jload(os.path.join(cand, 'manifest.json'))
                except Exception: man = {}
                pid, pd, _ = resolver_pagina(cand, man)
                if pd: return pid, pd
                if os.path.exists(os.path.join(cand, 'manifest.json')) and (man.get('Controllers')):
                    return hija.lower(), cand
    return hija.lower(), None

# ------------------------------------------------------------------ estado local para el plugin (web-state.json)
PLUGIN_DIR = os.path.join(os.environ.get('APPDATA', ''), 'Elgato', 'StreamDeck', 'Plugins', 'com.admira.previos.sdPlugin')

def leer_vivas(plugin_dir=PLUGIN_DIR, defecto_dir=None):
    """(vivas, pagina_carrusel, seleccion) tal como los ve el plugin com.admira.previos."""
    try: cfg = jload(os.path.join(plugin_dir, 'bridge.json'))
    except Exception: cfg = {}
    base = cfg.get('dir') or defecto_dir or os.path.dirname(os.path.abspath(__file__))
    try: vivas = jload(os.path.join(base, 'teclas-vivas.json'))
    except Exception: vivas = {}
    try: pag = int(jload(os.path.join(plugin_dir, 'carrusel.json')).get('pagina') or 0)
    except Exception: pag = 0
    try: sel = jload(os.path.join(base, 'seleccion.json'))
    except Exception: sel = {}
    return vivas if isinstance(vivas, dict) else {}, pag, sel if isinstance(sel, dict) else {}

def _tipo_previos(uuid):
    t = str(uuid or '').split('.')[-1]
    return t if t in ('destino', 'flecha') else 'pieza'

def _destino_en(vivas, pag, slot):
    c = vivas.get('carrusel') or {'por_fila': 6, 'destinos': []}
    por = int(c.get('por_fila') or 6); dest = c.get('destinos') or []
    total = max(1, -(-len(dest) // por)); pag = max(0, min(pag, total - 1))
    i = pag * por + int(slot or 0) - 1
    return dest[i] if 0 <= i < len(dest) else None

def _pieza(vivas, ajustes):
    try: return ((vivas.get('paginas') or [])[int(ajustes.get('pagina') or 0)] or [])[int(ajustes.get('slot') or 0) - 1]
    except (IndexError, ValueError, TypeError): return None

def objetivo_previos(a, vivas, pag):
    """Lo mismo que calcula buscar() en plugin.js para comparar la tecla esperada con la pintada."""
    s = a.get('Settings') or {}; tipo = _tipo_previos(a.get('UUID'))
    if tipo == 'destino':
        d = _destino_en(vivas, pag, s.get('slot')); return d.get('e') if d else None
    if tipo == 'flecha': return str(pag)
    p = _pieza(vivas, s) if int(s.get('slot') or 0) >= 1 else None
    if p and p.get('generico'): return 'generico'
    return str((p or {}).get('num') or '')

def estado_web(acciones, keys, face_hash, revision, reposo, page_name, vivas, pag, ahora_ms):
    """web-state.json que lee control-web.js (127.0.0.1:18742 del 01): solo describe la pagina FISICA."""
    controles = {}
    for pos, a in acciones.items():
        if not str(a.get('UUID') or '').startswith('com.admira.previos.'): continue
        c = {'accion': a.get('UUID'), 'ajustes': a.get('Settings') or {}}
        obj = objetivo_previos(a, vivas, pag)
        if obj is not None: c['objetivo'] = obj
        controles[pos] = c
    return {'actualizado': int(ahora_ms), 'disponible': True, 'revision': revision, 'faceHash': face_hash,
            'reposo': bool(reposo), 'pageName': page_name, 'keys': keys, 'controles': controles}

def argumentos_previos(a, vivas, pag, sel):
    """Respaldo sin plugin: los argumentos de previos.py que lanzaria el plugin para esta tecla, o None."""
    s = a.get('Settings') or {}; tipo = _tipo_previos(a.get('UUID'))
    if tipo == 'destino':
        d = _destino_en(vivas, pag, s.get('slot'))
        if not d: return None
        if d.get('comando') == 'hackeo': return ['--hackeo']
        if d.get('comando') or d.get('todos') or not d.get('e'): return None   # Terminator / liberar / todos: solo el plugin
        return ['--destino', str(d['e']), 'off' if sel.get(d['e']) else 'on']
    if tipo == 'flecha': return None
    p = _pieza(vivas, s)
    if p and p.get('generico'): return ['--generico']
    if p and p.get('num'): return ['--saltar', str(int(p['num']))]
    return None

# ------------------------------------------------------------------ 2) vista virtual
class Vista:
    """Pila de carpetas/paginas que ve el gemelo. Vacia = la pagina fisica del XL."""
    def __init__(self, ttl=VISTA_TTL, reloj=time.time):
        self.ttl, self.reloj, self.pila, self.ultimo = ttl, reloj, [], 0.0
        self.lock = threading.RLock()
    def actual(self):
        with self.lock:
            if self.pila and self.reloj() - self.ultimo > self.ttl: self.pila = []
            return dict(self.pila[-1]) if self.pila else None
    def entrar(self, marco):
        with self.lock:
            self.actual(); self.pila.append(dict(marco)); self.ultimo = self.reloj()
    def cambiar(self, marco):
        """Misma profundidad, otra pagina (page.next/previous)."""
        with self.lock:
            self.actual()
            if self.pila: self.pila[-1] = dict(marco)
            else: self.pila.append(dict(marco))
            self.ultimo = self.reloj()
    def volver(self):
        with self.lock:
            self.actual()
            if not self.pila: return False
            self.pila.pop(); self.ultimo = self.reloj(); return True
    def tocar(self):
        with self.lock:
            if self.actual() is not None: self.ultimo = self.reloj()

# ------------------------------------------------------------------ 3) peticiones web de las teclas
def separar_token(url):
    """(url_sin_token, token|None). Quita token=/key=/clave=... de la query (el primero manda)."""
    p = urllib.parse.urlsplit(url)
    pares = urllib.parse.parse_qsl(p.query, keep_blank_values=True)
    token, resto = None, []
    for k, v in pares:
        if k.lower() in PARAMS_TOKEN:
            if token is None and v: token = v
        else: resto.append((k, v))
    if token is None: return url, None
    return urllib.parse.urlunsplit((p.scheme, p.netloc, p.path, urllib.parse.urlencode(resto), p.fragment)), token

def puerto_de(url):
    p = urllib.parse.urlsplit(url)
    try: return p.port or (443 if p.scheme == 'https' else 80), (p.hostname or '').lower()
    except ValueError: return None, (p.hostname or '').lower()

def es_local(host): return host in ('127.0.0.1', 'localhost', '::1')

def secreto_4751(entorno=os.environ, fichero=None):
    """Token del servidor :4751 del 01 desde ADMIRA_4751_TOKEN o %LOCALAPPDATA%\\AdmiraStreamDeck\\token-4751.txt."""
    v = (entorno.get('ADMIRA_4751_TOKEN') or '').strip()
    if v: return v
    try:
        with open(fichero or SECRETO_4751, encoding='utf-8-sig') as f: return f.read().strip() or None
    except OSError: return None

def pedir_web(url, abrir=urllib.request.urlopen, secreto=None, timeout=8):
    """GET en segundo plano de una tecla web. Si la URL lleva token, se manda en la cabecera X-Admira-Token;
    si el servidor responde 401/403 (aun no la acepta: ver ADMIRADESK.md) se repite con la URL original.
    Devuelve (http_status, via) con via in {'cabecera', 'original', 'directa'}."""
    limpia_url, token = separar_token(url)
    puerto, host = puerto_de(url)
    if token is None and secreto and es_local(host) and puerto == 4751: token = secreto
    ua = {'User-Agent': 'admira-streamdeck-bridge'}
    if token:
        try:
            r = urllib.request.Request(limpia_url, headers=dict(ua, **{'X-Admira-Token': token}))
            with abrir(r, timeout=timeout) as x: return x.status, 'cabecera'
        except urllib.error.HTTPError as e:
            if e.code not in (401, 403) or limpia_url == url: raise
        r = urllib.request.Request(url, headers=ua)
        with abrir(r, timeout=timeout) as x: return x.status, 'original'
    r = urllib.request.Request(url, headers=ua)
    with abrir(r, timeout=timeout) as x: return x.status, 'directa'

# ------------------------------------------------------------------ teclado (SendInput, solo Windows)
VK_MOD = {'KeyCtrl': 0x11, 'KeyShift': 0x10, 'KeyOption': 0x12, 'KeyCmd': 0x5B}

def combo_de(h):
    """Lista de VK (modificadores primero) de un hotkey de Elgato (Settings.Hotkeys[i])."""
    vk = int(h.get('VKeyCode') or h.get('NativeCode') or -1)
    if vk <= 0: return []
    return [VK_MOD[m] for m in ('KeyCtrl', 'KeyShift', 'KeyOption', 'KeyCmd') if h.get(m)] + [vk]

def _input():
    """Estructuras de SendInput (user32) para teclado y raton."""
    import ctypes
    from ctypes import wintypes
    class KI(ctypes.Structure):
        _fields_ = [('wVk', wintypes.WORD), ('wScan', wintypes.WORD), ('dwFlags', wintypes.DWORD),
                    ('time', wintypes.DWORD), ('dwExtraInfo', ctypes.c_size_t)]
    class MI(ctypes.Structure):
        _fields_ = [('dx', wintypes.LONG), ('dy', wintypes.LONG), ('mouseData', wintypes.DWORD), ('dwFlags', wintypes.DWORD),
                    ('time', wintypes.DWORD), ('dwExtraInfo', ctypes.c_size_t)]
    class U(ctypes.Union): _fields_ = [('ki', KI), ('mi', MI)]
    class INPUT(ctypes.Structure): _fields_ = [('type', wintypes.DWORD), ('u', U)]
    def enviar(ev):
        arr = (INPUT * len(ev))(*ev)
        return ctypes.windll.user32.SendInput(len(ev), arr, ctypes.sizeof(INPUT)) == len(ev)
    tecla = lambda vk, scan, flags: INPUT(1, U(ki=KI(vk, scan, flags, 0, 0)))
    raton = lambda: INPUT(0, U(mi=MI(0, 0, 0, 1, 0, 0)))   # INPUT_MOUSE + MOUSEEVENTF_MOVE con dx=dy=0
    return enviar, tecla, raton

def enviar_teclas_windows(vks):
    """SendInput minimo: pulsa los VK en orden y los suelta al reves. False si no es Windows."""
    if os.name != 'nt' or not vks: return False
    enviar, tecla, _ = _input()
    return enviar([tecla(vk, 0, 0) for vk in vks] + [tecla(vk, 0, 2) for vk in reversed(vks)])   # 2 = KEYUP

def escribir_texto_windows(texto, enter=False):
    """system.text: escribe el texto como Unicode (KEYEVENTF_UNICODE) y, si el perfil lo pide, Enter."""
    if os.name != 'nt': return False
    enviar, tecla, _ = _input()
    ev = [tecla(0, ord(ch) & 0xFFFF, f) for ch in str(texto) for f in (4, 6)]
    return (not ev or enviar(ev)) and (not enter or enviar_teclas_windows([0x0D]))

def mover_raton_windows():
    """Movimiento de raton nulo: reinicia el contador de inactividad de Windows sin mover el puntero."""
    if os.name != 'nt': return False
    enviar, _, raton = _input()
    return enviar([raton()])

def partir_comando(path):
    """'"C:\\x\\pythonw.exe" "C:\\y\\previos.py" --saltar 12' -> lista sin comillas (sin shell)."""
    try: partes = shlex.split(str(path), posix=False)
    except ValueError: partes = str(path).split()
    return [p[1:-1] if len(p) >= 2 and p[0] == p[-1] == '"' else p for p in partes]

# ------------------------------------------------------------------ ejecutor de la cola
class Ejecutor:
    """Ejecuta una orden de la cola sobre la tecla (col, fila) de la vista que ve el gemelo.
    Todo lo que toca el sistema es inyectable (tests en macOS sin Windows)."""
    def __init__(self, fisica, vista=None, log=lambda m: None, secretos=lambda: (), reloj=time.time,
                 abrir_url=urllib.request.urlopen, startfile=None, popen=subprocess.Popen,
                 teclas=enviar_teclas_windows, texto=escribir_texto_windows, raton=mover_raton_windows,
                 reposo=lambda: None, secreto_web=secreto_4751, perfiles=None, dir_previos=None, esperar=time.sleep,
                 vivas=None):
        # fisica() -> (perfil_dir, manifest, pageId, page_dir, pages[]) de la pagina fisica actual
        self.fisica, self.vista, self.log, self.secretos, self.reloj = fisica, vista or Vista(), log, secretos, reloj
        self.abrir_url, self.popen = abrir_url, popen
        self.startfile = startfile or getattr(os, 'startfile', None)
        self.teclas, self.texto, self.raton, self.reposo = teclas, texto, raton, reposo
        self.secreto_web, self.perfiles, self.esperar = secreto_web, perfiles, esperar
        self.dir_previos = dir_previos or os.path.dirname(os.path.abspath(__file__))
        self.vivas = vivas or (lambda: leer_vivas(defecto_dir=self.dir_previos))
        self.desfase_ms = 0   # reloj del servidor - reloj local (cabecera Date de /api/cola)

    # --- vista que ve el gemelo
    def marco(self):
        v = self.vista.actual()
        d, man, pid, pd, pages = self.fisica()
        if v: return v, d, man
        return {'pageId': pid, 'dir': pd, 'pages': pages, 'virtual': False}, d, man

    # --- entrada principal
    def ejecutar(self, orden):
        try:
            estado, detalle = self._ejecutar(orden)
        except Exception as e:
            estado, detalle = 'failed', 'error: %s' % type(e).__name__ + (': ' + str(e) if str(e) else '')
        detalle = limpia(detalle, 160, self.secretos())
        self.log('orden %s %s -> %s %s' % (limpia(orden.get('id'), 40), limpia(orden.get('accion'), 12), estado, detalle))
        return {'id': str(orden.get('id') or ''), 'estado': estado, 'detalle': detalle}

    def _ejecutar(self, o):
        ahora_ms = int(self.reloj() * 1000) + self.desfase_ms
        ts = int(o.get('ts') or 0)
        if not ts or ahora_ms - ts > CADUCA_MS: return 'failed', 'caducada'
        accion = o.get('accion') or 'pulsar'
        if accion == 'despertar': return self.despertar()
        if accion == 'volver':
            if self.vista.volver():
                v = self.vista.actual()
                return 'executed', 'carpeta virtual: ' + (v['nombre'] if v else 'pagina fisica')
            return 'failed', 'sin_carpeta_virtual'
        if accion not in ('pulsar', 'carpeta'): return 'failed', 'accion_desconocida'
        try: col, fila = int(o.get('col')), int(o.get('fila'))
        except (TypeError, ValueError): return 'failed', 'posicion'
        if not (0 <= col < COLS and 0 <= fila < ROWS): return 'failed', 'posicion'
        m, d, man = self.marco()
        if o.get('pagina') and str(o['pagina']).lower() != str(m.get('pageId') or '').lower():
            return 'failed', 'pagina_cambiada'
        if not m.get('dir'): return 'failed', 'sin_pagina'
        acciones, _ = leer_acciones(m['dir'])
        a = acciones.get('%d,%d' % (col, fila))
        if not a: return 'failed', 'tecla_vacia'
        cat, local = categoria(a)
        if accion == 'carpeta' and cat not in ('carpeta', 'volver', 'pagina'): return 'failed', 'no_es_carpeta'
        self.vista.tocar()
        if cat == 'carpeta': return self.abrir_carpeta(a, d)
        if cat == 'volver': return self._ejecutar(dict(o, accion='volver'))
        if cat == 'pagina': return self.cambiar_pagina(a, m, d, man)
        if cat == 'web': return self.web(a)
        if cat == 'previos': return self.previos(a, col, fila, m)
        if local and not o.get('confirmar'): return 'blocked', 'solo_local'
        if cat == 'abrir': return self.abrir(a)
        if cat == 'hotkey': return self.hotkey(a)
        return 'failed', 'tecla_no_soportada'

    # --- navegacion virtual
    def abrir_carpeta(self, a, d):
        pid, pd = carpeta_hija(d, a.get('Settings') or {}, self.perfiles)
        if not pd: return 'failed', 'carpeta_no_encontrada'
        _, nombre = leer_acciones(pd)
        st = (a.get('States') or [{}])[0] or {}
        nombre = nombre or recorta(st.get('Title'), 60) or recorta(a.get('Name'), 60) or 'Carpeta'
        self.vista.entrar({'pageId': pid, 'dir': pd, 'nombre': nombre, 'pages': [], 'virtual': True, 'folder': True})
        return 'executed', 'carpeta virtual: ' + nombre

    def cambiar_pagina(self, a, m, d, man):
        corto = str(a.get('UUID') or '')[len(PREFIJO):]
        pages = m.get('pages') or ([] if m.get('folder') else ((man.get('Pages') or {}).get('Pages') or []))
        if not pages: return 'failed', 'sin_paginas'
        try: i = [str(p).lower() for p in pages].index(str(m.get('pageId') or '').lower())
        except ValueError: i = 0
        if corto == 'page.next': j = (i + 1) % len(pages)
        elif corto == 'page.previous': j = (i - 1) % len(pages)
        elif corto == 'page.goto':
            s = a.get('Settings') or {}
            j = int(s.get('PageIndex', s.get('pageIndex', i)) or 0)
            j = j if 0 <= j < len(pages) else i
        else: return 'failed', 'tecla_no_soportada'
        pd = _dir_pagina(d, pages[j])
        if not pd: return 'failed', 'pagina_no_encontrada'
        _, nombre = leer_acciones(pd)
        marco = {'pageId': str(pages[j]).lower(), 'dir': pd, 'nombre': nombre or 'Página %d' % (j + 1), 'pages': pages,
                 'pageIndex': j, 'virtual': True, 'folder': bool(m.get('folder'))}
        self.vista.cambiar(marco)
        return 'executed', 'pagina virtual: ' + marco['nombre']

    # --- web (system.website)
    def web(self, a):
        s = a.get('Settings') or {}
        url = str(s.get('path') or s.get('url') or s.get('URL') or '').strip()
        if not url: return 'failed', 'web_sin_url'
        if not re.match(r'(?i)^https?://', url): url = 'http://' + url if '://' not in url else url
        puerto, host = puerto_de(url)
        if es_local(host) and puerto in PUERTOS_PROHIBIDOS: return 'blocked', 'puerto_protegido'
        navegador = s.get('openInBrowser')
        navegador = navegador is not False and str(navegador).lower() != 'false'   # Elgato: true por defecto
        if navegador:
            if not self.startfile: return 'failed', 'sin_navegador'
            self.startfile(url)   # el navegador no admite cabeceras: va la URL tal cual la guarda el perfil
            return 'executed', 'web abierta: ' + url_corta(url)
        st, via = pedir_web(url, self.abrir_url, self.secreto_web(), 8)
        return 'executed', 'web %s http %d (%s)' % (url_corta(url), st, via)

    # --- solo local
    def abrir(self, a):
        s = a.get('Settings') or {}
        ruta = str(s.get('path') or '').strip()
        if not ruta: return 'failed', 'abrir_sin_ruta'
        if any(p in ruta.lower() for p in PROHIBIDOS_ABRIR): return 'blocked', 'programa_protegido'
        partes = partir_comando(ruta)
        nombre = os.path.basename(partes[0]) if partes else '?'
        if len(partes) == 1 and self.startfile:
            self.startfile(partes[0])
        else:
            self.popen(partes, close_fds=True, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, **_sin_ventana())
        return 'executed', 'abierto: ' + recorta(nombre, 60)

    def hotkey(self, a):
        corto = str(a.get('UUID') or '')[len(PREFIJO):]
        s = a.get('Settings') or {}
        if corto == 'system.text':
            txt = s.get('pastedText') or s.get('text') or ''
            if not txt: return 'failed', 'texto_vacio'
            if self.texto(txt, bool(s.get('isSendingEnter'))): return 'executed', 'texto enviado'
            return 'failed', 'hotkey_no_soportada'
        hk = [h for h in (s.get('Hotkeys') or []) if isinstance(h, dict)]
        if corto == 'system.hotkeyswitch' and len(hk) >= 2:
            idx = int(a.get('State', 0) or 0); hk = [hk[min(idx, len(hk) - 1)]]
        combos = [c for c in (combo_de(h) for h in hk) if c]
        if not combos: return 'failed', 'hotkey_no_soportada'
        for c in combos:
            if not self.teclas(c): return 'failed', 'hotkey_no_soportada'
        return 'executed', 'hotkey enviada'

    # --- previos (plugin com.admira.previos o previos.py)
    def previos(self, a, col, fila, m):
        uuid = str(a.get('UUID') or '')
        if not uuid.startswith('com.admira.previos.'):   # system.open / multiaccion que lanza previos.py
            hijas = [a] if uuid.endswith('system.open') else _anidadas(a)
            for h in hijas: self._lanzar_previos(partir_comando((h.get('Settings') or {}).get('path') or ''))
            return 'executed', 'previos.py lanzado'
        r = ('failed', 'vista_virtual') if m.get('virtual') else self.pulsar_plugin(col, fila)
        if r[0] == 'reposo':
            dsp = self.despertar()
            if dsp[0] != 'executed': return 'failed', 'reposo: ' + dsp[1]
            r = self.pulsar_plugin(col, fila)
        if r[0] == 'executed' or r[0] == 'reposo': return r if r[0] == 'executed' else ('failed', 'reposo_persiste')
        if r[1].startswith(('plugin_no_disponible', 'tecla_no_habilitada', 'vista_virtual')):
            # Respaldo: lo mismo que lanzaria el plugin (previos.py con sus argumentos), sin pasar por 18742.
            v, pag, sel = self.vivas()
            args = argumentos_previos(a, v, pag, sel)
            if args:
                self._lanzar_previos([_python(), os.path.join(self.dir_previos, 'previos.py')] + args)
                return 'executed', 'previos.py ' + ' '.join(args)
        return r

    def _http_local(self, metodo, ruta, cuerpo=None):
        h = {'Host': '127.0.0.1:18742', 'User-Agent': 'admira-streamdeck-bridge'}
        datos = None
        if cuerpo is not None:
            datos = json.dumps(cuerpo).encode()
            h.update({'Origin': CONTROL_WEB, 'Content-Type': 'application/json'})   # control-web.js exige ambos exactos
        r = urllib.request.Request(CONTROL_WEB + ruta, data=datos, method=metodo, headers=h)
        try:
            with self.abrir_url(r, timeout=5) as x: return x.status, json.loads(x.read() or b'{}')
        except urllib.error.HTTPError as e:
            try: return e.code, json.loads(e.read() or b'{}')
            except Exception: return e.code, {}

    def pulsar_plugin(self, col, fila):
        """Pulsacion en proceso del plugin (control-web.js, solo 127.0.0.1 del propio 01). Devuelve (estado, detalle)
        con estado 'reposo' si el deck esta en reposo."""
        pos = '%d,%d' % (col, fila)
        try: st, est = self._http_local('GET', '/estado')
        except Exception as e: return 'failed', 'plugin_no_disponible: ' + type(e).__name__
        if st != 200: return 'failed', 'plugin_no_disponible: http %d' % st
        if est.get('reposo'): return 'reposo', 'reposo'
        if (est.get('terminator') or {}).get('abierta'): return 'failed', 'terminator_abierto'
        if pos not in (est.get('habilitadas') or []): return 'failed', 'tecla_no_habilitada'
        cuerpo = {'pos': pos, 'revision': est.get('revision')}
        if est.get('terminator') and est['terminator'].get('revision') is not None:
            cuerpo['revisionMando'] = est['terminator']['revision']
        st, r = self._http_local('POST', '/pulsar', cuerpo)
        if st == 202 and r.get('ok', True): return 'executed', 'previos pulsado' + (' (confirmar)' if r.get('confirmar') else '')
        err = str(r.get('error') or 'http %d' % st)
        if 'reposo' in err.lower(): return 'reposo', 'reposo'
        return 'failed', 'plugin: ' + err

    def _lanzar_previos(self, partes):
        """Solo previos.py de esta carpeta (o el de la ruta del perfil, si es previos.py) con sus argumentos."""
        i = next((k for k, p in enumerate(partes) if p.lower().endswith('previos.py')), -1)
        if i < 0: raise ValueError('no es previos.py')
        exe = partes[0] if i == 1 else _python()
        self.popen([exe, partes[i]] + partes[i + 1:], cwd=os.path.dirname(partes[i]) or self.dir_previos,
                   stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, close_fds=True, **_sin_ventana())

    # --- despertar
    def despertar(self):
        """Como el XL fisico: lo que saca del reposo es actividad del usuario. Sin acceso al hardware desde fuera,
        se manda un movimiento de raton nulo (SendInput) y se comprueba reposo.json / control-web."""
        antes = self.reposo()
        if antes is not None and antes != 'reposo': return 'executed', 'ya_activo'
        if not self.raton(): return 'failed', 'despertar_no_soportado'
        for _ in range(4):
            self.esperar(0.5)
            if self.reposo() != 'reposo': return 'executed', 'despertado'
        return 'failed', 'reposo_persiste'

def _sin_ventana():
    return {'creationflags': 0x08000000} if os.name == 'nt' else {}   # CREATE_NO_WINDOW

def _python():
    import sys
    exe = sys.executable or 'python'
    pyw = os.path.join(os.path.dirname(exe), 'pythonw.exe')
    return pyw if os.name == 'nt' and os.path.exists(pyw) else exe

# ------------------------------------------------------------------ cliente de la cola
def _peticion(url, clave, cuerpo=None):
    h = {'Authorization': 'Bearer ' + clave, 'User-Agent': 'admira-streamdeck-bridge', 'Accept': 'application/json'}
    datos = None
    if cuerpo is not None: datos = json.dumps(cuerpo).encode(); h['Content-Type'] = 'application/json'
    return urllib.request.Request(url, data=datos, method='POST' if cuerpo is not None else 'GET', headers=h)

def recoger(clave, abrir=urllib.request.urlopen):
    """(ordenes, desfase_ms) de GET /api/cola."""
    with abrir(_peticion(COLA, clave), timeout=8) as x:
        datos = json.loads(x.read() or b'{}')
        desfase = 0
        fecha = x.headers.get('Date') if getattr(x, 'headers', None) else None
        if fecha:
            try:
                from email.utils import parsedate_to_datetime
                desfase = int(parsedate_to_datetime(fecha).timestamp() * 1000 - time.time() * 1000)
                if abs(desfase) < 1500: desfase = 0   # la cabecera Date va en segundos: solo corrige relojes muy desviados
            except Exception: desfase = 0
    ordenes = datos.get('ordenes') if isinstance(datos, dict) and datos.get('ok') else []
    return [o for o in (ordenes or []) if isinstance(o, dict) and o.get('id')], desfase

def acusar(clave, acuse, abrir=urllib.request.urlopen):
    with abrir(_peticion(ACK, clave, acuse), timeout=8) as x: return x.status

def bucle_cola(clave, ejecutor, log, parar=None, intervalo=1.0, abrir=urllib.request.urlopen):
    """Hilo del puente: cada ~1 s recoge la cola, ejecuta y acusa. Errores de red: espera y reintenta."""
    parar = parar or threading.Event(); fallos = 0
    while not parar.is_set():
        try:
            ordenes, desfase = recoger(clave(), abrir)
            ejecutor.desfase_ms = desfase
            for o in ordenes:
                acuse = ejecutor.ejecutar(o)
                try: acusar(clave(), acuse, abrir)
                except Exception as e: log('ack %s' % limpia(e, 120))
            fallos = 0
        except Exception as e:
            fallos += 1
            if fallos in (1, 10) or fallos % 300 == 0: log('cola %s (x%d)' % (limpia(e, 120), fallos))
        parar.wait(intervalo if fallos < 5 else min(15, intervalo * fallos))
