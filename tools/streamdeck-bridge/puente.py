# Puente EN VIVO Stream Deck XL (AdmiraNeXT01) -> admira.store/objeto/stream-deck
# Sigue el perfil preferido del XL, su navegacion HID, la navegacion virtual del gemelo y el salvapantallas.
# Encargo #8379 / #8378 (24-dic-2026):
# - Publica siempre las 32 teclas (tambien en reposo) con categoria (a), solo-local (l), estado (e) y vista.
# - Recoge ordenes de GET /objeto/stream-deck/api/cola (Bearer sc_...) y acusa en POST /objeto/stream-deck/api/cola/ack.
# - Ejecuta: despertar, carpetas/paginas, :4751 (token por cabecera X-Admira-Token desde config local, nunca en URL),
#   Show Control :4753, piezas/destinos/flechas de com.admira.previos (previos.py), y sd-encender/sd-apagar.vbs.
import os, json, time, base64, hashlib, io, urllib.request, urllib.error, urllib.parse, sys, re, subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from espejo_xl import LiveDeck, SERIAL, STATE, PLUGIN, actions, read_json

API_BASE = 'https://www.admira.store/objeto/stream-deck/api'
API = API_BASE + '/face'
API_COLA = API_BASE + '/cola'
API_ACK = API_BASE + '/cola/ack'
COLS, ROWS, K = 8, 4, 128
KEY_PX = 96
HERE = os.path.dirname(os.path.abspath(__file__))
FAN_CFG = os.path.expanduser(r'~\admira-tv\tools\player-ventiladores\config.json')
PLAYER_CFG = os.path.join(os.environ.get('LOCALAPPDATA', ''), 'AdmiraStreamDeckPlayer', 'config.json')
FONTS = os.path.join(os.environ.get('WINDIR', r'C:\Windows'), 'Fonts')
LOG = os.path.join(HERE, 'puente.log')
PREFIJO = 'com.elgato.streamdeck.'
REPOSO = os.environ.get('ADMIRA_SD_REPOSO') or os.path.join(HERE, 'reposo.json')
PLAYLIST = 'https://admira.tv/api/playlist?screen=admira-tv-streamdeck'
POSTER = 'https://stock.admira.store/stock/%s/poster.jpg'
PYTHON_EXE = r'C:\Python313\python.exe' if os.path.exists(r'C:\Python313\python.exe') else sys.executable
CREATE_NO_WINDOW = 0x08000000

def log(m):
    try:
        with open(LOG, 'a', encoding='utf-8') as f:
            f.write(time.strftime('%Y-%m-%d %H:%M:%S ') + str(m) + '\n')
    except OSError:
        pass

def clave():
    try:
        c = json.load(open(FAN_CFG, encoding='utf-8-sig')).get('nube', {})
        if c.get('clave'): return c['clave'].strip()
        fich = c.get('claveFichero')
    except Exception:
        fich = None
    fich = os.path.expanduser((fich or '~/.admira_supercomputer_key').replace('~', '~', 1))
    return open(fich, encoding='utf-8').read().strip()

def clave_player_4751():
    try:
        return str(read_json(PLAYER_CFG).get('key') or '').strip()
    except Exception:
        return ''

_fuentes = {}
def fuente(familia, estilo, px):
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
            except Exception:
                pass
    return ImageFont.load_default()

