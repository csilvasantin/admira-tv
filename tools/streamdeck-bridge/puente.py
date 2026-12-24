# Puente EN VIVO Stream Deck XL (AdmiraNeXT01, antes METAHUMAN) -> admira.store/objeto/stream-deck
# Lee el perfil Elgato activo (ProfilesV3, Pages.Current), compone atlas 8x4 (1024x512) y lo sube.
# Desde el 6-nov-2026 pinta tambien los titulos de cada tecla (como hace el software Elgato) y manda
# la ficha de cada tecla (nombre de la accion, titulo, estados) para que el gemelo la ensene al pulsar.
# Clave: misma que los ventiladores (config.json nube.clave o ~/.admira_supercomputer_key). Nunca se imprime.
# Desde el 10-nov-2026 manda tambien la senal de REPOSO (salvapantallas con la playlist admira-tv-streamdeck):
# lee reposo.json junto a este fichero (lo escribe quien detecta el salvapantallas) y anade la pieza en emision.
# Sin reposo.json no manda nada nuevo. Contrato: admira.store admira-xp/docs/objeto-stream-deck.md (Senal de reposo).
# Parar: schtasks /End /TN AdmiraStreamDeckBridge  ·  desactivar: schtasks /Change /TN AdmiraStreamDeckBridge /DISABLE
# Desde el 23-dic-2026 (encargo #8378): publica SIEMPRE las 32 teclas de la vista (tambien en REPOSO) con categoria (a),
# «solo local» (l) y etiqueta de estado (e); resuelve la pagina con respaldo (Current -> Default -> primera) y ejecuta la
# cola de admira.store (gemelo virtual = mismas funciones que el XL fisico). Logica pura en puente_cola.py.
# El numero de serie ya no esta en el codigo: se lee de puente.json {"serial": "..."} o ADMIRA_SD_SERIAL (si no, no se manda).
import os, json, time, glob, base64, hashlib, io, urllib.request, sys, re, threading
try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:   # los tests de logica corren sin Pillow; en el 01 Pillow esta instalado
    Image = ImageDraw = ImageFont = None
import puente_cola as pc

API = 'https://www.admira.store/objeto/stream-deck/api/face'
CONFIG = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'puente.json')
WEB_DIR = os.path.join(os.environ.get('LOCALAPPDATA', ''), 'AdmiraStreamDeck')
COLS, ROWS, K = 8, 4, 128
KEY_PX = 96  # tamano real de la LCD del XL: las fuentes del perfil se escalan de 96 a 128
FAN_CFG = os.path.expanduser(r'~\admira-tv\tools\player-ventiladores\config.json')
PROFILES = os.path.join(os.environ.get('APPDATA', ''), 'Elgato', 'StreamDeck', 'ProfilesV3')
FONTS = os.path.join(os.environ.get('WINDIR', r'C:\Windows'), 'Fonts')
LOG = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'puente.log')
PREFIJO = 'com.elgato.streamdeck.'
REPOSO = os.environ.get('ADMIRA_SD_REPOSO') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'reposo.json')
PLAYLIST = 'https://admira.tv/api/playlist?screen=admira-tv-streamdeck'
POSTER = 'https://stock.admira.store/stock/%s/poster.jpg'

def log(m):
    with open(LOG, 'a', encoding='utf-8') as f: f.write(time.strftime('%Y-%m-%d %H:%M:%S ') + m + '\n')

def clave():
    try:
        c = json.load(open(FAN_CFG, encoding='utf-8-sig')).get('nube', {})
        if c.get('clave'): return c['clave'].strip()
        fich = c.get('claveFichero')
    except Exception: fich = None
    fich = os.path.expanduser((fich or '~/.admira_supercomputer_key').replace('~', '~', 1))
    return open(fich, encoding='utf-8').read().strip()

def jload(p): return json.load(open(p, encoding='utf-8-sig'))

def config():
    try: return jload(CONFIG)
    except Exception: return {}

