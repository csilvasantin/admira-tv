# Previo EN VIVO de la pantalla de este AdmiraNeXT en su tecla del Stream Deck XL (Carlos t1319u, 11-dic-2026):
# «debajo del 01 el contenido que emite la pantalla 01, el 02 la pantalla del pc AdmiraNeXT02…».
#
#   pythonw previo_captura.py            residente (tarea oculta AdmiraPrevioCaptura, sin ventanas): cada 3 s captura
#                                        la ventana de SU player (PrintWindow: lo que pinta el player, sin nada encima),
#                                        la reduce a ~320 px en JPEG (6–15 KB) y la sube a admira.live con la cookie de
#                                        DISPOSITIVO de este PC (la llave local C:\ProgramData\AdmiraNeXT\dispositivo.key
#                                        solo viaja a admira.live/puerta/dispositivo en el cuerpo, nunca se imprime).
#   pythonw previo_captura.py --teclas   además (solo AdmiraNeXT01, donde está el deck): baja los previos de las 6
#                                        pantallas y compone las teclas 01–05 y 01V del carrusel (previos-vivos.json, que
#                                        lee el plugin com.admira.previos) con el número y el semáforo como borde.
#   python previo_captura.py --una       una vuelta y sale (diagnóstico; imprime el estado, nunca la llave).
#
# No toca el player (ni player.html, ni :8765, ni admira.exe, ni :4749, ni estado.json, ni ADmira.lnk): solo LEE su
# ventana. No pone nada encima de ninguna pantalla. Sin historial: cada fotograma pisa al anterior, en local y en la nube.
import os, sys, io, json, time, base64, hashlib, http.client, urllib.parse, ctypes, ctypes.wintypes as W

HOST = 'www.admira.live'
LLAVE = r'C:\ProgramData\AdmiraNeXT\dispositivo.key'
INTERVALO = 3.0
LADO = 320                 # lado mayor del previo subido
CALIDAD = 62
PANTALLAS = ('01', '02', '03', '04', '05', '01V')
AQUI = os.path.dirname(os.path.abspath(__file__))
DATOS = os.path.join(os.environ.get('LOCALAPPDATA') or AQUI, 'AdmiraPrevio')
LOG = os.path.join(DATOS, 'previo.log')
# Ventana del player de cada pantalla: (proceso, texto que debe contener el título o '' para cualquiera)
# En orden de preferencia: en algunos PC (p. ej. el 03) el player visible es admira.exe con la ventana «player».
PLAYERS = {'a': [('admira signage.exe', 'digital signage'), ('admira.exe', '=player')], '01V': [('admiravertical01b.exe', '')]}

def log(m):
    try:
        os.makedirs(DATOS, exist_ok=True)
        if os.path.exists(LOG) and os.path.getsize(LOG) > 300_000:   # sin basura: el log no pasa de ~300 KB
            os.replace(LOG, LOG + '.1')
        with open(LOG, 'a', encoding='utf-8') as f: f.write(time.strftime('%Y-%m-%d %H:%M:%S ') + m + '\n')
    except OSError: pass

def pc_de_equipo(nombre=None):
    n = (nombre or os.environ.get('COMPUTERNAME') or '').upper()
    return n[-2:] if n.startswith('ADMIRANEXT') and n[-2:] in ('01', '02', '03', '04', '05') else ''

def pantallas_de(pc):
    return [p for p in PANTALLAS if p[:2] == pc]

# ---------------------------------------------------------------- ventanas y captura (Win32, solo lectura)
if os.name == 'nt':
    u32, g32, k32 = ctypes.windll.user32, ctypes.windll.gdi32, ctypes.windll.kernel32
    try: ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception: pass

def _proceso(pid):
    h = k32.OpenProcess(0x1000, False, pid)
    if not h: return ''
    try:
        b = ctypes.create_unicode_buffer(260); n = W.DWORD(260)
        k32.QueryFullProcessImageNameW(h, 0, b, ctypes.byref(n)); return b.value.rsplit('\\', 1)[-1].lower()
    finally: k32.CloseHandle(h)