def pintar_titulo(tile, st):
    titulo = st.get('Title')
    if not titulo or st.get('ShowTitle') is False or str(st.get('ShowTitle', '')).lower() == 'false':
        return
    lineas = str(titulo).replace('\r', '').replace('\t', ' ').split('\n')
    px = max(8, int(round(float(st.get('FontSize') or 12) * K / KEY_PX * 1.2)))
    f = fuente(st.get('FontFamily'), st.get('FontStyle'), px)
    color = st.get('TitleColor') or '#ffffff'
    d = ImageDraw.Draw(tile)
    grosor = max(1, px // 10)
    while px > 8:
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
            except Exception:
                pass

def recorta(s, n=80): return re.sub(r'\s+', ' ', str(s or '')).strip()[:n]

def leer_cenicienta_activa():
    try:
        return bool(read_json(os.path.join(HERE, 'cenicienta-estado.json')).get('activo'))
    except Exception:
        return False

def leer_seleccion():
    try:
        return read_json(os.path.join(HERE, 'seleccion.json'))
    except Exception:
        return {}

def clasificar_tecla(uuid, settings, objetivo=None):
    """Devuelve (categoria 'a', solo_local 'l', estado 'e') para una tecla del perfil."""
    short = uuid[len(PREFIJO):] if uuid.startswith(PREFIJO) else uuid
    path = str((settings or {}).get('path') or '')
    pl = path.lower()
    estado = ''
    if short == 'profile.openchild':
        return 'carpeta', False, ''
    if short == 'profile.backtoparent':
        return 'volver', False, ''
    if short in ('page.next', 'page.previous'):
        return 'pagina', False, ''
    if uuid.startswith('com.admira.previos.'):
        if objetivo:
            if objetivo.lower() in ('cenicienta', 'trompeta'):
                estado = 'Trompeta' if leer_cenicienta_activa() else 'Cenicienta'
            elif objetivo.lower() in ('hackeo', 'liberar todos', 'terminator'):
                estado = objetivo
            elif objetivo not in ('generico',) and not objetivo.isdigit():
                sel = leer_seleccion()
                if objetivo == 'TODOS':
                    estado = 'TODOS'
                elif objetivo in sel:
                    estado = f'{objetivo} ON' if sel.get(objetivo) else f'{objetivo} OFF'
        return 'previos', False, estado
    if short == 'system.website':
        if '127.0.0.1:4751' in pl or '127.0.0.1:4753' in pl:
            return 'web', False, ''
        return 'web', True, ''
    if short == 'system.open':
        if 'sd-encender.vbs' in pl:
            return 'abrir', False, 'Encender PCs'
        if 'sd-apagar.vbs' in pl:
            return 'abrir', True, 'Apagar PCs'
        return 'abrir', True, ''
    if short.startswith('system.hotkey'):
        return 'hotkey', True, ''
    return 'otro', True, ''

def atlas(deck, force_active=False, vista='fisica'):
    man, pid, pd, pm, idle_since, wallpaper = deck.snapshot()
    if force_active or vista == 'virtual':
        render_idle = False
    else:
        render_idle = bool(idle_since)
    paginas = [page.lower() for page in (man.get('Pages') or {}).get('Pages') or []]
    img = Image.new('RGB', (COLS * K, ROWS * K), (5, 7, 12))
    n = 0; teclas = {}; controles = {}; carpeta = False
    nombre_pagina = recorta(pm.get('Name') or 'Menú', 60)
    dynamic = deck.dynamic_images()
    # Siempre publicamos las 32 teclas (tambien en reposo) con a, l, e (#8379)
    for pos, a in actions(pm).items():
        try: col, row = [int(x) for x in pos.split(',')]
        except Exception: continue
        if not (0 <= col < COLS and 0 <= row < ROWS): continue
        st = a.get('States') or [{}]
        idx = min(int(a.get('State', 0) or 0), len(st) - 1) if st else 0
        s = st[idx] if st else {}
        uuid = str(a.get('UUID') or '')
        if uuid == PREFIJO + 'profile.backtoparent': carpeta = True
        settings = a.get('Settings') or {}
        rel = s.get('Image') or ''
        p = os.path.join(pd, rel.replace('/', os.sep)) if rel else ''
        objetivo = None
        dynamic_title = None
        if uuid.startswith('com.admira.previos.'):
            kind = uuid.rsplit('.', 1)[-1]
            key = (kind, settings.get('pagina', 0), settings.get('dir' if kind == 'flecha' else 'slot'))
            dynamic_path, dynamic_title, objetivo = dynamic.get(key, (None, None, None))
            if objetivo:
                controles[pos] = {'accion': uuid, 'ajustes': settings, 'objetivo': objetivo}
            if dynamic_path:
                p = os.path.join(deck.folder, dynamic_path)
        cat, solo_loc, est = clasificar_tecla(uuid, settings, objetivo)
        entry = {
            'n': recorta(a.get('Name'), 40),
            'u': recorta(uuid[len(PREFIJO):] if uuid.startswith(PREFIJO) else uuid, 60),
            't': recorta(dynamic_title or s.get('Title') or est, 80),
            's': len(st),
            'i': idx,
            'a': cat,
        }
        if solo_loc:
            entry['l'] = True
        if est:
            entry['e'] = recorta(est, 24)
        teclas[pos] = entry
        if not render_idle:
            tile = Image.new('RGBA', (K, K), (0, 0, 0, 255))
            if p and os.path.exists(p):
                try:
                    tile.alpha_composite(Image.open(p).convert('RGBA').resize((K, K)))
                except Exception as e: log('img %s %s' % (pos, e))
            try: pintar_titulo(tile, s)
            except Exception as e: log('titulo %s %s' % (pos, e))
            img.paste(tile.convert('RGB'), (col * K, row * K))
        n += 1
    if render_idle and idle_since:
        img = deck.idle_atlas(wallpaper, time.time() - idle_since, K)
    b = io.BytesIO()
    img.save(b, 'PNG', optimize=True)
    if b.tell() > 950_000:
        b = io.BytesIO()
        img.quantize(colors=256).save(b, 'PNG', optimize=True)
    meta = {'pageId': pid, 'pageName': nombre_pagina, 'profileName': recorta(man.get('Name'), 60),
            'pages': len(paginas), 'pageIndex': (paginas.index(pid) if pid in paginas else -1),
            'folder': carpeta, 'vista': vista, 'keys': teclas, 'controles': controles}
    return b.getvalue(), meta, n, idle_since

_playlist = {'at': 0, 'items': None, 'name': '', 'rev': None}
def playlist():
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
    if not os.path.exists(REPOSO): return None
    ahora_ms = ahora_ms or int(time.time() * 1000)
    try: r = read_json(REPOSO)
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

def recoger_cola(key):
    r = urllib.request.Request(API_COLA, method='GET',
        headers={'Authorization': 'Bearer ' + key, 'User-Agent': 'admira-streamdeck-bridge'})
    try:
        with urllib.request.urlopen(r, timeout=5) as x:
            d = json.loads(x.read().decode('utf-8'))
            return d.get('ordenes') or []
    except Exception as e:
        log('cola err %s' % str(e)[:120])
        return []

def acusar_cola(key, oid, estado, detalle=''):
    body = {'id': oid, 'estado': estado, 'detalle': recorta(detalle, 160)}
    r = urllib.request.Request(API_ACK, data=json.dumps(body).encode(), method='POST',
        headers={'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json', 'User-Agent': 'admira-streamdeck-bridge'})
    try:
        with urllib.request.urlopen(r, timeout=6) as x:
            return x.status
    except Exception as e:
        log('ack err %s %s' % (oid, str(e)[:120]))
        return 0

def _run_previos(args, timeout=25):
    cmd = [PYTHON_EXE, os.path.join(HERE, 'previos.py')] + list(args)
    r = subprocess.run(cmd, cwd=HERE, capture_output=True, text=True, timeout=timeout, creationflags=CREATE_NO_WINDOW)
    if r.returncode != 0:
        raise RuntimeError(recorta(r.stderr or r.stdout or f'rc={r.returncode}', 120))
    return recorta(r.stdout, 120)

def _navegar_padre(deck, pages, pid):
    for cand_id, (_, page) in pages.items():
        if any(a.get('UUID') == 'com.elgato.streamdeck.profile.openchild'
               and str((a.get('Settings') or {}).get('ProfileUUID', '')).lower() == pid.lower()
               for a in actions(page).values()):
            return cand_id
    return deck.root_page

def _actualizar_carrusel(delta):
    data = read_json(os.path.join(HERE, 'teclas-vivas.json'))
    arrows = (data.get('carrusel') or {}).get('flechas') or []
    n = max(1, len(arrows))
    cf = PLUGIN / 'carrusel.json'
    try: cur = int(read_json(cf).get('pagina', 0))
    except Exception: cur = 0
    nuevo = (cur + int(delta)) % n
    cf.parent.mkdir(parents=True, exist_ok=True)
    cf.write_text(json.dumps({'pagina': nuevo}), encoding='utf-8')
    return nuevo

def _ejecutar_previos(uuid, settings):
    kind = uuid.rsplit('.', 1)[-1]
    if kind == 'flecha':
        nuevo = _actualizar_carrusel(settings.get('dir', 1))
        return 'executed', f'carrusel pag {nuevo + 1}'
    data = read_json(os.path.join(HERE, 'teclas-vivas.json'))
    if kind == 'pieza':
        pag = int(settings.get('pagina', 0))
        slot = int(settings.get('slot', 1))
        paginas = data.get('paginas') or []
        if pag < 0 or pag >= len(paginas) or slot < 1 or slot > len(paginas[pag]):
            return 'failed', 'pieza_vacia'
        pieza = paginas[pag][slot - 1]
        if pieza.get('generico'):
            _run_previos(['--generico'])
            return 'executed', 'generico'
        num = str(pieza.get('num') or '')
        if not num:
            return 'failed', 'sin_num'
        _run_previos(['--saltar', num])
        return 'executed', f'pieza #{num}'
    if kind == 'destino':
        slot = int(settings.get('slot', 1))
        carousel = data.get('carrusel') or {}
        por_fila = int(carousel.get('por_fila', 6))
        try: cur = int(read_json(PLUGIN / 'carrusel.json').get('pagina', 0))
        except Exception: cur = 0
        destinos = carousel.get('destinos') or []
        idx = cur * por_fila + (slot - 1)
        if idx < 0 or idx >= len(destinos) or not destinos[idx]:
            return 'failed', 'destino_vacio'
        dest = destinos[idx]
        label = dest.get('e') or ''
        cmd = dest.get('comando') or ''
        if cmd == 'cenicienta':
            out = _run_previos(['--cenicienta-toggle'])
            return 'executed', 'trompeta' if '"trompeta"' in out else 'cenicienta'
        if cmd == 'hackeo':
            _run_previos(['--hackeo'])
            return 'executed', 'hackeo'
        if cmd == 'liberar-todos':
            _run_previos(['--liberar-todos'])
            return 'executed', 'liberar-todos'
        if cmd == 'terminator':
            return 'blocked', 'solo_local'
        sel = leer_seleccion()
        if dest.get('todos'):
            all_on = all(sel.get(d['e']) for d in destinos if d and not d.get('todos') and not d.get('comando') and d.get('masivo', True))
            nuevo = 'off' if all_on else 'on'
            _run_previos(['--destino', 'TODOS', nuevo])
            return 'executed', f'TODOS {nuevo}'
        nuevo = 'off' if sel.get(label) else 'on'
        _run_previos(['--destino', label, nuevo])
        return 'executed', f'{label} {nuevo}'
    return 'failed', 'accion_previos_desconocida'

def _llamar_local_web(raw_url):
    u = urllib.parse.urlsplit(raw_url)
    host_port = f'{u.hostname}:{u.port}'
    if host_port == '127.0.0.1:4751':
        clean = urllib.parse.urlunsplit((u.scheme, u.netloc, u.path, '', ''))
        tok = clave_player_4751()
        headers = {'User-Agent': 'admira-streamdeck-bridge'}
        if tok:
            headers['X-Admira-Token'] = tok
        req = urllib.request.Request(clean, headers=headers, method='GET')
        with urllib.request.urlopen(req, timeout=6) as r:
            return 'executed', f'4751 {u.path} ({r.status})'
    if host_port == '127.0.0.1:4753':
        req = urllib.request.Request(raw_url, headers={'User-Agent': 'admira-streamdeck-bridge'}, method='GET')
        with urllib.request.urlopen(req, timeout=6) as r:
            return 'executed', f'show {u.path} ({r.status})'
    return 'blocked', 'solo_local'

def ejecutar_orden(deck, orden):
    """Ejecuta una orden de la cola Cloudflare. Devuelve (estado_ack, detalle, cambio_vista)."""
    accion = str(orden.get('accion') or 'pulsar')
    confirmar = bool(orden.get('confirmar'))
    man, pid, pd, pm, idle_since, wallpaper = deck.snapshot()
    pages_dir = Path(pd).parent.parent
    pages = deck.pages(pages_dir)

    if accion == 'despertar':
        deck.last_press = time.time()
        deck.persist()
        if os.path.exists(REPOSO):
            try:
                with open(REPOSO, 'w', encoding='utf-8') as f:
                    json.dump({'estado': 'activo', 'desde': int(time.time() * 1000), 'fuente': 'gemelo-virtual'}, f)
            except OSError:
                pass
        return 'executed', 'despierto', True

    if accion == 'volver':
        deck.page = _navegar_padre(deck, pages, pid)
        deck.last_press = time.time()
        deck.persist()
        return 'executed', 'volver', True

    req_pag = str(orden.get('pagina') or '').lower()
    target_pid = req_pag if req_pag in pages else pid
    _, target_pm = pages[target_pid]
    pos = f"{orden.get('col')},{orden.get('fila')}"
    act = actions(target_pm).get(pos)
    if not act:
        return 'failed', 'tecla_vacia', False

    uuid = str(act.get('UUID') or '')
    short = uuid[len(PREFIJO):] if uuid.startswith(PREFIJO) else uuid
    settings = act.get('Settings') or {}
    cat, solo_loc, _ = clasificar_tecla(uuid, settings)

    if short == 'profile.openchild' or accion == 'carpeta':
        child = str(settings.get('ProfileUUID') or '').lower()
        if child in pages:
            deck.page = child
            deck.last_press = time.time()
            deck.persist()
            return 'executed', 'carpeta', True
        return 'failed', 'carpeta_no_encontrada', False

    if short == 'profile.backtoparent':
        deck.page = _navegar_padre(deck, pages, target_pid)
        deck.last_press = time.time()
        deck.persist()
        return 'executed', 'volver', True

    if short in ('page.next', 'page.previous'):
        top = [p.lower() for p in (man.get('Pages') or {}).get('Pages') or []]
        if target_pid in top and len(top) > 1:
            idx = top.index(target_pid)
            deck.page = top[(idx + (1 if short == 'page.next' else -1)) % len(top)]
            deck.last_press = time.time()
            deck.persist()
            return 'executed', short, True
        return 'executed', 'unica_pagina', False

    if uuid.startswith('com.admira.previos.'):
        deck.last_press = time.time()
        deck.persist()
        st, det = _ejecutar_previos(uuid, settings)
        return st, det, True

    if short == 'system.website':
        raw_url = str(settings.get('path') or '').strip()
        if '127.0.0.1:4751' in raw_url or '127.0.0.1:4753' in raw_url:
            deck.last_press = time.time()
            deck.persist()
            st, det = _llamar_local_web(raw_url)
            return st, det, False
        if not confirmar:
            return 'blocked', 'solo_local', False
        return 'blocked', 'web_externa_no_remota', False

    if short == 'system.open':
        raw_path = str(settings.get('path') or '').strip()
        pl = raw_path.lower()
        if 'sd-encender.vbs' in pl:
            subprocess.Popen(['wscript.exe', r'C:\ProgramData\AdmiraNeXT\sd-encender.vbs'], creationflags=CREATE_NO_WINDOW)
            return 'executed', 'encender_equipos', False
        if 'sd-apagar.vbs' in pl:
            if not confirmar:
                return 'blocked', 'solo_local', False
            subprocess.Popen(['wscript.exe', r'C:\ProgramData\AdmiraNeXT\sd-apagar.vbs'], creationflags=CREATE_NO_WINDOW)
            return 'executed', 'apagar_equipos', False
        return 'blocked', 'solo_local', False

    if solo_loc and not confirmar:
        return 'blocked', 'solo_local', False
    return 'blocked', 'solo_local', False

def guardar_cara_local(png, meta, fingerprint, idle, disponible):
    destino = STATE.parent / 'web-state.json'
    imagen = STATE.parent / 'web-face.png'
    STATE.parent.mkdir(parents=True, exist_ok=True)
    anterior = None
    try:
        anterior = read_json(destino).get('revision')
    except (OSError, ValueError):
        pass
    if anterior != fingerprint or not imagen.is_file():
        temporal = imagen.with_suffix('.tmp')
        temporal.write_bytes(png)
        temporal.replace(imagen)
    estado = {**meta, 'revision': fingerprint, 'reposo': idle, 'disponible': disponible,
              'actualizado': int(time.time() * 1000), 'faceHash': hashlib.sha256(png).hexdigest()}
    temporal = destino.with_suffix('.tmp')
    temporal.write_text(json.dumps(estado, ensure_ascii=False), encoding='utf-8')
    temporal.replace(destino)

def main():
    deck = LiveDeck(HERE)
    if '--png' in sys.argv:
        time.sleep(.5)
        png, meta, n, _ = atlas(deck, force_active='--activo' in sys.argv)
        salida = sys.argv[sys.argv.index('--png') + 1]
        open(salida, 'wb').write(png); open(salida + '.json', 'w', encoding='utf-8').write(json.dumps(meta, ensure_ascii=False, indent=1))
        print('atlas %d teclas -> %s' % (n, salida)); return
    key = clave(); last = None; once = '--once' in sys.argv; ultimo_reposo = None
    vista = 'fisica'
    last_physical_press = deck.last_press
    log('arranque espejo XL v2 (#8379 cola+32teclas)')
    while True:
        try:
            # 1) Recoger y ejecutar ordenes de la cola Cloudflare
            ordenes = recoger_cola(key)
            for orden in ordenes:
                oid = orden.get('id', '')
                try:
                    st_ack, det, cambio = ejecutar_orden(deck, orden)
                    if cambio:
                        vista = 'virtual'
                        last = None  # forzar subida inmediata de cara + teclas
                    acusar_cola(key, oid, st_ack, det)
                    log('cola %s %s -> %s (%s)' % (oid, orden.get('accion'), st_ack, det))
                except Exception as e:
                    acusar_cola(key, oid, 'failed', str(e)[:120])
                    log('cola fail %s: %s' % (oid, str(e)[:160]))

            # 2) Comprobar si hubo pulsacion fisica real para volver a vista fisica
            png, meta, n, idle_since = atlas(deck, vista=vista)
            if deck.last_press > last_physical_press and not ordenes:
                vista = 'fisica'
                last_physical_press = deck.last_press
                meta['vista'] = vista
            h = hashlib.sha256(png + json.dumps(meta, sort_keys=True).encode()).hexdigest()
            body = {'serial': SERIAL, 'at': int(time.time() * 1000), 'pageId': meta['pageId'], 'keyCount': n, 'vista': vista}
            if h != last:
                body['facePngBase64'] = base64.b64encode(png).decode()
                body.update({k: v for k, v in meta.items() if k != 'controles'})
            rep = senal_reposo()
            if rep is None and deck.reader_ok:
                now = int(time.time() * 1000)
                is_idle = bool(idle_since) and vista != 'virtual'
                rep = {'estado': 'reposo' if is_idle else 'activo', 'ts': now,
                       'desde': int((idle_since if is_idle else deck.last_press) * 1000), 'fuente': 'streamdeck-xl'}
                if is_idle:
                    rep['playlist'] = {'screen': 'admira-tv-streamdeck', 'name': 'admira.tv player'}
            body['reposo'] = rep
            try:
                guardar_cara_local(png, meta, h, bool(idle_since) and vista != 'virtual', deck.reader_ok)
            except OSError as e:
                log('cara local %s' % str(e)[:120])
            if (rep or {}).get('estado') != ultimo_reposo:
                ultimo_reposo = (rep or {}).get('estado'); log('reposo %s pieza=%s' % (ultimo_reposo, ((rep or {}).get('pieza') or {}).get('title')))
            st = post(body, key)
            if h != last: log('cara nueva page=%s vista=%s teclas=%d bytes=%d http=%d' % (meta['pageId'], vista, n, len(png), st)); last = h
        except Exception as e:
            log('error %s' % str(e)[:200]); last = None
        if once: break
        time.sleep(1.0)

if __name__ == '__main__': main()
