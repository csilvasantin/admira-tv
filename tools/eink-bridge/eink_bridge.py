#!/usr/bin/env python3
"""Puente Admira ↔ SY11-ab en el Mac Studio (17-nov-2026, r13 23-nov-2026 t1378u). Player de tinta electrónica «eink-sy11-ab» de admira.tv:
   · escucha la cola /locations/cmd (content-<N> · play<N> · loop<N> · content-clear · refresh · standby/resume · follow) con acuse;
   · convierte la pieza del Stock a 480×800 BWRY (eink_encode.py) y la manda a la pantalla por BLE a través de la app
     AdmiraEinkBridge (trabajos JSON en ~/.admira-eink/jobs, que es la única que toca Bluetooth);
   · en follow iphone-galleon (por defecto desde r13) pinta el previo del elemento en antena de la playlist
     iphone-pro-max según el espejo /api/wall (modo sync, reloj del servidor) y solo repinta al cambiar de pieza;
   · late en /signage/now con device.eink. Sin secretos: no usa ninguna clave."""
import json, os, sys, time, re, shutil, subprocess, urllib.request, urllib.parse
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from eink_encode import encode

HOME = os.path.expanduser('~/.admira-eink'); JOBS = os.path.join(HOME, 'jobs'); STATE = os.path.join(HOME, 'state.json'); LOG = os.path.join(HOME, 'bridge.log')
SCREEN = os.environ.get('ADMIRA_EINK_SCREEN', 'eink-sy11-ab'); MAC = os.environ.get('ADMIRA_EINK_MAC', 'FFFFFF10B4B6')
VERSION = 'eink-bridge v.30.12.2026.r15.1 (MacStudio)'
GALLEON_STATUS = os.path.expanduser('~/.admira-galleon/status.json'); MACHINE = 'MacStudio'
CMD_HOSTS = ['https://api.admira.store/locations/cmd', 'https://brain.digitalavatar.ai/locations/cmd']
NOW_API = 'https://api.admira.store/signage/now'; STOCK = 'https://api.admira.store/stock/list?limit=300'; INDICE = 'https://stock.admira.store/stock/index.json'
WALL_API = 'https://admira.tv/api/wall?group=iphone-galleon'
PLAYLIST_API = 'https://admira.tv/api/playlist?screen=iphone-pro-max'
PLAYOUT_API = 'https://admira.tv/api/playout?screen=iphone-pro-max'
MIRROR_GROUP = 'iphone-galleon'
MIRROR_PLAYLIST = 'iphone-pro-max'
FUENTE_PANTALLA = os.environ.get('ADMIRA_EINK_FUENTE', 'fold-carlos-pruebas')  # r14 13-dic-2026: la tinta sigue al Fold; con ADMIRA_EINK_FUENTE='' vuelve al espejo iPhone-Galleon (r13)
FUENTE_ROTULO = 'EN EL FOLD'
ADMIRITO_API = os.environ.get('ADMIRA_EINK_ADMIRITO_API', 'https://admira.tv/api/admirito-eink/current')
ADMIRITO_MIN_INTERVAL = int(os.environ.get('ADMIRA_EINK_ADMIRITO_INTERVAL', '90'))
_admirito_last_try = 0
POSTER = 'https://stock.admira.store/stock/%s/poster.jpg'
PALETTE = ['black', 'white', 'red', 'yellow']
cmd_host = 0

def log(s):
    line = datetime.now().isoformat(timespec='seconds') + ' ' + s
    print(line, flush=True)
    with open(LOG, 'a') as f: f.write(line + '\n')

def http(url, body=None, timeout=15):
    req = urllib.request.Request(url, data=json.dumps(body).encode() if body is not None else None, headers={'Content-Type': 'application/json', 'User-Agent': 'AdmiraEinkBridge/2.0 (+admira.tv player eink; MacStudio)'})
    with urllib.request.urlopen(req, timeout=timeout) as r: return json.loads(r.read() or b'null')

state = {'follow': 'corsair-galleon-100', 'followId': None, 'actual': None, 'paused': False, 'last': {'at': None, 'status': '', 'error': ''}, 'sends': 0, 'firmware': '', 'since': 0, 'init': False}
try: state.update(json.load(open(STATE)))
except Exception: pass
def save(): json.dump(state, open(STATE, 'w'))

def info_packet():
    import hashlib
    g = bytes(b ^ 0x4D for b in bytes.fromhex(MAC)) + bytes([1, 1, 1, 1])
    return bytes([0x81, 0x00, 0x04, 1, 1, 1, 1]) + hashlib.sha256(g).digest()[:4] + bytes([0, 0])