def ventanas():
    out = []
    @ctypes.WINFUNCTYPE(ctypes.c_bool, W.HWND, W.LPARAM)
    def cb(h, _):
        if not u32.IsWindowVisible(h): return True
        pid = W.DWORD(); u32.GetWindowThreadProcessId(h, ctypes.byref(pid))
        t = ctypes.create_unicode_buffer(256); u32.GetWindowTextW(h, t, 256)
        r = W.RECT(); u32.GetClientRect(h, ctypes.byref(r))
        out.append({'h': h, 'proc': _proceso(pid.value), 'titulo': t.value, 'w': r.right, 'hh': r.bottom, 'min': bool(u32.IsIconic(h))})
        return True
    u32.EnumWindows(cb, 0)
    return out

def elegir(lista, proc, texto):
    """La ventana del player: la del proceso (y título) con más área. None si no hay proceso; 'min' si está minimizada.
    texto con '=' delante: el título debe ser exactamente ese texto."""
    exacto = texto.startswith('=')
    if exacto: texto = texto[1:]
    mias = [v for v in lista if v['proc'] == proc and (not texto or (v['titulo'].strip().lower() == texto if exacto else texto in v['titulo'].lower()))]
    if not mias: return None
    vivas = [v for v in mias if not v['min'] and v['w'] >= 200 and v['hh'] >= 200]
    if vivas: return max(vivas, key=lambda v: v['w'] * v['hh'])
    return 'min' if any(v['min'] for v in mias) else None

def tam_previo(w, h, lado=LADO):
    if w <= 0 or h <= 0: return (0, 0)
    f = min(1.0, lado / float(max(w, h)))
    return (max(1, int(round(w * f))), max(1, int(round(h * f))))

class BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [('biSize', W.DWORD), ('biWidth', W.LONG), ('biHeight', W.LONG), ('biPlanes', W.WORD), ('biBitCount', W.WORD),
                ('biCompression', W.DWORD), ('biSizeImage', W.DWORD), ('biXPelsPerMeter', W.LONG), ('biYPelsPerMeter', W.LONG),
                ('biClrUsed', W.DWORD), ('biClrImportant', W.DWORD)]

def capturar(v):
    """PrintWindow(PW_CLIENTONLY|PW_RENDERFULLCONTENT) de la ventana del player, reducida en GDI (HALFTONE). Devuelve PIL.Image."""
    from PIL import Image
    w, h = v['w'], v['hh']; tw, th = tam_previo(w, h)
    pantalla = u32.GetDC(None)
    dc_g, dc_p = g32.CreateCompatibleDC(pantalla), g32.CreateCompatibleDC(pantalla)
    bm_g, bm_p = g32.CreateCompatibleBitmap(pantalla, w, h), g32.CreateCompatibleBitmap(pantalla, tw, th)
    try:
        g32.SelectObject(dc_g, bm_g); g32.SelectObject(dc_p, bm_p)
        if not u32.PrintWindow(v['h'], dc_g, 3): return None
        g32.SetStretchBltMode(dc_p, 4); g32.SetBrushOrgEx(dc_p, 0, 0, None)
        g32.StretchBlt(dc_p, 0, 0, tw, th, dc_g, 0, 0, w, h, 0x00CC0020)
        bi = BITMAPINFOHEADER(ctypes.sizeof(BITMAPINFOHEADER), tw, -th, 1, 32, 0, 0, 0, 0, 0, 0)
        buf = ctypes.create_string_buffer(tw * th * 4)
        if not g32.GetDIBits(dc_p, bm_p, 0, th, buf, ctypes.byref(bi), 0): return None
        return Image.frombuffer('RGB', (tw, th), buf.raw, 'raw', 'BGRX', 0, 1)
    finally:
        g32.DeleteObject(bm_g); g32.DeleteObject(bm_p); g32.DeleteDC(dc_g); g32.DeleteDC(dc_p); u32.ReleaseDC(None, pantalla)

def jpeg(im):
    b = io.BytesIO(); im.save(b, 'JPEG', quality=CALIDAD, optimize=True); return b.getvalue()

def negra(im):
    """PrintWindow que no devuelve nada útil (todo negro): no se manda como «en vivo»."""
    ex = im.convert('L').getextrema(); return ex[1] < 8