def serial():
    """Serie del XL desde ADMIRA_SD_SERIAL o puente.json (privado: la nube lo guarda y no lo expone). None = no se manda."""
    v = (os.environ.get('ADMIRA_SD_SERIAL') or str(config().get('serial') or '')).strip()
    return v[:40] or None

def perfil():
    best = None
    for d in glob.glob(os.path.join(PROFILES, '*.sdProfile')):
        m = os.path.join(d, 'manifest.json')
        if not os.path.exists(m): continue
        try: man = jload(m)
        except Exception: continue
        dev = man.get('Device', {}) or {}
        score = (2 if 'FF088C93' in d.upper() else 0) + (1 if str(dev.get('Model','')).find('20GAT') >= 0 else 0)
        if best is None or score > best[0]: best = (score, d, man)
    if best is None: raise RuntimeError('sin perfiles Elgato en ProfilesV3')
    return best[1], best[2]

_fuente_pagina = {'v': None}
def pagina(d, man):
    """(pageId, dir). Respaldo si Pages.Current no resuelve: Pages.Default, la primera de Pages.Pages o cualquiera.
    Registra en el log cada cambio de respaldo (antes devolvia None y el puente publicaba keyCount 0)."""
    pid, pd, fuente = pc.resolver_pagina(d, man)
    if fuente != _fuente_pagina['v']:
        cur = (man.get('Pages') or {}).get('Current') or ''
        log('pagina: %s (Current=%s -> %s)' % (fuente or 'NINGUNA', cur[:40] or '-', pid[:40] if pid else '-'))
        _fuente_pagina['v'] = fuente
    return pid, pd

def fisica():
    """Para el ejecutor: (perfil_dir, manifest, pageId, page_dir, pages)."""
    d, man = perfil()
    pid, pd = pagina(d, man)
    return d, man, pid, pd, (man.get('Pages') or {}).get('Pages') or []

_fuentes = {}
def fuente(familia, estilo, px):
    """Fuente del titulo: la del perfil si existe en Windows; si no, Arial (negrita por defecto, como Elgato)."""
    estilo = (estilo or '').lower()
    negrita = 'regular' not in estilo and 'normal' not in estilo
    cursiva = 'italic' in estilo or 'cursiva' in estilo
    candidatos = []
    fam = re.sub(r'[^a-z0-9]', '', (familia or '').lower())
    if fam:
        candidatos += [fam + ('bi' if negrita and cursiva else 'bd' if negrita else 'i' if cursiva else '') + '.ttf', fam + '.ttf']
    candidatos += ['arial' + ('bi' if negrita and cursiva else 'bd' if negrita else 'i' if cursiva else '') + '.ttf', 'arialbd.ttf', 'arial.ttf']
    for c in candidatos:
        k = (c, px)
        if k in _fuentes: return _fuentes[k]
        p = os.path.join(FONTS, c)
        if os.path.exists(p):
            try:
                _fuentes[k] = ImageFont.truetype(p, px); return _fuentes[k]
            except Exception: pass
    return ImageFont.load_default()