def pack12k(binp, out):
    """Formato de la SY11-ab (AI Cast Assistant, «ratio 01»): 108 000 bytes con la franja central de 12 000 duplicada,
    en trozos de 200 bytes + 1 byte de suma (mod 256). Con 96 000 bytes la pantalla nunca termina."""
    data = open(binp, 'rb').read(); half = len(data) // 2
    buf = bytearray(108000); buf[0:48000] = data[0:half]; buf[48000:60000] = data[half - 6000:half + 6000]; buf[60000:108000] = data[half:]
    o = bytearray()
    for i in range(0, len(buf), 200): c = bytes(buf[i:i + 200]); o += c + bytes([sum(c) & 0xFF])
    open(out, 'wb').write(o)

def run_job(spec, timeout=300):
    """Deja un trabajo a AdmiraEinkBridge y espera su registro. Devuelve (ok, texto del registro)."""
    name = datetime.now().strftime('%Y%m%d-%H%M%S-%f')
    for f in os.listdir(JOBS):
        if f.endswith('.done') or f.endswith('.log'): os.remove(os.path.join(JOBS, f))
    with open(os.path.join(JOBS, name + '.json'), 'w') as f: json.dump(spec, f)
    t0 = time.time(); logp = os.path.join(JOBS, name + '.log')
    while time.time() - t0 < timeout:
        if os.path.exists(os.path.join(JOBS, name + '.done')):
            text = open(logp).read() if os.path.exists(logp) else ''
            corte = 'desconectada' in text and '→ paso' in text and 'pasos completos' not in text  # cortó a mitad: el puente se queda colgado
            if corte or ('notificaciones activas' in text and '→ paso' not in text):
                # El puente se quedó colgado en un envío anterior (la pantalla cortó a mitad) y ya no ejecuta pasos.
                log('AdmiraEinkBridge %s: lo reinicio' % ('cortado a mitad de envío' if corte else 'colgado (conecta pero no ejecuta pasos)'))
                subprocess.run(['launchctl', 'kickstart', '-k', 'gui/%d/tv.admira.eink.ble' % os.getuid()], capture_output=True)
                time.sleep(5)
            return ('enviados' in text and 'llegó' in text), text
        time.sleep(1)
    return False, 'sin respuesta de AdmiraEinkBridge en %d s (¿está en marcha?)' % timeout

def bridge_running():
    return subprocess.run(['pgrep', '-f', 'AdmiraEinkBridge.app'], capture_output=True).returncode == 0

def probe_info():
    """0x81: firmware y resolución (y comprueba que la pantalla está al alcance)."""
    ok, text = run_job({'steps': [{'write': info_packet().hex(), 'resp': True}, {'waitNotify': '11', 'timeout': 5}], 'tail': 1}, timeout=60)
    m = re.search(r'← (11[0-9a-f]+)', text)
    if not m: return None
    v = bytes.fromhex(m.group(1)); fw = v[4:12].decode('ascii', 'replace').strip('\x00')
    return {'firmware': fw, 'width': int.from_bytes(v[12:14], 'big'), 'height': int.from_bytes(v[14:16], 'big'), 'colorModel': v[16], 'package': v[19] if len(v) > 19 else 200}

def por_numero(num):
    for url in (STOCK, INDICE):
        try:
            d = http(url); items = d.get('items') if isinstance(d, dict) else d
            for it in items or []:
                if int(it.get('num') or -1) == num: return it
        except Exception as e: log('stock: ' + str(e))
    return None

# Adaptar a la resolución de la pantalla (r12, 18-nov-2026): antes encode() estiraba cualquier imagen a 480×800.
# Misma regla que admira.tv (assets/admira-eink.js · ajuste): «cover» llena y recorta centrado, «contain» la mete
# entera con bandas blancas, «auto» rellena si se pierde como mucho un 20 % de la imagen y si no la encaja.
MAX_RECORTE = 0.2
def modo_ajuste(sw, sh, dw, dh, modo='auto'):
    if modo in ('cover', 'contain'): return modo
    ra, rd = sw / float(sh), dw / float(dh)
    return 'cover' if 1 - min(ra / rd, rd / ra) <= MAX_RECORTE + 1e-9 else 'contain'