def leer_pantalla(pid_pantalla, lista):
    v = None
    for proc, texto in PLAYERS['01V'] if pid_pantalla == '01V' else PLAYERS['a']:
        c = elegir(lista, proc, texto)
        if isinstance(c, dict): v = c; break          # ventana visible de este player
        if c == 'min' and v is None: v = 'min'
    if v is None: return {'estado': 'sin_player'}, None
    if v == 'min': return {'estado': 'minimizado'}, None
    try: im = capturar(v)
    except ImportError: return {'estado': 'sin_captura', 'titulo': 'falta Pillow'}, None
    except Exception as e:
        log('captura %s: %s' % (pid_pantalla, str(e)[:120])); return {'estado': 'sin_captura'}, None
    if im is None or negra(im): return {'estado': 'sin_captura', 'w': v['w'], 'h': v['hh']}, None
    return {'estado': 'vivo', 'w': v['w'], 'h': v['hh']}, im

# ---------------------------------------------------------------- admira.live con la cookie de dispositivo
class Sesion:
    def __init__(self, pc):
        self.pc, self.cookie, self.cuando = pc, '', 0

    def entrar(self):
        try: k = open(LLAVE, encoding='utf-8-sig').read().strip()
        except OSError as e: raise RuntimeError('sin llave de dispositivo') from e
        cuerpo = urllib.parse.urlencode({'pc': self.pc, 'k': k, 'a': '/windows95/'})
        c = http.client.HTTPSConnection(HOST, timeout=15)
        try:
            c.request('POST', '/puerta/dispositivo', cuerpo, {'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'admira-previo'})
            r = c.getresponse(); r.read()
            galleta = r.getheader('Set-Cookie') or ''
        finally: c.close()
        if r.status not in (302, 303) or '=' not in galleta: raise RuntimeError('puerta %d' % r.status)
        self.cookie, self.cuando = galleta.split(';', 1)[0], time.time()
        log('sesión de dispositivo %s renovada' % self.pc)

    def pedir(self, metodo, ruta, cuerpo=None, cab=None, reintento=True):
        if not self.cookie or time.time() - self.cuando > 6 * 3600: self.entrar()
        h = {'Cookie': self.cookie, 'User-Agent': 'admira-previo', 'Accept': '*/*'}
        if cuerpo is not None: h['Content-Type'] = 'application/json'
        h.update(cab or {})
        c = http.client.HTTPSConnection(HOST, timeout=10)
        try:
            c.request(metodo, ruta, cuerpo, h); r = c.getresponse(); datos = r.read()
            if r.status == 401 and reintento:
                self.cookie = ''; return self.pedir(metodo, ruta, cuerpo, cab, False)
            return r.status, {k.lower(): v for k, v in r.getheaders()}, datos
        finally: c.close()

def subir(ses, pantalla, info, im):
    cuerpo = {'pantalla': pantalla, 'estado': info['estado'], 'at': int(time.time() * 1000),
              'w': info.get('w', 0), 'h': info.get('h', 0), 'titulo': info.get('titulo', '')}
    if im is not None: cuerpo['imagenB64'] = base64.b64encode(jpeg(im)).decode()
    st, _, d = ses.pedir('POST', '/api/win95/previo', json.dumps(cuerpo))
    return st

# ---------------------------------------------------------------- teclas del deck físico (solo el 01)
SEMAFORO = {'verde': (34, 197, 94), 'amarillo': (250, 204, 21), 'rojo': (239, 68, 68)}
TEXTO = {'vivo': 'EN VIVO', 'imagen_vieja': 'IMAGEN VIEJA', 'minimizado': 'MINIMIZADO', 'sin_player': 'SIN PLAYER',
         'sin_captura': 'SIN CAPTURA', 'fuera_de_linea': 'SIN SEÑAL', 'sin_dato': 'SIN SEÑAL'}
PX = 144

def _fuente(px):
    from PIL import ImageFont
    for f in [os.path.join(os.environ.get('WINDIR', r'C:\Windows'), 'Fonts', 'arialbd.ttf'), '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']:
        if os.path.exists(f):
            try: return ImageFont.truetype(f, px)
            except Exception: pass
    return ImageFont.load_default()

def segundos(ms):
    if ms is None: return ''
    return '%d s' % round(ms / 1000) if ms < 60000 else '%d min' % round(ms / 60000)

def tecla_previo(etiqueta, resumen, imagen=None, marcado=False):
    """Tecla 144×144: borde del semáforo, número arriba (amarillo si EMITE, como siempre), previo en el centro y estado abajo.
    Sin imagen viva no hay foto: nunca una imagen congelada pasa por «en vivo»."""
    from PIL import Image, ImageDraw
    r = resumen or {}
    luz = SEMAFORO.get(r.get('semaforo'), SEMAFORO['rojo'])
    im = Image.new('RGB', (PX, PX), luz); d = ImageDraw.Draw(im)
    d.rectangle([6, 6, PX - 7, PX - 7], fill=(12, 14, 22))
    vivo = r.get('estado') == 'vivo' and imagen is not None
    if vivo:
        foto = imagen.convert('RGB'); aw, ah = 132, 84
        if foto.width / foto.height > 2.0:      # ultrapanorámica: centro 2:1 (si no, queda una tira de 30 px)
            nw = int(foto.height * 2.0); x = (foto.width - nw) // 2; foto = foto.crop((x, 0, x + nw, foto.height))
        foto.thumbnail((aw, ah))
        im.paste(foto, ((PX - foto.width) // 2, 32 + (ah - foto.height) // 2))
    else:
        txt = TEXTO.get(r.get('estado'), 'SIN SEÑAL')
        f = _fuente(16)
        for i, parte in enumerate(txt.split(' ')):
            d.text((PX // 2, 64 + i * 20), parte, fill=luz, font=f, anchor='mm')
    banda = (255, 196, 40) if marcado else (28, 32, 46)
    d.rectangle([6, 6, PX - 7, 30], fill=banda)
    tinta = (16, 19, 28) if marcado else (235, 238, 245)
    d.text((12, 18), etiqueta, fill=tinta, font=_fuente(20), anchor='lm')
    d.text((PX - 12, 18), 'EMITE' if marcado else 'no emite', fill=tinta, font=_fuente(12), anchor='rm')
    edad = r.get('edadImagenMs') if r.get('estado') in ('vivo', 'imagen_vieja') else r.get('edadMs')
    pie = (TEXTO.get(r.get('estado'), 'SIN SEÑAL') + ' · ' + segundos(edad)).strip(' ·')
    d.rectangle([6, 117, PX - 7, PX - 7], fill=(0, 0, 0))
    d.text((PX // 2, 128), pie, fill=luz, font=_fuente(13), anchor='mm')
    return im

def componer_teclas(ses, bridge_dir, cache):
    """Baja el estado (y las imágenes que cambian) y escribe previos-vivos.json + PNGs para el plugin. Devuelve cuántas cambian."""
    st, _, d = ses.pedir('GET', '/api/win95/previo')
    if st != 200: raise RuntimeError('estado %d' % st)
    estado = json.loads(d.decode('utf-8')).get('pantallas') or {}
    try: sel = json.load(open(os.path.join(bridge_dir, 'seleccion.json'), encoding='utf-8-sig'))
    except (OSError, ValueError): sel = {}
    from PIL import Image
    carpeta = os.path.join(bridge_dir, 'vivas'); os.makedirs(carpeta, exist_ok=True)
    mapa, cambios = {}, 0
    for p in PANTALLAS:
        r = estado.get(p) or {}
        img = None
        if r.get('estado') == 'vivo' and r.get('hash'):
            if cache.get(p, {}).get('hash') != r['hash']:
                s2, _, jpg = ses.pedir('GET', '/api/win95/previo?p=' + p)
                if s2 == 200: cache[p] = {'hash': r['hash'], 'im': Image.open(io.BytesIO(jpg)).convert('RGB')}
            img = (cache.get(p) or {}).get('im') if cache.get(p, {}).get('hash') == r['hash'] else None
        firma = json.dumps([r.get('estado'), r.get('hash'), segundos(r.get('edadImagenMs') if img else r.get('edadMs')), bool(sel.get(p))])
        entrada = {}
        for marcado in (False, True):
            nombre = 'previo-%s-%d.png' % (p, int(marcado))
            ruta = os.path.join(carpeta, nombre)
            if cache.get('firma-' + p) != firma or not os.path.exists(ruta):
                tmp = ruta + '.tmp'; tecla_previo(p, r, img, marcado).save(tmp, 'PNG'); os.replace(tmp, ruta)
            entrada['on' if marcado else 'off'] = 'vivas/' + nombre
        if cache.get('firma-' + p) != firma: cambios += 1; cache['firma-' + p] = firma
        entrada.update({'estado': r.get('estado') or 'sin_dato', 'semaforo': r.get('semaforo') or 'rojo', 'rev': firma and hashlib.sha1(firma.encode()).hexdigest()[:10]})
        mapa[p] = entrada
    if cambios or time.time() - cache.get('escrito', 0) > 5:   # latido: el plugin descarta previos de más de 20 s
        cache['escrito'] = time.time()
        ruta = os.path.join(bridge_dir, 'previos-vivos.json'); tmp = ruta + '.tmp'
        open(tmp, 'w', encoding='utf-8').write(json.dumps({'cuando': int(time.time() * 1000), 'pantallas': mapa}))
        os.replace(tmp, ruta)
    return cambios

def cara_con_previos(salida, bridge_dir=AQUI):
    """Comprobación (solo local, nunca se sube): la cara del puente (web-face.png, 8×4 de 128 px) con las teclas de previo
    que está pintando el plugin en el deck, en sus posiciones reales (ficha web-state.json: acción previos.destino + título)."""
    from PIL import Image
    base = os.path.join(os.environ.get('LOCALAPPDATA', ''), 'AdmiraStreamDeck')
    estado = json.load(open(os.path.join(base, 'web-state.json'), encoding='utf-8-sig'))
    cara = Image.open(os.path.join(base, 'web-face.png')).convert('RGB')
    mapa = (json.load(open(os.path.join(bridge_dir, 'previos-vivos.json'), encoding='utf-8')).get('pantallas') or {})
    try: sel = json.load(open(os.path.join(bridge_dir, 'seleccion.json'), encoding='utf-8-sig'))
    except (OSError, ValueError): sel = {}
    puestas = []
    for pos, k in (estado.get('keys') or {}).items():
        t = str(k.get('t') or '').strip()
        if not str(k.get('u') or '').endswith('previos.destino') or t not in mapa: continue
        col, fila = [int(x) for x in pos.split(',')]
        tecla = Image.open(os.path.join(bridge_dir, mapa[t]['on' if sel.get(t) else 'off'])).convert('RGB').resize((128, 128))
        cara.paste(tecla, (col * 128, fila * 128)); puestas.append(t)
    cara.save(salida)
    return {'reposo': bool(estado.get('reposo')), 'teclas': puestas, 'salida': salida}

# ---------------------------------------------------------------- bucle
def una_vuelta(ses, pc, mias, teclas, bridge_dir, cache):
    lista = ventanas(); salida = {}
    for p in mias:
        info, im = leer_pantalla(p, lista)
        try: salida[p] = (info['estado'], subir(ses, p, info, im))
        except Exception as e: salida[p] = (info['estado'], 'error ' + str(e)[:60])
    if teclas:
        try: salida['teclas'] = componer_teclas(ses, bridge_dir, cache)
        except Exception as e: salida['teclas'] = 'error ' + str(e)[:80]
    return salida

def unico():
    h = k32.CreateMutexW(None, False, 'Local\\AdmiraPrevioCaptura')
    return h and k32.GetLastError() != 183

def main():
    pc = pc_de_equipo()
    if not pc: print('Este PC no es un AdmiraNeXT01–05'); return 2
    teclas = '--teclas' in sys.argv
    if teclas and pc != '01': teclas = False
    mias, ses, cache = pantallas_de(pc), Sesion(pc), {}
    if '--cara' in sys.argv:
        print(json.dumps(cara_con_previos(sys.argv[sys.argv.index('--cara') + 1]), ensure_ascii=False)); return 0
    if '--una' in sys.argv:
        print(json.dumps(una_vuelta(ses, pc, mias, teclas, AQUI, cache), ensure_ascii=False)); return 0
    if not unico(): return 0
    log('arranque previo %s · pantallas %s · teclas %s' % (pc, ','.join(mias), teclas))
    ultimo, fallos = None, 0
    while True:
        t0 = time.time()
        try:
            s = una_vuelta(ses, pc, mias, teclas, AQUI, cache)
            resumen = json.dumps({k: (v[0] if isinstance(v, tuple) else v) for k, v in s.items()}, ensure_ascii=False)
            if resumen != ultimo: log('estado ' + json.dumps(s, ensure_ascii=False)); ultimo = resumen
            fallos = 0
        except Exception as e:
            fallos += 1; log('vuelta: %s' % str(e)[:160])
        time.sleep(max(0.5, INTERVALO * (1 if fallos < 5 else 4) - (time.time() - t0)))

if __name__ == '__main__':
    sys.exit(main() or 0)