def pintar_titulo(tile, st):
    """Pinta el titulo como el software Elgato: lineas (las vacias cuentan), alineacion, color, contorno."""
    titulo = st.get('Title')
    if not titulo or st.get('ShowTitle') is False or str(st.get('ShowTitle', '')).lower() == 'false': return
    lineas = str(titulo).replace('\r', '').replace('\t', ' ').split('\n')
    px = max(8, int(round(float(st.get('FontSize') or 12) * K / KEY_PX * 1.2)))
    f = fuente(st.get('FontFamily'), st.get('FontStyle'), px)
    color = st.get('TitleColor') or '#ffffff'
    grosor = max(0, min(4, int(round(float(st.get('OutlineThickness') or 2) * K / KEY_PX))))
    d = ImageDraw.Draw(tile)
    # Un título más ancho que la tecla (p. ej. «PortAventuraNext») encoge hasta caber, como hace Elgato.
    while px > 9:
        try: ancho = max(d.textlength(l, font=f) for l in lineas if l.strip())
        except Exception: break
        if ancho <= K - 8 - 2 * grosor: break
        px -= 1; f = fuente(st.get('FontFamily'), st.get('FontStyle'), px)
    alto = int(px * 1.15); bloque = alto * len(lineas); margen = 6
    al = str(st.get('TitleAlignment') or 'bottom').lower()
    y = margen if al == 'top' else (K - bloque) // 2 if al == 'middle' else K - margen - bloque
    for i, linea in enumerate(lineas):
        if not linea.strip(): continue
        try:
            d.text((K // 2, y + i * alto + alto // 2), linea, fill=color, font=f, anchor='mm',
                   stroke_width=grosor, stroke_fill='#000000')
        except Exception:
            d.text((K // 2, y + i * alto), linea, fill=color, font=f)
        if st.get('FontUnderline'):
            try:
                l, t, r, b = d.textbbox((K // 2, y + i * alto + alto // 2), linea, font=f, anchor='mm')
                d.line([(l, b + 1), (r, b + 1)], fill=color, width=max(1, px // 10))
            except Exception: pass

def recorta(s, n=80): return re.sub(r'\s+', ' ', str(s or '')).strip()[:n]

VISTA = pc.Vista()

def atlas():
    """Cara (PNG 8x4) + ficha de la vista que ve el gemelo: la pagina fisica o, tras abrir una carpeta desde el
    gemelo, la carpeta virtual (vista='virtual', caduca a los 60 s sin uso)."""
    d, man = perfil()
    pid_fis, pd_fis = pagina(d, man)
    paginas = (man.get('Pages') or {}).get('Pages') or []
    v = VISTA.actual()
    pid, pd = (v['pageId'], v['dir']) if v else (pid_fis, pd_fis)
    img = Image.new('RGB', (COLS * K, ROWS * K), (5, 7, 12))
    n = 0; acts = {}; nombre_pagina = ''; carpeta = bool(v and v.get('folder'))
    if pd:
        acts, nombre_pagina = pc.leer_acciones(pd)
        for pos, a in acts.items():
            col, row = [int(x) for x in pos.split(',')]
            st = a.get('States') or [{}]
            idx = min(int(a.get('State', 0) or 0), len(st) - 1) if st else 0
            s = st[idx] if st else {}
            if str(a.get('UUID') or '') == PREFIJO + 'profile.backtoparent': carpeta = True
            rel = s.get('Image') or ''
            p = os.path.join(pd, rel.replace('/', os.sep)) if rel else ''
            tile = Image.new('RGBA', (K, K), (0, 0, 0, 255))
            if p and os.path.exists(p):
                try:
                    tile.alpha_composite(Image.open(p).convert('RGBA').resize((K, K)))
                except Exception as e: log('img %s %s' % (pos, e))
            try: pintar_titulo(tile, s)
            except Exception as e: log('titulo %s %s' % (pos, e))
            img.paste(tile.convert('RGB'), (col * K, row * K)); n += 1
    if v: nombre_pagina = v.get('nombre') or nombre_pagina
    b = io.BytesIO(); img.save(b, 'PNG', optimize=True)
    lista = (v.get('pages') if v and v.get('pages') else paginas)
    idx = v.get('pageIndex', -1) if v else (paginas.index(pid) if pid in paginas else -1)
    meta = {'pageId': pid, 'pageName': nombre_pagina, 'profileName': recorta(man.get('Name'), 60),
            'pages': len(lista), 'pageIndex': idx, 'folder': carpeta, 'vista': 'virtual' if v else 'fisica',
            'keys': pc.fichas_32(acts)}
    return b.getvalue(), meta, n, {'pageId': pid_fis, 'dir': pd_fis, 'virtual': bool(v), 'acciones': acts if not v else None}

_playlist = {'at': 0, 'items': None, 'name': '', 'rev': None}
def playlist():
    """Playlist real de admira.tv (la misma que screensaver.py y el player). Cache 5 min; si falla, la ultima buena."""
    if _playlist['items'] is not None and time.time() - _playlist['at'] < 300: return _playlist
    try:
        r = urllib.request.Request(PLAYLIST, headers={'User-Agent': 'admira-streamdeck-bridge'})
        with urllib.request.urlopen(r, timeout=8) as x: d = json.load(x).get('draft') or {}
        items = [i for i in (d.get('items') or []) if i.get('assetType') == 'video']
        _playlist.update(at=time.time(), items=items, name=recorta(d.get('name'), 80), rev=d.get('rev'))
    except Exception as e:
        log('playlist %s' % str(e)[:120]); _playlist['at'] = time.time()
        if _playlist['items'] is None: _playlist['items'] = []
    return _playlist

def pieza_en(items, desde_ms, ahora_ms):
    """Pieza en emision: el GIF de screensaver.py encadena los videos a tiempo real y vuelve a empezar."""
    dur = [max(1, int(i.get('seconds') or 0)) for i in items]
    if not items or not desde_ms: return None
    t = ((ahora_ms - desde_ms) / 1000.0) % sum(dur); ini = 0
    for n, (it, d) in enumerate(zip(items, dur)):
        if t < ini + d:
            sid = recorta(it.get('stockId') or it.get('id'), 60)
            return {'id': sid, 'title': recorta(it.get('title'), 120), 'sub': recorta(it.get('sub'), 80), 'seconds': d,
                    'index': n, 'total': len(items), 'poster': POSTER % sid if sid else '', 'desde': int(ahora_ms - (t - ini) * 1000)}
        ini += d
    return None

def senal_reposo(ahora_ms=None):
    """Lee reposo.json ({"estado":"reposo"|"activo","desde":ms[,"fuente","pieza"]}). None = no hay senal."""
    if not os.path.exists(REPOSO): return None
    ahora_ms = ahora_ms or int(time.time() * 1000)
    try: r = jload(REPOSO)
    except Exception as e: log('reposo.json %s' % str(e)[:120]); return None
    if not isinstance(r, dict) or r.get('estado') not in ('reposo', 'activo'): return None
    desde = int(r.get('desde') or 0) or int(os.path.getmtime(REPOSO) * 1000)
    s = {'estado': r['estado'], 'desde': desde, 'ts': ahora_ms, 'fuente': recorta(r.get('fuente') or 'reposo.json', 40)}
    if r['estado'] == 'reposo':
        pl = playlist(); items = pl['items'] or []
        s['playlist'] = {'screen': 'admira-tv-streamdeck', 'name': pl['name'] or 'admira.tv StreamDeck', 'rev': pl['rev'], 'total': len(items)}
        s['pieza'] = r['pieza'] if isinstance(r.get('pieza'), dict) else pieza_en(items, desde, ahora_ms)
    return s

def post(body, key):
    r = urllib.request.Request(API, data=json.dumps(body).encode(), method='POST',
        headers={'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json', 'User-Agent': 'admira-streamdeck-bridge'})
    with urllib.request.urlopen(r, timeout=10) as x: return x.status

def escribir_web(png, meta, rep, fis):
    """web-state.json + web-face.png en %LOCALAPPDATA%\\AdmiraStreamDeck para control-web.js del plugin (127.0.0.1:18742).
    Solo la pagina fisica (el plugin pulsa en el deck real). APAGADO por defecto (#8378): en el 01 ya hay un escritor local
    sin subir al repo; se enciende con puente.json {"webState": true} cuando se compruebe que este lo sustituye."""
    if not WEB_DIR or config().get('webState') is not True or not fis.get('dir'): return
    os.makedirs(WEB_DIR, exist_ok=True)
    ruta = os.path.join(WEB_DIR, 'web-state.json')
    if fis.get('virtual'):   # el gemelo mira una carpeta virtual: se mantiene viva la ultima ficha fisica
        try: est = pc.jload(ruta)
        except Exception: return
        est.update(actualizado=int(time.time() * 1000), reposo=(rep or {}).get('estado') == 'reposo')
        with open(ruta + '.tmp', 'w', encoding='utf-8') as f: json.dump(est, f, ensure_ascii=False)
        os.replace(ruta + '.tmp', ruta); return
    fh = hashlib.sha256(png).hexdigest()
    cara = os.path.join(WEB_DIR, 'web-face.png')
    try: actual = hashlib.sha256(open(cara, 'rb').read()).hexdigest()
    except OSError: actual = None
    if actual != fh:
        with open(cara + '.tmp', 'wb') as f: f.write(png)
        os.replace(cara + '.tmp', cara)
    vivas, pag, _ = pc.leer_vivas()
    acts = fis.get('acciones') or {}
    revision = hashlib.sha256((fh + json.dumps(meta['keys'], sort_keys=True) + str(pag)).encode()).hexdigest()[:16]
    est = pc.estado_web(acts, meta['keys'], fh, revision, (rep or {}).get('estado') == 'reposo', meta['pageName'],
                        vivas, pag, int(time.time() * 1000))
    with open(ruta + '.tmp', 'w', encoding='utf-8') as f: json.dump(est, f, ensure_ascii=False)
    os.replace(ruta + '.tmp', ruta)

def estado_reposo():
    """'reposo' | 'activo' | None, para despertar."""
    r = senal_reposo()
    return (r or {}).get('estado')

def arrancar_cola(key):
    """Hilo del ejecutor de la cola (gemelo -> admira.store -> este puente). Mismo Bearer que la cara."""
    eje = pc.Ejecutor(fisica, vista=VISTA, log=log, secretos=lambda: (key, pc.secreto_4751() or ''),
                      reposo=estado_reposo, perfiles=PROFILES, dir_previos=os.path.dirname(os.path.abspath(__file__)))
    t = threading.Thread(target=pc.bucle_cola, args=(lambda: key, eje, log), name='cola', daemon=True)
    t.start(); return t

def main():
    key = clave(); last = None; once = '--once' in sys.argv; ultimo_reposo = None
    if '--png' in sys.argv:  # prueba local: guarda el atlas y la ficha sin subir nada
        png, meta, n, _ = atlas(); salida = sys.argv[sys.argv.index('--png') + 1]
        open(salida, 'wb').write(png); open(salida + '.json', 'w', encoding='utf-8').write(json.dumps(meta, ensure_ascii=False, indent=1))
        print('atlas %d teclas -> %s' % (n, salida)); return
    log('arranque')
    if not once and '--sin-cola' not in sys.argv: arrancar_cola(key)
    sn = serial()
    while True:
        try:
            png, meta, n, fis = atlas()
            h = hashlib.sha256(png + json.dumps(meta, sort_keys=True).encode()).hexdigest()
            body = {'at': int(time.time() * 1000), 'pageId': meta['pageId'], 'keyCount': n}
            if sn: body['serial'] = sn
            # Las 32 teclas y la vista viajan SIEMPRE (tambien en reposo); el PNG solo cuando cambia.
            body.update(meta)
            if h != last: body['facePngBase64'] = base64.b64encode(png).decode()
            rep = senal_reposo()
            if rep is not None: body['reposo'] = rep
            if (rep or {}).get('estado') != ultimo_reposo:
                ultimo_reposo = (rep or {}).get('estado'); log('reposo %s pieza=%s' % (ultimo_reposo, ((rep or {}).get('pieza') or {}).get('title')))
            try: escribir_web(png, meta, rep, fis)
            except Exception as e: log('web-state %s' % str(e)[:120])
            st = post(body, key)
            if h != last: log('cara nueva page=%s vista=%s teclas=%d bytes=%d http=%d' % (meta['pageId'], meta['vista'], n, len(png), st)); last = h
        except Exception as e:
            log('error %s' % pc.limpia(e, 200, (key,))); last = None
        if once: break
        time.sleep(2.5)

if __name__ == '__main__': main()