def adapta(path, modo='auto', ancho=480, alto=800):
    from PIL import Image, ImageOps
    im = Image.open(path).convert('RGB')
    if im.size == (ancho, alto): return 'a medida'
    m = modo_ajuste(im.width, im.height, ancho, alto, modo)
    if m == 'cover': out = ImageOps.fit(im, (ancho, alto), Image.LANCZOS)
    else:
        out = Image.new('RGB', (ancho, alto), (255, 255, 255)); c = ImageOps.contain(im, (ancho, alto), Image.LANCZOS)
        out.paste(c, ((ancho - c.width) // 2, (alto - c.height) // 2))
    out.save(path, 'PNG'); return m

def enviar_imagen(src, titulo, modo='auto'):
    path = os.path.join(HOME, 'actual.img'); binp = os.path.join(HOME, 'actual.bin')
    if src.startswith('file://'): shutil.copyfile(src[7:], path)
    else:
        req = urllib.request.Request(src, headers={'User-Agent': 'AdmiraEinkBridge/2.0 (+admira.tv player eink; MacStudio)'})
        with urllib.request.urlopen(req, timeout=60) as r, open(path, 'wb') as f: f.write(r.read())
    log('ajuste %s → %s' % (modo, adapta(path, modo)))
    n, size = encode(path, binp, preview=os.path.join(HOME, 'actual-preview.png'))
    packed = os.path.join(HOME, 'actual-12k.bin'); pack12k(binp, packed)
    log('codificada «%s»: %d bytes → 540 trozos' % (titulo[:50], n))
    ok, text = run_job({'steps': [{'write': info_packet().hex(), 'resp': True}, {'waitNotify': '11', 'timeout': 6},
                                  {'bin': packed, 'chunk': 201, 'header': '8600', 'start': 1, 'resp': False, 'pace': 0.09}], 'tail': 8})
    tail = [l for l in text.strip().splitlines()][-3:]
    log('envío %s · %s' % ('ok' if ok else 'ERROR', ' | '.join(l[20:] for l in tail)))
    state['last'] = {'at': datetime.now().astimezone().isoformat(timespec='seconds'), 'status': 'ok' if ok else 'error', 'error': '' if ok else (tail[-1][20:] if tail else 'sin registro')}
    if ok: state['sends'] = state.get('sends', 0) + 1
    save(); return ok

# ── Seguir al Corsair Galleon (Carlos, 17-nov-2026): la tinta enseña el previo (póster del Stock) de la pieza que está en
# antena en el teclado. Si la pieza tiene versión vertical (etiqueta par-<id>) se usa su póster; si no, el de la horizontal.
# Un envío tarda ~1,5 min: si el teclado cambia antes, se salta a la última pieza (no se encola cada una).
_indice = {'at': 0, 'items': []}
def indice_stock():
    if time.time() - _indice['at'] > 60:
        try: d = http(INDICE, timeout=30); _indice['items'] = d if isinstance(d, list) else (d.get('items') or d.get('assets') or []); _indice['at'] = time.time()
        except Exception as e: log('índice: ' + str(e))
    return _indice['items']

def galleon_en_antena():
    try:
        d = json.load(open(GALLEON_STATUS)); oa = d.get('onAir') or {}
        if d.get('connected') and oa.get('id'): return oa
    except Exception: pass
    return None

def es_vertical(p):
    t = [str(x).lower() for x in (p.get('tags') or [])]
    return 'vertical' in t or 'portrait' in t or '9:16' in t

def previo_de(pid):
    items = indice_stock(); por_id = {str(p.get('id')): p for p in items}
    p = por_id.get(pid)
    if not p: return None, None
    if not es_vertical(p):
        pares = [str(t)[4:] for t in (p.get('tags') or []) if str(t).startswith('par-')]
        for q in items:
            qt = [str(t) for t in (q.get('tags') or [])]
            if es_vertical(q) and (str(q.get('id')) in pares or ('par-' + pid) in qt or any(('par-' + x) in qt for x in pares)):
                return p, q
    return p, p

def compone_previo(pieza, poster_src, salida, rotulo='EN EL CORSAIR'):
    """Póster contenido en 480×640 sobre blanco + título y «EN EL CORSAIR» debajo, a 480×800."""
    from PIL import Image, ImageDraw, ImageFont
    import io, re as _re
    req = urllib.request.Request(poster_src, headers={'User-Agent': 'AdmiraEinkBridge/2.0 (+admira.tv player eink; MacStudio)'})
    with urllib.request.urlopen(req, timeout=60) as r: im = Image.open(io.BytesIO(r.read())).convert('RGB')
    lienzo = Image.new('RGB', (480, 800), (255, 255, 255)); im.thumbnail((480, 640)); lienzo.paste(im, ((480 - im.width) // 2, (640 - im.height) // 2))
    d = ImageDraw.Draw(lienzo)
    try: f = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf', 30); g = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf', 20)
    except Exception: f = g = ImageFont.load_default()
    d.text((14, 648), rotulo, fill=(255, 0, 0), font=g)
    titulo = _re.sub(r'(^|\s)#\S+', ' ', str(pieza.get('title') or ''))
    titulo = _re.split(r'\s+·\s+(?:Adaptación|Locución|16:9|9:16|subtítulos)', titulo)[0].strip()
    titulo = ' '.join(''.join(ch for ch in titulo if ord(ch) < 0x2190 or 0x2c00 <= ord(ch) < 0xfe00).split())  # sin emojis: Arial no los tiene
    lineas, linea = [], ''
    for w in titulo.split():
        prueba = (linea + ' ' + w).strip()
        if d.textlength(prueba, font=f) <= 452: linea = prueba
        else: lineas.append(linea); linea = w
    lineas.append(linea)
    for i, l in enumerate([x for x in lineas if x][:3]): d.text((14, 676 + i * 36), l, fill=(0, 0, 0), font=f)
    lienzo.save(salida)

def piezas_galleon():
    """Ids de la playlist del Corsair (los publica el adaptador del teclado) o None si no está en marcha."""
    try:
        d = json.load(open(GALLEON_STATUS)); ids = d.get('pieces')
        if d.get('connected') and isinstance(ids, list) and ids: return [str(x) for x in ids]
    except Exception: pass
    return None

ETIQUETAS_EINK = {'eink', SCREEN}  # además de la playlist del Corsair, las piezas del Stock con #eink o #eink-sy11-ab

def piezas_eink():
    """Ids del Stock etiquetados #eink (o con el nombre de esta pantalla), visibles y no dirigidos a otra instalación."""
    ids = []
    for q in indice_stock():
        tags = [str(t).strip().lstrip('#').lower() for t in (q.get('tags') or [])]
        if q.get('oculto') or str(q.get('type') or '').lower() not in ('video', 'image', 'animation'): continue
        if not ETIQUETAS_EINK.intersection(tags): continue
        otras = [t for t in tags if t.startswith('installation:') and t != 'installation:' + SCREEN]
        if otras and ('installation:' + SCREEN) not in tags: continue  # p. ej. piezas hechas para la Samsung
        ids.append(str(q.get('id')))
    return ids


def wall_espejo():
    """Estado del grupo iphone-galleon. Si la pared no responde, el modo por defecto es sync."""
    try:
        d = http(WALL_API, timeout=10) or {}
        return {'mode': d.get('mode') or 'sync', 'screen': d.get('screen') or MIRROR_PLAYLIST, 'group': d.get('group') or MIRROR_GROUP}
    except Exception as e:
        log('pared: ' + str(e)[:160]); return {'mode': 'sync', 'screen': MIRROR_PLAYLIST, 'group': MIRROR_GROUP, 'error': str(e)[:160]}

def now_de(screen):
    try:
        d = http(NOW_API + '?screen=' + urllib.parse.quote(screen), timeout=12) or {}
        return d
    except Exception as e:
        log('now %s: %s' % (screen, str(e)[:160])); return None

def poster_de(pid, pieza=None):
    if pieza:
        src = pieza.get('thumbnail') or pieza.get('poster') or (pieza.get('url') if str(pieza.get('type') or '').lower() in ('image', 'imagen', 'digital-twin') else '')
        if src: return src
    if pid: return POSTER % pid
    return None

def pieza_de_pantalla(screen):
    """r14: pieza que late un player concreto (el Fold) en /signage/now: id, titulo, duracion. Sin latido reciente (<170 s) no se pinta."""
    d = now_de(screen) or {}
    item = d.get('item') or {}
    pid = str(item.get('id') or '')
    if not pid: return None, 'sin pieza en antena en %s' % screen
    ts = item.get('ts') or 0
    if not ts or time.time() * 1000 - ts > 170000: return None, '%s no late (ultimo latido hace >170 s)' % screen
    _, vertical = previo_de(pid)
    pieza = vertical or por_id(pid) or {'id': pid, 'title': item.get('title') or '', 'type': item.get('type') or 'video'}
    rotulo = FUENTE_ROTULO
    try:
        dur = int(round(float(item.get('dur') or 0)))
        if dur > 0: rotulo += ' \u00b7 %d:%02d' % (dur // 60, dur % 60)
    except Exception: pass
    return {'id': pid, 'title': str(item.get('title') or pieza.get('title') or ''), 'src': poster_de(pid, pieza), 'pieza': pieza, 'origen': screen, 'index': None, 'total': None, 'mode': 'fold', 'rotulo': rotulo}, None

def pieza_reloj_espejo():
    """Pieza que debe pintar la tinta: el elemento en antena de la playlist del iPhone, anclado al espejo.
    Preferimos el latido de iphone-pro-max (el player nativo ya va al reloj del servidor). Si no late, el del
    Galleon en el mismo grupo. El poster se toma del Stock. No usamos una playlist incompleta para calcular el ciclo."""
    if FUENTE_PANTALLA: return pieza_de_pantalla(FUENTE_PANTALLA)
    pared = wall_espejo()
    if pared.get('mode') and pared['mode'] != 'sync':
        return None, 'pared en modo %s (no sync)' % pared['mode']
    iphone = now_de(MIRROR_PLAYLIST) or {}
    galleon = now_de('corsair-galleon-100') or {}
    item = iphone.get('item') or {}
    origen = 'iphone-pro-max'
    if not item.get('id'):
        item = galleon.get('item') or {}
        origen = 'corsair-galleon-100'
    pid = str(item.get('id') or '')
    if not pid:
        return None, 'sin pieza en antena del espejo'
    # Si ambos laten con ids distintos, nos quedamos con el del iPhone (es la playlist del grupo) y lo dejamos escrito.
    gid = str(((galleon.get('item') or {}).get('id')) or '')
    if item is (iphone.get('item') or {}) and gid and gid != pid:
        log('espejo: el iPhone muestra %s y el Galleon %s; pinto el previo del iPhone (playlist del grupo)' % (pid, gid))
    _, vertical = previo_de(pid)
    pieza = vertical or por_id(pid) or {'id': pid, 'title': item.get('title') or '', 'type': item.get('type') or 'video'}
    src = poster_de(pid, pieza)
    pl = item.get('playlist') or {}
    return {
        'id': pid, 'title': str(pieza.get('title') or item.get('title') or ''),
        'src': src, 'pieza': pieza, 'origen': origen,
        'index': pl.get('index'), 'total': pl.get('total'), 'mode': pared.get('mode'),
    }, None

def por_id(pid):
    for q in indice_stock():
        if str(q.get('id')) == str(pid): return q
    return None

def _norm_titulo(t):
    t = re.sub(r'(^|\s)#\S+', ' ', str(t or ''))
    t = re.split(r'\s+\u00b7\s+(?:Adaptaci\u00f3n|Locuci\u00f3n|16:9|9:16|subt\u00edtulos)', t)[0]
    return ' '.join(t.split()).lower()

def sigue_espejo():
    """Repinta la SY11 solo cuando cambia el elemento en antena del espejo iPhone·Galleon (reloj de servidor).
    No se refresca cada pocos segundos de la misma pieza: la tinta es lenta (~80 s el envío) y se desgasta."""
    if state.get('follow') not in (MIRROR_GROUP, MIRROR_PLAYLIST, 'iphone', True) or state['paused']:
        return
    actual, motivo = pieza_reloj_espejo()
    if not actual:
        if motivo and motivo != state.get('_ultimoMotivo'): log('espejo: ' + motivo)
        state['_ultimoMotivo'] = motivo
        return
    if actual['id'] == state.get('followId') and state.get('last', {}).get('status') == 'ok':
        return
    if actual.get('mode') == 'fold' and state.get('last', {}).get('status') == 'ok' and state.get('actual') and _norm_titulo(actual['title']) == _norm_titulo(state['actual'].get('title')):
        state['followId'] = actual['id']; save(); return  # misma cartela (solo cambia la variante 16:9/subtitulos): no se repinta la tinta
    src = actual.get('src')
    if not src:
        log('espejo: «%s» sin póster; no repinto' % actual['id']); return
    pl = ''
    if actual.get('index') and actual.get('total'):
        pl = ' (%s/%s)' % (actual['index'], actual['total'])
    state['_ultimoMotivo'] = None
    log('espejo %s%s: «%s»' % (actual['origen'], pl, actual['title'][:60]))
    rotulo = actual.get('rotulo') or 'EN EL IPHONE'
    previo = os.path.join(HOME, 'previo-iphone.png')
    try:
        compone_previo(actual['pieza'], src, previo, rotulo)
        envio = 'file://' + previo
        titulo = 'previo espejo · ' + actual['title'][:40]
    except Exception as e:
        log('espejo: no pude componer el previo (%s); envío el póster' % e)
        envio, titulo = src, actual['title'][:50]
    ok = enviar_imagen(envio, titulo, 'contain')
    if ok:
        pieza = actual['pieza']
        state['followId'] = actual['id']
        state['actual'] = {'num': pieza.get('num'), 'id': actual['id'], 'title': actual['title'], 'type': 'image', 'src': src, 'modo': 'contain'}
        save()
    else:
        log('espejo: reintento en 30 s'); time.sleep(30)
    beat()

def sigue_admirito():
    """r15 (30-dic-2026): modo Admirito creativo — pide cada minuto una idea nueva renderizada a 480×800 BWRY
    en admira.tv/api/admirito-eink/current y la envía por BLE a la SY11-ab."""
    global _admirito_last_try
    if state.get('follow') != 'admirito' or state['paused']:
        return
    now = time.time()
    if now - _admirito_last_try < 15:
        return
    _admirito_last_try = now
    try:
        d = http(ADMIRITO_API + '?_=' + str(int(now)), timeout=18) or {}
    except Exception as e:
        log('admirito: error api ' + str(e)[:160])
        return
    aid = str(d.get('id') or '')
    src = str(d.get('imageUrl') or '')
    if not aid or not src:
        return
    if aid == state.get('followId') and state.get('last', {}).get('status') == 'ok':
        return
    last_start = float(state.get('_admiritoSentAt') or 0)
    if last_start and now - last_start < ADMIRITO_MIN_INTERVAL:
        return
    num = d.get('numero')
    titulo = 'Admirito #%s · %s' % (num, d.get('titulo') or 'Idea creativa') if num else str(d.get('titulo') or 'Admirito creativo')
    log('admirito %s: «%s» (%s)' % (aid, titulo[:65], d.get('fuente') or ''))
    sent_start = time.time()
    ok = enviar_imagen(src, titulo[:50], 'contain')
    if ok:
        state['_admiritoSentAt'] = sent_start
        state['followId'] = aid
        state['actual'] = {'num': None, 'id': aid, 'title': titulo, 'type': 'image', 'src': src, 'modo': 'contain'}
        save()
    else:
        state['_admiritoSentAt'] = time.time() - ADMIRITO_MIN_INTERVAL + 30
        log('admirito: pantalla no alcanzada; reintento en 30 s')
    beat()

def sigue_galleon():
    """Ahorro de batería: la tinta solo se repinta cuando entra una pieza NUEVA, sea en la playlist del Corsair
    (la misma que celebra el teclado con el jingle de recreativa) o en el Stock con #eink. Nunca por rotación.
    «known» solo crece: lo que ya se conoce no vuelve a repintar. La orden «follow» pinta la de antena una vez."""
    if state.get('follow') != 'corsair-galleon-100' or state['paused']: return
    corsair = piezas_galleon() or []
    eink = piezas_eink()
    if state.get('known') is None and not corsair: return  # sin teclado no se puede memorizar el punto de partida
    if state.get('known') is None:
        state['known'] = corsair + eink; state['einkInit'] = True; save()
        log('Corsair: memorizo %d piezas (+%d #eink); solo repinto con piezas nuevas' % (len(corsair), len(eink)))
    if not state.get('einkInit'):
        state['known'] = sorted(set(state['known']) | set(eink)); state['einkInit'] = True; save()
        log('#eink: memorizo %d piezas que ya estaban; solo repinto con las nuevas' % len(eink))
    known = set(state['known'])
    nuevas = [i for i in corsair + eink if i not in known]
    objetivo = None
    if state.get('showOnAir'):
        objetivo = (galleon_en_antena() or {}).get('id'); motivo = 'en antena'
    if not objetivo and nuevas:
        objetivo = max(nuevas); motivo = 'pieza nueva' + (' (de %d)' % len(set(nuevas)) if len(set(nuevas)) > 1 else '')  # id = marca de tiempo: la más reciente
    if not objetivo: return
    origen = 'Corsair' if objetivo in corsair else '#eink'
    todas = sorted(known | set(corsair) | set(eink))
    pieza, vertical = previo_de(objetivo)
    src = (vertical or {}).get('thumbnail') or (vertical or {}).get('poster') or (pieza or {}).get('thumbnail') or (pieza or {}).get('poster')
    if not src and pieza and str(pieza.get('type')).lower() == 'image': src = pieza.get('url')
    if not pieza or not src:
        log('%s: %s sin ficha o sin póster en el Stock; no repinto' % (origen, objetivo))
        state['known'] = todas; state['showOnAir'] = False; save(); return
    log('%s %s: «%s» → previo de %s' % (origen, motivo, str(pieza.get('title'))[:60], 'la vertical' if vertical is not pieza else 'la pieza'))
    rotulo = 'EN EL CORSAIR' if motivo == 'en antena' else ('NUEVO EN EL CORSAIR' if origen == 'Corsair' else 'NUEVO EN EL STOCK')
    previo = os.path.join(HOME, 'previo-corsair.png'); compone_previo(pieza, src, previo, rotulo)
    ok = enviar_imagen('file://' + previo, 'previo ' + origen + ' · ' + str(pieza.get('title'))[:40])
    if ok:
        state['known'] = todas; state['showOnAir'] = False; state['followId'] = objetivo
        state['actual'] = {'num': pieza.get('num'), 'id': str(pieza.get('id')), 'title': str(pieza.get('title') or ''), 'type': 'image', 'src': src}; save()
    else: log('%s: reintento en 30 s' % origen); time.sleep(30)
    beat()

ORDEN_PRESUPUESTO = 90  # s: solo se empieza otro intento si da tiempo a acabarlo antes de que el panel/Mando dejen de esperar (180 s)

def enviar_orden(src, titulo, modo='auto'):
    """Envío pedido por una orden (panel o Mando): si la pantalla corta a mitad, se reintenta la misma imagen
    mientras quepa otro envío completo (~80 s) en los 180 s que espera el acuse. Antes, un corte = «failed»."""
    t0 = time.time(); intento = 1
    while True:
        if enviar_imagen(src, titulo, modo): return True
        if time.time() - t0 > ORDEN_PRESUPUESTO:
            log('orden: sin tiempo para otro intento tras %d (%.0f s)' % (intento, time.time() - t0)); return False
        intento += 1; log('orden: la pantalla cortó; intento %d' % intento); time.sleep(3)

def fija(num, modo='auto'):
    it = por_numero(num)
    if not it: return 'failed'
    tipo = str(it.get('type') or ''); src = it.get('url') if re.match(r'^(image|imagen|digital-twin)$', tipo) else (it.get('thumbnail') or it.get('poster') or '')
    if not src: return 'failed'
    state['actual'] = {'num': num, 'id': str(it.get('id')), 'title': str(it.get('title') or ''), 'type': tipo, 'src': str(src), 'modo': modo}
    if state.get('known') is not None and str(it.get('id')) not in state['known']: state['known'] = state['known'] + [str(it.get('id'))]  # ya emitida: no es «nueva»
    save()
    return 'executed' if enviar_orden(src, state['actual']['title'], modo) else 'failed'

def limpia():
    from PIL import Image
    p = os.path.join(HOME, 'blanco.png'); Image.new('RGB', (480, 800), (255, 255, 255)).save(p)
    state['actual'] = None; save()
    return 'executed' if enviar_orden('file://' + p, 'blanco') else 'failed'

def ejecuta(c):
    _cmd = str(c.get('cmd') or '').lstrip('/').split()[0].lower() if str(c.get('cmd') or '').strip() else ''
    if _cmd.startswith('puente-'):
        # Relevo (18-nov-2026): otro puente (p. ej. «puente-fold» desde /eink/puente/) toma la SY11. El Mac deja de latir
        # y de atender la cola al menos 3 min, para que caduque su concesión en /signage/now (75 s) y el otro pueda latir.
        state['cedidoA'] = _cmd[7:] or 'otro'; state['cedidoHasta'] = time.time() + 180; save(); log('relevo: cedo la SY11 a %s' % state['cedidoA']); return 'executed'
    cmd = str(c.get('cmd') or '').lstrip('/').split()[0].lower() if str(c.get('cmd') or '').strip() else ''
    if cmd in ('resume', 'wake', 'encender', 'reanudar'): state['paused'] = False; save(); return 'executed'
    if cmd in ('standby', 'apagar', 'parar'): state['paused'] = True; save(); return 'executed'
    if state['paused']: return 'failed'
    if cmd in ('follow', 'seguir', 'follow-iphone', 'seguir-iphone', 'follow-espejo', 'seguir-espejo'): state['follow'] = MIRROR_GROUP; state['followId'] = None; save(); return 'executed'
    if cmd in ('follow-galleon', 'seguir-corsair'): state['follow'] = 'corsair-galleon-100'; state['known'] = None; state['showOnAir'] = True; save(); return 'executed'
    if cmd in ('admirito', 'follow-admirito', 'seguir-admirito'): state['follow'] = 'admirito'; state['followId'] = None; state['_admiritoSentAt'] = 0; save(); return 'executed'
    if cmd in ('follow-off', 'no-seguir'): state['follow'] = None; save(); return 'executed'
    m = re.match(r'^(?:content-|play|loop)(\d{1,6})(?:-(auto|cover|contain))?$', cmd)
    if m: state['follow'] = None; save(); return fija(int(m.group(1)), m.group(2) or 'auto')
    if cmd == 'content-clear': return limpia()
    if cmd in ('refresh', 'reload', 'recargar'):
        a = state.get('actual'); return ('executed' if a and enviar_orden(a['src'], a['title'], a.get('modo') or 'auto') else 'failed')
    return 'failed'

def acusa(c, status):
    try: http(CMD_HOSTS[cmd_host] + '/ack', {'id': SCREEN, 'screen': SCREEN, 'cid': c.get('cid'), 'action': c.get('action'), 'status': status, 'queuedAt': int(time.time() * 1000)})
    except Exception as e: log('ack: ' + str(e))

def sondea():
    global cmd_host
    try:
        d = http(CMD_HOSTS[cmd_host] + '?id=' + urllib.parse.quote(SCREEN) + '&since=%d&t=%d' % (state['since'], int(time.time() * 1000)))
    except Exception as e:
        cmd_host = (cmd_host + 1) % len(CMD_HOSTS); log('cola: ' + str(e)); return
    if not d: return
    if not state['init']: state['since'] = d.get('seq') or 0; state['init'] = True; save(); return  # el atraso anterior al arranque no se ejecuta
    for c in d.get('commands') or []:
        cid = c.get('cid')
        if not isinstance(cid, int) or cid <= state['since']: continue
        state['since'] = cid; save()
        if c.get('screen') and str(c['screen']).lower() != SCREEN: continue
        log('orden %s (cid %s)' % (c.get('cmd'), cid))
        try: st = ejecuta(c)
        except Exception as e: log('error ejecutando: %s' % e); st = 'failed'; state['last'] = {'at': datetime.now().astimezone().isoformat(timespec='seconds'), 'status': 'error', 'error': str(e)[:200]}; save()
        acusa(c, st); log('acuse %s' % st); beat()

def beat():
    a = state.get('actual'); last = state['last']
    item = {'id': a['id'], 'num': a['num'], 'title': a['title'], 'type': 'image', 'url': a['src'], 'thumbnail': a['src']} if a else {'id': 'eink-espera', 'title': 'Tinta electrónica · a la espera de contenido', 'type': 'image', 'url': 'https://admira.tv/eink/'}
    alcance = bridge_running()
    status = last.get('status') or 'espera'; error = last.get('error') or ('' if alcance else 'AdmiraEinkBridge no está en marcha')
    body = {'screen': SCREEN, 'producer': 'p-eink-%s-macstudio' % SCREEN, 'item': item, 'standby': bool(state['paused']), 'role': 'eink', 'version': VERSION,
        'loc': 'eink', 'locName': 'Tinta electrónica · SY11-ab', 'machine': MACHINE,
        'device': {'display': {'width': 480, 'height': 800, 'cssWidth': 480, 'cssHeight': 800, 'viewportWidth': 480, 'viewportHeight': 800, 'devicePixelRatio': 1, 'colorDepth': 2, 'orientation': 'portrait-primary'},
            'system': {'os': 'macOS', 'platform': 'MacStudio', 'language': 'es', 'timezone': 'Europe/Madrid'},
            'hardware': {'dedicated': True, 'model': 'SY11-ab (batería MagSafe con tinta electrónica)'},
            'software': {'player': 'Admira e-ink bridge', 'playerVersion': VERSION, 'webRelease': '', 'engine': 'CoreBluetooth', 'userAgent': 'AdmiraEinkBridge/2.0'},
            'eink': {'type': 'eink', 'model': 'SY11-ab', 'firmware': state.get('firmware') or '', 'resolution': '480x800', 'palette': PALETTE, 'imageOnly': True, 'slowRefresh': True,
                     'status': status, 'lastSendAt': last.get('at'), 'lastError': error or None, 'sends': state.get('sends', 0), 'paused': bool(state['paused']), 'bridge': MACHINE, **({} if state.get('follow') or not state.get('actual') or not str((state.get('actual') or {}).get('num') or '').isdigit() else {'pin': int(state['actual']['num'])})},  # pin = pieza fijada: no sigue novedades
            'network': {'online': True}},
        'health': {'ok': status != 'error' and not error, 'status': 'error' if (status == 'error' or error) else status, 'error': error or last.get('error') or None, 'source': 'live'}}
    try: http(NOW_API, body)
    except Exception as e: log('latido: ' + str(e))

SCREENS_API = 'https://api.admira.store/signage/screens'
_otro = {'at': 0, 'quien': None}

def otro_puente():
    """Si otra máquina (p. ej. el Fold con /eink/puente/) ha latido por eink-sy11-ab hace menos de 150 s, el Mac se aparta:
    ni cola, ni Corsair, ni latido. Así no compiten por las órdenes ni por el Bluetooth. Se mira cada 20 s."""
    if time.time() - _otro['at'] < 20: return _otro['quien']
    _otro['at'] = time.time()
    try:
        for r in (http(SCREENS_API + '?_=%d' % int(time.time())) or {}).get('screens') or []:
            if r.get('screen') == SCREEN:
                m = str(r.get('machine') or '')
                _otro['quien'] = m if (m and m != MACHINE and r.get('online') and (r.get('age_seconds') or 999) < 150) else None
                return _otro['quien']
    except Exception: pass
    return _otro['quien']

if __name__ == '__main__':
    os.makedirs(JOBS, exist_ok=True)
    log('arranque %s · pantalla %s · MAC %s' % (VERSION, SCREEN, MAC))
    # r13 (t1378u): si no hay follow activo, la tinta pasa a seguir el espejo iPhone·Galleon.
    if not state.get('follow') and not state.get('paused'):
        state['follow'] = MIRROR_GROUP; state['followId'] = None; save()
        log('r13: sigo el espejo %s (playlist %s, reloj del servidor)' % (MIRROR_GROUP, MIRROR_PLAYLIST))
    if bridge_running():
        info = probe_info()
        if info: state['firmware'] = info['firmware']; save(); log('SY11-ab al alcance: firmware %s · %dx%d · colorModel %d · paquete %d' % (info['firmware'], info['width'], info['height'], info['colorModel'], info['package']))
        else: log('SY11-ab no responde al 0x81 (¿apagada o lejos?)')
    else: log('AdmiraEinkBridge no está en marcha: no puedo hablar con la pantalla')
    beat(); last_beat = time.time()
    apartado = None
    while True:
        quien = state.get('cedidoA') if time.time() < (state.get('cedidoHasta') or 0) else None
        quien = quien or otro_puente()
        if quien:
            if apartado != quien: log('me aparto: el puente de %s está latiendo por %s' % (quien, SCREEN)); apartado = quien
            time.sleep(5); continue
        if apartado:
            log('vuelvo: %s ya no late; retomo la cola desde ahora' % apartado); apartado = None
            state['init'] = False; save(); beat(); last_beat = time.time()   # lo que atendió el otro puente no se repite aquí
        sondea()
        if state.get('follow') in (MIRROR_GROUP, MIRROR_PLAYLIST, 'iphone', True):
            try: sigue_espejo()
            except Exception as e: log('espejo: error ' + str(e)[:160])
        if state.get('follow') == 'admirito':
            try: sigue_admirito()
            except Exception as e: log('admirito: error ' + str(e)[:160])
        try: sigue_galleon()
        except Exception as e: log('Corsair: error ' + str(e)[:160]); state['known'] = sorted(set(state.get('known') or []) | set(piezas_galleon() or []) | set(piezas_eink())); state['showOnAir'] = False; save()
        if time.time() - last_beat > 60: beat(); last_beat = time.time()
        time.sleep(5)
