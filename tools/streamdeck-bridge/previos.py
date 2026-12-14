# Previos de una playlist de admira.tv en las teclas del Stream Deck XL (AdmiraNeXT01).
# Cada tecla ensena el poster de una pieza y, al pulsarla, el player salta a esa pieza (orden play<N>
# por api.admira.store/locations/cmd, la misma cola que usa el mando).
#
#   python previos.py --png previo.png        compone el atlas 8x4 tal como quedaria el Stream Deck (no toca nada)
#   python previos.py --instalar              escribe la pagina en el perfil Elgato y relanza la app (Windows)
#   python previos.py --quitar                deshace la instalacion (restaura la copia)
#   pythonw previos.py --saltar 2037          lo que ejecuta cada tecla: salta a la pieza 2037 del Stock
#   pythonw previos.py --destino 03 on|off    lo que ejecuta cada selector de la fila 4: marca o desmarca un ordenador
#   pythonw previos.py --vigilar              residente: Stock y playlist cada 5 s (ETag); con el plugin com.admira.previos
#                                             la tecla cambia en vivo, sin cerrar la app (tiempo real, Carlos 24-nov)
#   pythonw previos.py --sincronizar          reinstala solo si han cambiado las piezas (tarea programada cada pocos minutos):
#                                             etiquetar #streamdeck en el Stock de admira.studio basta para que salga la tecla
#
# Fila 4 (con el plugin): carrusel de players ‹ · 6 · › — 01–05, verticales, portátiles y «Enviar a todos» al final; sin plugin, un selector por ordenador.
# sale solo en los marcados. La seleccion vive en seleccion.json (junto a este fichero); recien instalado, los de `de_inicio` (o todos).
#
# Ajustes en previos.json (junto a este fichero); sin el, valen los de DEFECTO.
# La pagina se instala como carpeta dentro del menu actual: no se borra ninguna tecla existente.
import os, sys, io, json, time, glob, shutil, uuid, hashlib, subprocess, threading, tempfile, re, urllib.request, urllib.error, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

AQUI = os.path.dirname(os.path.abspath(__file__))
DEFECTO = {
    'titulo': 'PortAventuraNeXT',
    'playlist': 'https://admira.tv/api/playlist?screen=portaventuranext',
    'presentaciones_activas': True,  # false mientras el player instalado no admita las cápsulas HTML
    'etiqueta_stock': '',     # suma al menú todas las piezas con esta etiqueta de Stock
    'etiquetas_directas': ['streamdeck'],  # como #corsair/#iphone: lo etiquetado sale primero (lo último importado delante)
    'destinos': [],           # [["01", "screen de admira.tv"], ...]: los selectores de la fila 4 y el player de cada uno
    'sincro': [],              # etiquetas de players que comparten hora de salida en los envíos múltiples
    'bucle': [],              # screens donde la pieza enviada se repite hasta mandar otra (el resto vuelve a su programacion)
    'de_inicio': None,        # etiquetas marcadas recien instalado (None = todas)
    'arranque': {},           # {"screen": {"proceso": "x.exe", "vigilante": "id"}}: player local que se arranca si esta parado
    'tecla_menu': '',         # posicion "col,fila" de la carpeta en el menu; vacio = primera libre
    'teclas_vivas': True,     # con el plugin com.admira.previos: las piezas se pintan en vivo, sin reiniciar la app
    'vigilar_segundos': 5,    # --vigilar: cada cuánto se pregunta al Stock (petición condicional, 0 bytes si no cambia)
}
STOCK = 'https://stock.admira.store/stock/index.json'
TIPOS = {'video', 'animation', 'image', 'digital-twin', 'audio', 'music', 'locucion', 'interactive', 'capsula'}
POSTER = 'https://stock.admira.store/stock/%s/poster.jpg'
CLOCK = 'https://brain.digitalavatar.ai/sync/clock'
PLAYLIST_PLAYER = 'https://admira.tv/api/control/playlist?screen='
CACHE_PLAYER = 'https://api.admira.store/screen/cache?screen='
CATALOGO_TERMINATOR = 'https://admira.tv/api/terminator-catalog'
ADELANTO_MS = 1500   # 24-nov 16:45: antes 24 s; el canal (r11+) arranca en su punto una orden que llega tarde, así que basta con 1,5 s
CMD = ['https://api.admira.store/locations/cmd', 'https://brain.digitalavatar.ai/locations/cmd']
COLS, ROWS, PX = 8, 4, 144   # la LCD del XL es de 96 px por tecla; Elgato guarda los iconos a 144
LIMITE_PAGINA = COLS * (ROWS - 1) - 1
PREFIJO = 'com.elgato.streamdeck.'
PLUGIN = 'com.admira.previos'
PLUGIN_DIR = os.path.join(os.environ.get('APPDATA', ''), 'Elgato', 'StreamDeck', 'Plugins', PLUGIN + '.sdPlugin')
VIVAS = os.path.join(AQUI, 'teclas-vivas.json')
VIVAS_IMG = os.path.join(AQUI, 'vivas')
MARCA = 'admira-previos'      # nombre de las acciones que instala este guion (para reconocerlas y quitarlas)
UA = {'User-Agent': 'admira-streamdeck-previos'}

def ajustes():
    a = dict(DEFECTO)
    p = os.path.join(AQUI, 'previos.json')
    if os.path.exists(p): a.update(json.load(open(p, encoding='utf-8-sig')))
    # destinos: [etiqueta, screen] o [etiqueta, screen, grupo] (grupo = rótulo pequeño del carrusel: vertical, Air…)
    a['grupos'] = {d[0]: d[2] for d in a.get('destinos') or [] if len(d) > 2}
    a['destinos'] = [[d[0], d[1]] for d in a.get('destinos') or []]
    return a

def traer(url, binario=False, espera=12):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=espera) as r:
        b = r.read()
    return b if binario else json.loads(b.decode('utf-8'))

def etiqueta(tag):
    return str(tag).strip().lstrip('#').casefold()

def compacta(tag):
    """'#StreamDeck', 'stream deck', 'stream-deck' y 'stream_deck' cuentan como la misma etiqueta."""
    return re.sub(r'[\s_\-]+', '', etiqueta(tag))


def url_stock(url, sid, nombre):
    """Sólo lee medios del propio identificador de Stock."""
    if not isinstance(url, str):
        return ''
    try: u = urllib.parse.urlsplit(url)
    except ValueError: return ''
    ruta = '/stock/%s/%s' % (sid, nombre)
    if u.scheme == 'https' and u.netloc == 'stock.admira.store' and u.path == ruta and not u.fragment:
        if not u.query or re.fullmatch(r'v=[0-9]{1,12}', u.query):
            return url
    return ''


def piezas(a):
    """Conserva el orden del canal y añade las piezas de Stock con la etiqueta exacta."""
    if a.get('catalogo_compartido'):
        catalogo = traer(CATALOGO_TERMINATOR, espera=5)
        lista = []
        for ficha in catalogo['items']:
            sid = ficha['id']
            lista.append({'id': sid, 'num': ficha['num'], 'titulo': ficha['title'], 'tipo': ficha['type'],
                          'poster': url_stock(ficha.get('thumbnail'), sid, 'poster.jpg'),
                          'html': url_stock(ficha.get('url'), sid, 'asset.bin') if ficha.get('mime') == 'text/html' else ''})
        return lista, catalogo['name']
    borrador = traer(a['playlist']).get('draft') or {}
    indice = traer(STOCK + '?t=%d' % int(time.time() * 1000))   # sin caché de CDN (max-age 60 s)
    stock = indice if isinstance(indice, list) else (indice.get('items') or [])
    por_id = {str(i['id']): i for i in stock if i.get('id')}
    objetivo = etiqueta(a.get('etiqueta_stock') or '')
    directas = {compacta(t) for t in (a.get('etiquetas_directas') or []) if compacta(t)}
    salida = {}

    def incluir(sid, original=None):
        original = original or {}
        if sid in salida or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9-]{2,59}', sid):
            return
        ficha = por_id.get(sid, {})
        num = original.get('num') or ficha.get('num')
        tipo = ficha.get('type') or original.get('assetType') or ''
        if not str(num).isdigit() or int(num) < 1 or tipo not in TIPOS:
            return
        html = url_stock(ficha.get('url'), sid, 'asset.bin') if ficha.get('mime') == 'text/html' else ''
        if tipo == 'capsula' and (not html or not a.get('presentaciones_activas', True)):
            return
        poster = url_stock(ficha.get('thumbnail'), sid, 'poster.jpg') or url_stock(ficha.get('poster'), sid, 'poster.jpg')
        salida[sid] = {'id': sid, 'num': int(num), 'titulo': str(original.get('title') or ficha.get('title') or sid),
                       'tipo': tipo, 'poster': poster, 'html': html}

    # #streamdeck (Carlos, 24-nov-2026): igual que #corsair o #iphone, etiquetar en el Stock de admira.studio es el
    # único paso. Van delante, por prioridad (sin prioridad = 2) y, a igualdad, lo último importado primero, para que
    # lo nuevo se vea en la primera página sin tocar la playlist.
    if directas:
        etiquetadas = [i for i in stock if isinstance(i, dict) and not i.get('oculto') and isinstance(i.get('tags'), list)
                       and any(compacta(tag) in directas for tag in i['tags'])]
        prioridad = lambda i: i['prioridad'] if isinstance(i.get('prioridad'), int) and 0 <= i['prioridad'] <= 9 else 2
        etiquetadas.sort(key=lambda i: str(i.get('id') or ''), reverse=True)
        etiquetadas.sort(key=prioridad)
        for i in etiquetadas:
            incluir(str(i.get('id') or ''))
    for i in borrador.get('items') or []:
        incluir(str(i.get('stockId') or i.get('id') or ''), i)
    if objetivo:
        for i in stock:
            tags = i.get('tags')
            if isinstance(tags, list) and any(etiqueta(tag) == objetivo for tag in tags):
                incluir(str(i.get('id') or ''))
    return list(salida.values()), str(borrador.get('name') or '')


def paginas(lista):
    """La última tecla de las páginas intermedias abre la siguiente; en la última va «Volver al player genérico»."""
    while len(lista) > LIMITE_PAGINA - 1:
        yield lista[:LIMITE_PAGINA - 1]
        lista = lista[LIMITE_PAGINA - 1:]
    yield lista


def captura_html(url):
    """Captura la primera pantalla con Chrome headless y un perfil vacío."""
    program_files = os.environ.get('ProgramFiles', r'C:\Program Files')
    chrome = os.environ.get('ADMIRA_PREVIEW_CHROME') or os.path.join(program_files, 'Google', 'Chrome', 'Application', 'chrome.exe')
    if not os.path.isfile(chrome):
        return None
    with tempfile.TemporaryDirectory(prefix='admira-previo-') as temporal:
        pagina = Path(temporal) / 'previo.html'
        pagina.write_bytes(traer(url, binario=True))
        captura = os.path.join(temporal, 'captura.png')
        subprocess.run([chrome, '--headless', '--no-first-run', '--disable-background-networking',
                        '--user-data-dir=' + os.path.join(temporal, 'perfil'), '--window-size=960,540',
                        '--timeout=4000', '--screenshot=' + captura, pagina.as_uri()],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=18, check=True)
        with Image.open(captura) as imagen:
            return imagen.convert('RGB')


def fuente(px):
    for f in [os.path.join(os.environ.get('WINDIR', r'C:\Windows'), 'Fonts', 'arialbd.ttf'),
              '/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']:
        if os.path.exists(f):
            try: return ImageFont.truetype(f, px)
            except Exception: pass
    return ImageFont.load_default()

def tecla(pieza, orden):
    """Icono de una tecla: poster recortado al centro, numero de orden y titulo corto abajo."""
    im = None
    try:
        if pieza.get('html'):
            im = captura_html(pieza['html'])
        elif pieza.get('poster') or pieza['tipo'] not in {'audio', 'music', 'locucion'}:
            im = Image.open(io.BytesIO(traer(pieza.get('poster') or POSTER % pieza['id'], binario=True))).convert('RGB')
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    if im is None:
        im = Image.new('RGB', (PX, PX), (18, 22, 34))
        d = ImageDraw.Draw(im)
        if pieza['tipo'] in {'audio', 'music', 'locucion'}:
            for i, alto in enumerate((9, 18, 29, 42, 56, 38, 23, 31, 13)):
                x = 27 + 10 * i
                d.rounded_rectangle((x, 65 - alto//2, x + 5, 65 + alto//2), radius=2, fill='#f5c84b')
        else:
            d.text((PX // 2, 65), 'Presentación' if pieza.get('html') else 'Stock', fill='#f5c84b', font=fuente(17), anchor='mm')
    else:
        lado = min(im.size); x = (im.width - lado) // 2; y = (im.height - lado) // 2
        im = im.crop((x, y, x + lado, y + lado)).resize((PX, PX), Image.LANCZOS)
    d = ImageDraw.Draw(im, 'RGBA')
    d.rectangle([0, PX - 40, PX, PX], fill=(0, 0, 0, 200))
    f = fuente(15)
    titulo = re.sub(r'^PortAventuraNeXT\s*·\s*', '', pieza['titulo'].strip(), flags=re.I)
    texto = titulo
    while texto and d.textlength(texto, font=f) > PX - 12:
        texto = texto[:-1]
    if texto != titulo:
        resto = titulo[len(texto):].strip()
        linea = resto
        while linea and d.textlength(linea + ('…' if linea != resto else ''), font=f) > PX - 12:
            linea = linea[:-1]
        d.text((PX // 2, PX - 29), texto, fill='#ffffff', font=f, anchor='mm')
        d.text((PX // 2, PX - 12), linea.rstrip() + ('…' if linea != resto else ''), fill='#ffffff', font=f, anchor='mm')
    else:
        d.text((PX // 2, PX - 20), texto, fill='#ffffff', font=f, anchor='mm')
    d.rounded_rectangle([5, 5, 39, 35], radius=8, fill=(0, 0, 0, 190))
    d.text((22, 20), str(orden), fill='#ffd24a', font=fuente(20), anchor='mm')
    return im

def tecla_volver(titulo='Menú', simbolo='‹'):
    im = Image.new('RGB', (PX, PX), (10, 12, 20)); d = ImageDraw.Draw(im)
    d.text((PX // 2, PX // 2 - 8), simbolo, fill='#ffffff', font=fuente(72), anchor='mm')
    d.text((PX // 2, PX - 24), titulo, fill='#9aa4b8', font=fuente(16), anchor='mm')
    return im

def tecla_destino(etiqueta, marcado, grupo=''):
    im = Image.new('RGB', (PX, PX), (255, 196, 40) if marcado else (22, 26, 38)); d = ImageDraw.Draw(im)
    if not marcado: d.rounded_rectangle([6, 6, PX - 7, PX - 7], radius=16, outline=(70, 78, 100), width=3)
    tinta = '#10131c' if marcado else '#6f7a94'
    if grupo: d.text((PX // 2, 22), grupo.upper(), fill=tinta, font=fuente(14), anchor='mm')
    px = 64; f = fuente(px)
    while px > 20 and d.textlength(etiqueta, font=f) > PX - 20: px -= 2; f = fuente(px)
    d.text((PX // 2, PX // 2 - (4 if grupo else 10)), etiqueta, fill=tinta, font=f, anchor='mm')
    d.text((PX // 2, PX - 24), 'EMITE' if marcado else 'no emite', fill=tinta, font=fuente(17), anchor='mm')
    return im

def tecla_generico():
    """«Volver al player genérico» (Carlos, 24-nov): saca del bucle de la pieza enviada a los players marcados."""
    im = Image.new('RGB', (PX, PX), (18, 40, 70)); d = ImageDraw.Draw(im)
    d.rounded_rectangle([6, 6, PX - 7, PX - 7], radius=16, outline=(90, 170, 255), width=3)
    d.text((PX // 2, 40), '↩', fill='#9fd0ff', font=fuente(44), anchor='mm')
    for k, t in enumerate(('Volver al', 'player', 'genérico')):
        d.text((PX // 2, 76 + k * 20), t, fill='#ffffff', font=fuente(18), anchor='mm')
    return im
GENERICO = {'num': 0, 'id': 'generico', 'titulo': 'Volver al player genérico', 'generico': True}

TODOS = 'TODOS'
POR_FILA = COLS - 2   # fila de players: ‹ + 6 players + ›

def tecla_todos(marcado):
    im = Image.new('RGB', (PX, PX), (60, 200, 120) if marcado else (22, 26, 38)); d = ImageDraw.Draw(im)
    if not marcado: d.rounded_rectangle([6, 6, PX - 7, PX - 7], radius=16, outline=(60, 200, 120), width=3)
    tinta = '#08130c' if marcado else '#7fe0a8'
    d.text((PX // 2, PX // 2 - 22), 'Enviar', fill=tinta, font=fuente(28), anchor='mm')
    d.text((PX // 2, PX // 2 + 10), 'a todos', fill=tinta, font=fuente(28), anchor='mm')
    d.text((PX // 2, PX - 22), 'ACTIVO' if marcado else 'pulsar', fill=tinta, font=fuente(15), anchor='mm')
    return im

LIBERAR = 'Liberar todos'
HACKEO = 'Hackeo'
TERMINATOR = 'Terminator'
HACKEO_PANTALLAS = frozenset(f'admiranext{i:02d}-a' for i in range(1, 6))
HACKEO_URL = 'https://www.ainimation.studio/hackeo/'

def tecla_liberar(confirmar=False):
    im = Image.new('RGB', (PX, PX), (30, 15, 19)); d = ImageDraw.Draw(im)
    d.rounded_rectangle((4, 4, PX - 5, PX - 5), 12, outline='#ff9b99', width=3)
    for y, texto, tam in ((PX//2-20, 'Liberar', 25), (PX//2+8, 'todos', 25),
                          (PX-19, 'CONFIRMAR' if confirmar else '2 pulsaciones', 12)):
        d.text((PX//2, y), texto, fill='#ffb3ae', font=fuente(tam), anchor='mm')
    return im


def tecla_hackeo():
    im = Image.new('RGB', (PX, PX), (8, 23, 16)); d = ImageDraw.Draw(im)
    d.rounded_rectangle((4, 4, PX - 5, PX - 5), 12, outline='#68e29d', width=3)
    d.text((PX//2, PX//2-24), '>_', fill='#7cffaa', font=fuente(26), anchor='mm')
    d.text((PX//2, PX//2+7), 'Hackeo', fill='#7cffaa', font=fuente(24), anchor='mm')
    d.text((PX//2, PX-21), '01–05 marcados', fill='#8db99e', font=fuente(12), anchor='mm')
    return im


def tecla_terminator():
    im = Image.new('RGB', (PX, PX), '#17152a'); d = ImageDraw.Draw(im)
    d.rounded_rectangle((5, 5, PX - 6, PX - 6), 12, outline='#b8a9ff', width=3)
    d.text((PX//2, 56), 'Terminator', fill='#ffffff', font=fuente(22), anchor='mm')
    d.text((PX//2, 88), 'PLANETA 7', fill='#b8a9ff', font=fuente(16), anchor='mm')
    return im


def tecla_flecha(direccion, pagina, total):
    activa = (pagina > 0) if direccion < 0 else (pagina + 1 < total)
    im = Image.new('RGB', (PX, PX), (10, 12, 20)); d = ImageDraw.Draw(im)
    d.text((PX // 2, PX // 2 - 12), '‹' if direccion < 0 else '›', fill='#ffffff' if activa else '#3a4152', font=fuente(72), anchor='mm')
    d.text((PX // 2, PX - 34), 'Players', fill='#9aa4b8' if activa else '#3a4152', font=fuente(15), anchor='mm')
    d.text((PX // 2, PX - 16), '%d/%d' % (pagina + 1, total), fill='#9aa4b8' if activa else '#3a4152', font=fuente(14), anchor='mm')
    return im

def carrusel(a):
    """Fila de abajo como carrusel (Carlos, 24-nov): 01–05, las verticales, los portátiles y «Enviar a todos» al final."""
    equipos = [(e, (a.get('grupos') or {}).get(e, '')) for e, _ in a['destinos']]
    ocupados = len(equipos) % POR_FILA
    if ocupados > POR_FILA - 4:
        equipos.extend([('', '')] * (POR_FILA - ocupados))
    return equipos + [(TODOS, ''), (LIBERAR, ''), (HACKEO, ''), (TERMINATOR, '')]

def paginas_carrusel(a):
    return max(1, -(-len(carrusel(a)) // POR_FILA))

def destinos_masivos(a):
    grupos = a.get('grupos') or {}
    return [e for e, _ in a['destinos'] if grupos.get(e) != 'Air']


def fila_carrusel(a, pagina, sel=None):
    sel = sel or seleccion(a)
    total = paginas_carrusel(a)
    fila = Image.new('RGB', (COLS * PX, PX), (5, 7, 12))
    fila.paste(tecla_flecha(-1, pagina, total), (0, 0))
    for n, (e, grupo) in enumerate(carrusel(a)[pagina * POR_FILA:(pagina + 1) * POR_FILA], 1):
        if not e:
            continue
        tile = tecla_todos(all(sel.get(destino) for destino in destinos_masivos(a))) if e == TODOS else (
            tecla_liberar() if e == LIBERAR else tecla_hackeo() if e == HACKEO else
            tecla_terminator() if e == TERMINATOR else tecla_destino(e, sel.get(e), grupo))
        fila.paste(tile, (n * PX, 0))
    fila.paste(tecla_flecha(1, pagina, total), ((COLS - 1) * PX, 0))
    return fila

SELECCION = os.path.join(AQUI, 'seleccion.json')
def seleccion(a):
    """Ordenadores marcados: {"01": True, ...}. Sin fichero, todos."""
    try: guardada = json.load(open(SELECCION, encoding='utf-8'))
    except Exception: guardada = {}
    inicio = a.get('de_inicio')   # etiquetas marcadas recien instalado; sin la lista, todas
    masivos = set(destinos_masivos(a))
    return {e: bool(guardada.get(e, e in masivos and (inicio is None or e in inicio))) for e, _ in a['destinos']}

PREVIA = os.path.join(AQUI, 'seleccion-previa.json')
def marcar(a, etiqueta, valor):
    sel = seleccion(a)
    if etiqueta == TODOS:   # Los Air se seleccionan individualmente.
        masivos = destinos_masivos(a)
        if valor:
            if not all(sel[e] for e in masivos):
                with open(PREVIA, 'w', encoding='utf-8') as archivo:
                    json.dump({e: sel[e] for e in masivos}, archivo)
            sel.update(dict.fromkeys(masivos, True))
        else:
            try: previa = json.load(open(PREVIA, encoding='utf-8'))
            except Exception: previa = {}
            sel.update({e: bool(previa.get(e, False)) for e in masivos})
    elif etiqueta in sel: sel[etiqueta] = valor
    tmp = SELECCION + '.tmp'
    open(tmp, 'w', encoding='utf-8').write(json.dumps(sel)); os.replace(tmp, SELECCION)
    return sel

def posiciones(n):
    """La 0,0 es «volver»; las piezas se reparten de izquierda a derecha y de arriba abajo."""
    todas = ['%d,%d' % (c, f) for f in range(ROWS) for c in range(COLS)]
    return todas[1:1 + n]

def atlas(a):
    lista, nombre = piezas(a)
    with ThreadPoolExecutor(max_workers=6) as workers:
        teclas = list(workers.map(tecla, lista, range(1, len(lista) + 1)))
    sel = seleccion(a)
    salida = []
    inicio = 0
    for pagina in paginas(lista):
        img = Image.new('RGB', (COLS * PX, ROWS * PX), (5, 7, 12))
        img.paste(tecla_volver('Volver' if inicio else 'Menú'), (0, 0))
        for pos, imagen in zip(posiciones(len(pagina)), teclas[inicio:inicio + len(pagina)]):
            c, f = [int(x) for x in pos.split(',')]
            img.paste(imagen, (c * PX, f * PX))
        inicio += len(pagina)
        if inicio < len(lista):
            img.paste(tecla_volver('Más', '›'), ((COLS - 1) * PX, (ROWS - 2) * PX))
        else:
            c, f = [int(x) for x in posiciones(len(pagina) + 1)[-1].split(',')]
            img.paste(tecla_generico(), (c * PX, f * PX))
        if not salida:
            if a.get('teclas_vivas'):
                img.paste(fila_carrusel(a, 0, sel), (0, (ROWS - 1) * PX))
            else:
                for n, (e, _) in enumerate(a['destinos'][:COLS]):
                    img.paste(tecla_destino(e, sel[e]), (n * PX, (ROWS - 1) * PX))
        salida.append((img, pagina))
    return salida, nombre


def orden(pantalla, cmd, hosts=CMD):
    cuerpo = json.dumps({'id': pantalla, 'screen': pantalla, 'cmd': cmd}).encode(); fallo = None
    for host in hosts:
        try:
            r = urllib.request.Request(host, data=cuerpo, method='POST', headers=dict(UA, **{'Content-Type': 'application/json'}))
            with urllib.request.urlopen(r, timeout=5) as x: return json.loads(x.read().decode())
        except Exception as e: fallo = {'ok': False, 'screen': pantalla, 'error': str(e)[:120]}
    return fallo

def corriendo(proceso):
    r = subprocess.run(['tasklist', '/FI', 'IMAGENAME eq ' + proceso, '/NH'], capture_output=True, text=True, creationflags=0x08000000)
    return proceso.lower() in (r.stdout or '').lower()

CENSO = 'https://api.admira.store/signage/screens'
def en_linea(pantalla):
    """El player ha dado senal en el ultimo minuto (censo de admira.tv)."""
    try:
        for x in traer(CENSO, espera=6).get('screens') or []:
            if x.get('screen') == pantalla: return bool(x.get('online')) and (x.get('age_seconds') or 999) < 60
    except Exception: pass
    return False

def emitiendo(pantalla):
    """Id de Stock de la pieza que ese player dice estar emitiendo."""
    try: return str(((traer('https://api.admira.store/signage/now?screen=' + pantalla, espera=6).get('item') or {}).get('id')) or '')
    except Exception: return ''

def despertar(pantalla, arr):
    """Player parado: se le pide `start` a su vigilante y se espera a que este en pie. True = hubo que arrancarlo."""
    local = arr.get('proceso') if os.name == 'nt' else None   # proceso = player de este mismo PC; sin el, se mira el censo
    vivo = (lambda: corriendo(local)) if local else (lambda: en_linea(pantalla))
    if not arr.get('vigilante'): return False
    estaba = vivo()
    if estaba and local: return False
    orden(arr['vigilante'], 'start')   # a un player remoto se le pide siempre: si ya esta abierto, su escucha lo trae al frente
    if estaba: return False
    for _ in range(15):
        time.sleep(3)
        if vivo(): break
    if local: time.sleep(8)   # margen para que cargue el canal y empiece a sondear la cola
    return True

def salida_programada(num, pantallas, a, *, preparados=False, revision=None):
    """Prepara los destinos y encola una única hora de inicio para todos."""
    if not preparados:
        for pantalla in pantallas:
            arr = (a.get('arranque') or {}).get(pantalla)
            if arr and despertar(pantalla, arr):
                time.sleep(8)
    try:
        reloj = traer(CLOCK, espera=5)
        ahora = reloj['serverSentAt']
        if not reloj.get('ok') or reloj.get('protocol') != 'admira-clock-v1' or type(ahora) is not int:
            raise ValueError('Reloj compartido no disponible')
    except (OSError, ValueError, KeyError, TypeError) as e:
        return [{'ok': False, 'screen': p, 'error': str(e)} for p in pantallas]
    at = ahora + int(a.get('adelanto_ms') or (10000 if preparados else ADELANTO_MS))
    comando = 'playat-%d-%d' % (num, at)
    if revision:
        comando += '-' + revision
    with ThreadPoolExecutor(max_workers=len(pantallas)) as workers:
        resultados = list(workers.map(lambda pantalla: orden(pantalla, comando), pantallas))
    return [dict(r or {}, screen=p, start_at=at) for r, p in zip(resultados, pantallas)]


def avisar(resultados, total):
    """Primera línea por stdout para el plugin: «ENVIADO ok/total» en cuanto las órdenes están en la cola
    (la tecla se pinta ✓ o ✗ sin esperar a las comprobaciones de arranque de los portátiles)."""
    ok = sum(1 for r in resultados if (r or {}).get('ok'))
    try: print('ENVIADO %d/%d' % (ok, total), flush=True)
    except Exception: pass

CONFIRMAR_S = 14   # Carlos 14-dic-2026 (t1324u): «enviada» solo si el player lo confirma; encolada no es enviada.

def _id_de_num(num):
    try:
        for i in (traer('https://admira.tv/api/terminator-catalog', espera=6).get('items') or []):
            if i.get('num') == int(num): return str(i.get('id') or '')
    except Exception: pass
    return ''

def _acuse(pantalla, action):
    if not action: return None
    for host in CMD:
        try:
            d = traer(host + '/ack?id=' + urllib.parse.quote(pantalla) + '&action=' + urllib.parse.quote(str(action)), espera=4)
            if d.get('seen'): return str((d.get('ack') or {}).get('status') or '')
            return None
        except Exception: continue
    return None

def _ahora(pantalla):
    try: return traer('https://api.admira.store/signage/now?screen=' + urllib.parse.quote(pantalla), espera=4)
    except Exception: return None

def confirmar(resultados, num=None, espera=CONFIRMAR_S, generico=False):
    """Marca confirmado=True solo si el player lo demuestra: telemetria now-playing con la pieza pedida
    (o, si esa pantalla no publica telemetria, acuse executed de ESA orden). Encolada no cuenta."""
    objetivo = _id_de_num(num) if (num is not None and not generico) else ''
    antes = {}
    for r in resultados:
        if isinstance(r, dict) and r.get('screen'):
            antes[r['screen']] = _ahora(r['screen']) if generico else None
            r['confirmado'] = False
    limite = time.time() + espera
    while True:
        pendientes = [r for r in resultados if isinstance(r, dict) and r.get('ok') and r.get('screen') and not r.get('confirmado')]
        for r in pendientes:
            p = r['screen']
            now = _ahora(p)
            item = (now or {}).get('item') or None
            telemetria = bool(item)
            if generico:
                bucle = ((item or {}).get('sinc') or {}).get('bucle')
                previo = ((antes.get(p) or {}).get('item') or {})
                if telemetria and not bucle and (not previo or item.get('id') != previo.get('id') or ((previo.get('sinc') or {}).get('bucle'))):
                    r['confirmado'] = True; r['prueba'] = 'telemetria'
            elif telemetria:
                bucle = (item.get('sinc') or {}).get('bucle') or {}
                if (objetivo and str(item.get('id')) == objetivo) or (num is not None and str(bucle.get('num')) == str(int(num))):
                    r['confirmado'] = True; r['prueba'] = 'telemetria'
            if not r['confirmado'] and not telemetria:
                if _acuse(p, r.get('action')) == 'executed':
                    r['confirmado'] = True; r['prueba'] = 'acuse'
        if not pendientes or all(r.get('confirmado') for r in pendientes) or time.time() >= limite: break
        time.sleep(1)
    return resultados

def avisar_confirmado(resultados, total):
    ok = sum(1 for r in resultados if isinstance(r, dict) and r.get('confirmado'))
    try: print('ENVIADO %d/%d' % (ok, total), flush=True)
    except Exception: pass

def comprobar_previos(pantallas, num=None):
    """Compara la lista que pinta el XL con la lista efectiva y la caché de cada player."""
    if not pantallas:
        return []
    try:
        with open(VIVAS, encoding='utf-8') as archivo:
            paginas_vivas = json.load(archivo)['paginas']
        piezas_vivas = [p for pagina in paginas_vivas for p in pagina if not p.get('generico')]
        esperados = [p['id'] for p in piezas_vivas]
        if not esperados or len(set(esperados)) != len(esperados):
            raise ValueError('Catálogo del XL vacío o con IDs duplicados')
        if num is not None and sum(p['num'] == num for p in piezas_vivas) != 1:
            raise ValueError('La pieza pulsada no se identifica de forma única en la lista del XL')
    except (OSError, ValueError, TypeError, KeyError) as error:
        return [{'ok': False, 'screen': p, 'error': str(error)} for p in pantallas]

    def leer(url, pantalla):
        try:
            r = traer(url + urllib.parse.quote(pantalla, safe=''), espera=3.5)
            return r if isinstance(r, dict) else {}
        except (OSError, ValueError):
            return {}

    def stock_id(valor):
        return str(valor or '').removeprefix('default:')

    with ThreadPoolExecutor(max_workers=2 * len(pantallas)) as workers:
        peticiones = [(p, workers.submit(leer, PLAYLIST_PLAYER, p), workers.submit(leer, CACHE_PLAYER, p)) for p in pantallas]
        resultados = []
        for pantalla, lista, disco in peticiones:
            ids = [stock_id(it.get('id')) for it in lista.result().get('items') or []]
            cache = disco.result().get('cache') or {}
            at = cache.get('at')
            reciente = isinstance(at, (int, float)) and -5000 <= time.time() * 1000 - at < 120000
            descargadas = {stock_id(i) for i in cache.get('ready') or []} if reciente else set()
            faltan = [i for i in esperados if i not in descargadas]
            errores = []
            if ids != esperados:
                errores.append('lista distinta' if ids else 'sin lista del player')
            if not reciente:
                errores.append('sin inventario de disco reciente')
            elif faltan:
                errores.append('%d piezas pendientes de descargar' % len(faltan))
            resultados.append({'ok': not errores, 'screen': pantalla, 'lista': len(ids),
                               'esperadas': len(esperados), 'faltan': faltan, 'error': ', '.join(errores)})
    return resultados


def comprobar_catalogo_compartido(pantallas, num=None):
    if not pantallas:
        return None, []
    try:
        catalogo = traer(CATALOGO_TERMINATOR, espera=4)
        revision = catalogo['revision']
        esperadas = [(pieza['id'], pieza['num']) for pieza in catalogo['items']]
        with open(VIVAS, encoding='utf-8') as archivo:
            paginas_vivas = json.load(archivo)['paginas']
        visibles = [(p['id'], p['num']) for pagina in paginas_vivas for p in pagina if not p.get('generico')]
        if not re.fullmatch(r'[a-f0-9]{64}', revision) or not esperadas or visibles != esperadas:
            raise ValueError('El XL todavía no muestra la revisión del catálogo común')
        if num is not None and sum(n == num for _, n in esperadas) != 1:
            raise ValueError('La pieza pulsada no se identifica de forma única en el catálogo')
    except (OSError, ValueError, TypeError, KeyError) as error:
        return None, [{'ok': False, 'screen': p, 'error': str(error)} for p in pantallas]

    def verificar(pantalla):
        listas = 0
        error = 'sin informe reciente de la descarga de Terminator'
        try:
            informe = traer(CACHE_PLAYER + urllib.parse.quote(pantalla, safe=''), espera=3.5)
            cache = informe.get('cache') or {}
            at = cache.get('at')
            # El worker conserva 7 minutos entre escrituras cuando el inventario no cambia.
            if isinstance(at, (int, float)) and -5000 <= time.time() * 1000 - at < 480000:
                marcadores = [m for m in cache.get('ready') or [] if isinstance(m, str) and m.startswith('terminator-')]
                if marcadores:
                    estado = re.fullmatch(r'terminator-([a-f0-9]{64})-(\d{1,5})', marcadores[0])
                    if estado and estado[1] == revision:
                        listas = int(estado[2])
                        error = '' if listas == len(esperadas) else 'descargando el catálogo'
                    else:
                        error = 'otra revisión del catálogo'
        except (OSError, ValueError, TypeError):
            pass
        return {'screen': pantalla, 'ok': not error, 'descargadas': listas, 'esperadas': len(esperadas), 'error': error}

    with ThreadPoolExecutor(max_workers=len(pantallas)) as workers:
        return revision, list(workers.map(verificar, pantallas))


def saltar(num, a):
    """Lo que hace un previo al pulsarlo: play<N> a los destinos marcados, cada uno por su lado (uno parado no frena al resto)."""
    sel = seleccion(a)
    destinos = [(e, p) for e, p in a['destinos'] if sel.get(e)]
    total = len(destinos)
    if not total: avisar([], 0); return []
    if a.get('exigir_playlist_lista'):
        pantallas = [p for _, p in destinos]
        revision, estado = (comprobar_catalogo_compartido(pantallas, int(num)) if a.get('catalogo_compartido')
                            else (None, comprobar_previos(pantallas, int(num))))
        # 14-dic-2026 (Carlos t1321u): la comprobación de descarga ya NO bloquea el envío. Si UNA pantalla marcada
        # no tenía informe reciente de la descarga de Terminator (verticales, iPhones, TCL, 01-a…), se contestaba
        # «ENVIADO 0/N» y no se mandaba nada a ninguna. Solo se rechaza si el catálogo del XL no cuadra (la pieza
        # pulsada podría no ser la que se ve); lo que falte por descargar lo resuelve cada player al recibir la orden.
        catalogo_no_cuadra = (not revision) if a.get('catalogo_compartido') else any(
            str(r.get('error') or '').startswith(('Catálogo del XL', 'La pieza pulsada')) for r in estado)
        if catalogo_no_cuadra:
            avisar([], total)
            return estado
        pendientes = [r['screen'] for r in estado if not r.get('ok')]
        # 14-dic-2026: los players instalados ya no ejecutan playat-N-T (probado en 02 y 04: la orden queda en la
        # cola y la pantalla no cambia), mientras que loop<N> sí cambia la pieza y la deja en bucle. Se manda loop<N>.
        with ThreadPoolExecutor(max_workers=len(pantallas)) as workers:
            res = list(workers.map(lambda pantalla: orden(pantalla, 'loop%d' % int(num)), pantallas))
        resultados = [dict(r or {}, screen=p) for r, p in zip(res, pantallas)]
        if pendientes:
            for r in resultados:
                if isinstance(r, dict) and r.get('screen') in pendientes: r['descarga_sin_confirmar'] = True
        # 14-dic-2026 (Carlos t1324u): ENVIADO cuenta solo las pantallas que confirman.
        confirmar(resultados, int(num))
        avisar_confirmado(resultados, total)
        return resultados
    sincronizados = [p for e, p in destinos if e in a.get('sincro', []) and p not in a.get('bucle', [])]
    hecho = salida_programada(int(num), sincronizados, a) if len(sincronizados) > 1 else []
    if hecho:
        destinos = [(e, p) for e, p in destinos if p not in sincronizados]
    primeras, cerrojo, avisado = list(hecho), threading.Lock(), [False]
    def contestar():
        with cerrojo:
            if not avisado[0]: avisado[0] = True; avisar(list(primeras), total)
    def primera(r):
        with cerrojo: primeras.append(r)
        if len(primeras) >= total: contestar()
    if len(primeras) >= total: contestar()
    # Un portátil apagado tarda hasta 45 s en despertar: la tecla no le espera. A los 2,5 s se contesta con lo
    # que ya está en la cola (p. ej. PARCIAL 15/16) y el resto sigue intentándolo por detrás.
    reloj_aviso = threading.Timer(2.5, contestar); reloj_aviso.daemon = True; reloj_aviso.start()
    pedido = [None]
    if any(p in (a.get('arranque') or {}) for _, p in destinos):
        try: pedido[0] = next((str(i.get('id')) for i in (traer(STOCK).get('items') or []) if i.get('num') == int(num)), None)
        except Exception: pass
    def uno(pantalla):
        arr = (a.get('arranque') or {}).get(pantalla)
        arrancado = despertar(pantalla, arr) if arr else False
        if arrancado: time.sleep(8)   # recien abierto, el player carga su programacion y pisaria la pieza
        verbo = 'loop'   # Carlos 24-nov: lo enviado se queda en bucle hasta nueva orden o «Volver al player genérico»
        r = orden(pantalla, '%s%d' % (verbo, int(num))) or {}
        primera(r)
        if arrancado: r['arrancado'] = True
        if arrancado or (arr and not arr.get('proceso')):   # player remoto: el censo tarda un minuto en enterarse de que se cerro
            r['envios'] = 1
            for _ in range(5):       # se comprueba que emite la pieza pedida; si no, se le vuelve a mandar
                time.sleep(7)
                if not pedido[0] or emitiendo(pantalla) == pedido[0]: break
                orden(pantalla, '%s%d' % (verbo, int(num))); r['envios'] += 1
        hecho.append(r)
    hilos = [threading.Thread(target=uno, args=(pantalla,)) for _, pantalla in destinos]
    for h in hilos: h.start()
    for h in hilos: h.join()
    return hecho

def generico(a):
    """«Volver al player genérico»: a los players marcados (carrusel y «Enviar a todos» incluidos) se les manda
    `generico`: el canal suelta la pieza enviada (también un loop<N>) y vuelve a su programación normal."""
    sel = seleccion(a)
    pantallas = [p for e, p in a['destinos'] if sel.get(e)]
    if not pantallas: avisar([], 0); return []
    with ThreadPoolExecutor(max_workers=len(pantallas)) as workers:
        resultados = list(workers.map(lambda p: orden(p, 'generico'), pantallas))
    resultados = [dict(r or {}, screen=p) for r, p in zip(resultados, pantallas)]
    confirmar(resultados, generico=True)
    avisar_confirmado(resultados, len(pantallas))
    return resultados

def hackeo_reproducible():
    """Admite solo una URL de emisión accesible sin la sesión del operador."""
    cmd = 'direct ' + HACKEO_URL
    if len(cmd) > 80:
        return 'la cola recortaría la URL'
    try:
        req = urllib.request.Request(HACKEO_URL, headers=UA)
        with urllib.request.urlopen(req, timeout=5) as res:
            url = urllib.parse.urlsplit(res.geturl())
            if (url.scheme, url.netloc, url.path) != ('https', 'www.ainimation.studio', '/hackeo/'):
                return 'la URL no termina en la ruta de reproducción'
            if b'content="hackeo-playback"' not in res.read(16384):
                return 'la URL no devuelve la cinemática de reproducción'
    except urllib.error.HTTPError as e:
        return 'la URL de emisión devuelve HTTP %s sin sesión' % e.code
    except (OSError, ValueError) as e:
        return 'no se pudo verificar la URL de emisión: ' + str(e)
    return None


def hackeo(a):
    """Xperiencia de Hackeo en las pantallas principales 01–05 marcadas."""
    sel = seleccion(a)
    pantallas = list(dict.fromkeys(p for e, p in a['destinos'] if sel.get(e) and p in HACKEO_PANTALLAS))
    if not pantallas:
        avisar([], 0)
        return []
    error = hackeo_reproducible()
    if error:
        avisar([], len(pantallas))
        return [{'ok': False, 'screen': pantalla, 'error': error} for pantalla in pantallas]
    with ThreadPoolExecutor(max_workers=len(pantallas)) as workers:
        resultados = list(workers.map(lambda pantalla: orden(pantalla, 'direct ' + HACKEO_URL), pantallas))
    avisar(resultados, len(pantallas))
    return [dict(r or {}, screen=p) for r, p in zip(resultados, pantallas)]


LIBERAR_VIGILANTES = tuple(f'admiranext{i:02d}-vigilante' for i in range(1, 6)) + (
    'macbookpro16-vigilante', 'macbookpronegro14-vigilante',
)


def liberar_todos(vigilantes=LIBERAR_VIGILANTES, progreso=lambda *_: None, verificar=()):
    """Pide liberar los escritorios y confirma los cierres que acusa cada vigilante."""
    def cerrar(vigilante):
        comando = 'quit-verify-vertical' if vigilante in verificar else 'quit'
        envio = orden(vigilante, comando, CMD[:1]) or {}
        if not envio.get('ok'):
            resultado = dict(envio, ok=False, estado='error de envío')
            progreso(vigilante, resultado)
            return resultado
        action = envio.get('action')
        progreso(vigilante, dict(envio, estado='enviado'))
        limite = time.monotonic() + 16
        while action and time.monotonic() < limite:
            consulta = urllib.parse.urlencode({'id': vigilante, 'action': action})
            try:
                acuse = traer(CMD[0] + '/ack?' + consulta, espera=2).get('ack') or {}
                status = acuse.get('status') if acuse.get('cmd', comando) == comando else None
                if status:
                    estado = 'verified-admira-com' if comando == 'quit-verify-vertical' and status == 'executed' else status
                    resultado = dict(envio, ok=status == 'executed', estado=estado)
                    progreso(vigilante, resultado)
                    return resultado
            except (OSError, ValueError):
                pass
            time.sleep(0.4)
        resultado = dict(envio, ok=False, estado='sin confirmación')
        progreso(vigilante, resultado)
        return resultado

    with ThreadPoolExecutor(max_workers=len(vigilantes)) as workers:
        resultados = list(workers.map(cerrar, vigilantes))
    avisar(resultados, len(vigilantes))
    return {'vigilantes': dict(zip(vigilantes, resultados))}


# ── Instalacion en el perfil Elgato (solo Windows, con la app Stream Deck instalada) ──────────────
PERFILES = os.path.join(os.environ.get('APPDATA', ''), 'Elgato', 'StreamDeck', 'ProfilesV3')
COPIAS = os.path.join(AQUI, 'copias-perfil')
def jload(p): return json.load(open(p, encoding='utf-8-sig'))
def jsave(p, d): open(p, 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False))

GUID = r'[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'

def preferido_en(datos):
    """Perfil que la app usa de verdad en el Stream Deck XL, según el valor 'Devices' del registro (QVariant en UTF-16)."""
    texto = datos.replace(b'\x00', b'').decode('latin-1') if isinstance(datos, (bytes, bytearray)) else str(datos or '')
    m = re.search(r'Stream Deck XL.{0,40}?ESDProfilesPreferred.{0,4}?(' + GUID + ')', texto, re.S)
    return m.group(1).upper() if m else None

def perfil_preferido():
    if os.name != 'nt': return None
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r'Software\Elgato Systems GmbH\StreamDeck') as k:
            return preferido_en(winreg.QueryValueEx(k, 'Devices')[0])
    except Exception: return None

def pagina_menu():
    """Perfil del XL que la app tiene activo (registro) y su pagina actual; si no se puede leer, la eleccion de puente.py."""
    mejor = None
    preferido = perfil_preferido()
    for d in glob.glob(os.path.join(PERFILES, '*.sdProfile')):
        try: man = jload(os.path.join(d, 'manifest.json'))
        except Exception: continue
        nota = (4 if preferido and preferido in os.path.basename(d).upper() else 0) + (
            2 if 'FF088C93' in d.upper() else 0) + (1 if '20GAT' in str((man.get('Device') or {}).get('Model', '')) else 0)
        if mejor is None or nota > mejor[0]: mejor = (nota, d, man)
    if not mejor: raise SystemExit('no encuentro el perfil del Stream Deck en ' + PERFILES)
    _, d, man = mejor
    actual = (man.get('Pages') or {}).get('Current') or ''
    directorios = glob.glob(os.path.join(d, 'Profiles', '*'))
    # Reinstalar desde dentro de un submenú actualiza la carpeta original.
    for pd in directorios:
        try: manifest = jload(os.path.join(pd, 'manifest.json'))
        except (OSError, ValueError): continue
        if any(es_mia(v) for c in manifest.get('Controllers', []) for v in (c.get('Actions') or {}).values()):
            return d, pd
    for pd in directorios:
        if os.path.basename(pd).lower() == actual.lower(): return d, pd
    raise SystemExit('no encuentro la pagina actual del perfil')

def app(arrancar):
    exe = os.path.join(os.environ.get('ProgramFiles', r'C:\Program Files'), 'Elgato', 'StreamDeck', 'StreamDeck.exe')
    if arrancar and os.environ.get('SESSIONNAME'): subprocess.Popen([exe], close_fds=True)
    elif arrancar:
        # Lanzado por ssh (sesion 0): la app tiene que abrirse en el escritorio del usuario, con una tarea interactiva.
        subprocess.run(['schtasks', '/Create', '/TN', 'AdmiraStreamDeckRelanzar', '/TR', '"%s"' % exe, '/SC', 'ONCE', '/ST', '00:00', '/IT', '/F'], capture_output=True)
        r = subprocess.run(['schtasks', '/Run', '/TN', 'AdmiraStreamDeckRelanzar'], capture_output=True, text=True)
        if r.returncode: print('no pude relanzar la app: ' + (r.stderr or r.stdout).strip())
    else:
        subprocess.run(['taskkill', '/IM', 'StreamDeck.exe', '/F'], capture_output=True); time.sleep(2)

PORTADA = 'Images/' + MARCA + '.png'   # la carpeta de este guion se reconoce por su icono
LEGADO = ('Images/admira-controller.png',)   # carpeta antigua (16-nov) que hay que sustituir, no duplicar
def es_mia(v): return any((s.get('Image') or '') in (PORTADA,) + LEGADO for s in (v.get('States') or []))

def accion(nombre, tipo, ajustes_accion, titulo, imagen):
    estado = {'Title': titulo, 'ShowTitle': bool(titulo)}
    if imagen: estado['Image'] = imagen
    return {'ActionID': str(uuid.uuid4()), 'LinkedTitle': False, 'Name': nombre,   # LinkedTitle=false: si no, la app deja la tecla en blanco
            'Plugin': {'Name': nombre, 'UUID': PREFIJO + tipo, 'Version': '1.0'}, 'Resources': None,
            'Settings': ajustes_accion, 'State': 0, 'States': [estado], 'UUID': PREFIJO + tipo}

def abrir(argumentos):
    yo = os.path.abspath(__file__); pyw = os.path.join(os.path.dirname(sys.executable), 'pythonw.exe')
    return accion('Open', 'system.open', {'path': '"%s" "%s" %s' % (pyw, yo, argumentos)}, '', '')

def selector(etiqueta, marcado, idir):
    """Tecla de dos estados (Multi Action Switch): apagada -> al pulsar marca; encendida -> al pulsar desmarca."""
    for m in (False, True): tecla_destino(etiqueta, m).save(os.path.join(idir, 'd%s-%d.png' % (etiqueta, m)))
    t = accion('Multi Action Switch', 'multiactions.routine2', {}, '', '')
    t['Plugin'] = {'Name': 'Multi Action', 'UUID': PREFIJO + 'multiactions', 'Version': '1.0'}
    t['States'] = [{'Image': 'Images/d%s-0.png' % etiqueta, 'ShowTitle': False}, {'Image': 'Images/d%s-1.png' % etiqueta, 'ShowTitle': False}]
    t['State'] = 1 if marcado else 0
    t['Actions'] = [{'Actions': [abrir('--destino %s on' % etiqueta)]}, {'Actions': [abrir('--destino %s off' % etiqueta)]}]
    return t

def subpaginas(directorio):
    """Recorre sólo las páginas adicionales creadas por este generador."""
    try: man = jload(os.path.join(directorio, 'manifest.json'))
    except (OSError, ValueError): return
    for control in man.get('Controllers', []):
        for valor in (control.get('Actions') or {}).values():
            estados = valor.get('States') or []
            if not any(e.get('Image') == 'Images/admira-mas.png' for e in estados):
                continue
            identificador = (valor.get('Settings') or {}).get('ProfileUUID', '')
            if re.fullmatch(r'[0-9a-fA-F-]{36}', identificador):
                hijo = os.path.join(os.path.dirname(directorio), identificador.upper())
                yield from subpaginas(hijo)
                yield hijo


def vivas_activas(a):
    return bool(a.get('teclas_vivas')) and os.path.exists(os.path.join(PLUGIN_DIR, 'manifest.json'))

def accion_viva(pagina, slot, imagen):
    estado = {'ShowTitle': False}
    if imagen:
        estado['Image'] = imagen
    return {'ActionID': str(uuid.uuid4()), 'LinkedTitle': False, 'Name': 'Pieza del Stock',
            'Plugin': {'Name': 'Admira Previos', 'UUID': PLUGIN, 'Version': '1.0.0.0'}, 'Resources': None,
            'Settings': {'pagina': pagina, 'slot': slot}, 'State': 0,
            'States': [estado], 'UUID': PLUGIN + '.pieza'}

def accion_carrusel(tipo, nombre, ajustes):
    acc = accion_viva(0, 0, None)
    # Elgato da prioridad a States.Image sobre setImage. El carrusel siempre lo pinta el plugin.
    acc.update({'Name': nombre, 'Settings': ajustes, 'States': [{'ShowTitle': False}],
                'UUID': PLUGIN + '.' + tipo})
    return acc

def imagenes_carrusel(a):
    """PNG de cada player (marcado/sin marcar), de «Enviar a todos» y de las flechas por página."""
    os.makedirs(VIVAS_IMG, exist_ok=True)
    def guarda(nombre, im):
        ruta = os.path.join(VIVAS_IMG, nombre); tmp = ruta + '.tmp'; im.save(tmp, 'PNG'); os.replace(tmp, ruta)
        return 'vivas/' + nombre
    total = paginas_carrusel(a)
    destinos = []
    for e, grupo in carrusel(a):
        if not e:
            destinos.append(None)
            continue
        if e == LIBERAR:
            off = guarda('liberar-todos.png', tecla_liberar())
            destinos.append({'e': e, 'comando': 'liberar-todos', 'off': off, 'on': off,
                             'confirmar': guarda('liberar-confirmar.png', tecla_liberar(True))})
            continue
        if e == HACKEO:
            off = guarda('hackeo.png', tecla_hackeo())
            destinos.append({'e': e, 'comando': 'hackeo', 'off': off, 'on': off})
            continue
        if e == TERMINATOR:
            off = guarda('terminator.png', tecla_terminator())
            destinos.append({'e': e, 'comando': 'terminator', 'off': off, 'on': off})
            continue
        h = hashlib.sha1(('%s|%s' % (e, grupo)).encode()).hexdigest()[:8]
        if e == TODOS: on, off = tecla_todos(True), tecla_todos(False)
        else: on, off = tecla_destino(e, True, grupo), tecla_destino(e, False, grupo)
        destinos.append({'e': e, 'todos': e == TODOS, 'masivo': grupo != 'Air', 'on': guarda('d-%s-1.png' % h, on), 'off': guarda('d-%s-0.png' % h, off)})
    flechas = [{'izq': guarda('f-izq-%d-%d.png' % (p, total), tecla_flecha(-1, p, total)),
                'der': guarda('f-der-%d-%d.png' % (p, total), tecla_flecha(1, p, total))} for p in range(total)]
    return {'por_fila': POR_FILA, 'destinos': destinos, 'flechas': flechas}

def escribir_vivas(lista, a=None):
    """teclas-vivas.json + un PNG por tecla: lo que el plugin pinta en vivo (sin tocar el perfil ni la app)."""
    os.makedirs(VIVAS_IMG, exist_ok=True)
    trozos = list(paginas(lista))
    planas = [p for pagina in trozos for p in pagina]
    def una(args):
        orden, p = args
        clave = hashlib.sha1(json.dumps([orden, p['id'], p['num'], p['titulo'], p['poster'], p['html']], ensure_ascii=False).encode()).hexdigest()[:16]
        ruta = os.path.join(VIVAS_IMG, clave + '.png')
        if not os.path.exists(ruta):
            tmp = ruta + '.tmp'; tecla(p, orden).save(tmp, 'PNG'); os.replace(tmp, ruta)
        return os.path.basename(ruta)
    with ThreadPoolExecutor(max_workers=6) as workers:
        nombres = list(workers.map(una, enumerate(planas, 1)))
    salida, k = [], 0
    for pagina in trozos:
        salida.append([{'num': p['num'], 'id': p['id'], 'titulo': p['titulo'], 'img': 'vivas/' + nombres[k + j]} for j, p in enumerate(pagina)])
        k += len(pagina)
    ruta = os.path.join(VIVAS_IMG, 'generico.png'); tmp = ruta + '.tmp'
    tecla_generico().save(tmp, 'PNG'); os.replace(tmp, ruta)
    salida[-1].append(dict(GENERICO, img='vivas/generico.png'))   # tecla final: el plugin la pinta y, al pulsarla, manda «generico»
    tmp = VIVAS + '.tmp'
    datos = {'cuando': time.strftime('%Y-%m-%d %H:%M:%S'), 'paginas': salida}
    if a: datos['carrusel'] = imagenes_carrusel(a)
    open(tmp, 'w', encoding='utf-8').write(json.dumps(datos, ensure_ascii=False))
    os.replace(tmp, VIVAS)
    usados = set(nombres)
    for viejo in glob.glob(os.path.join(VIVAS_IMG, '[0-9a-f]*.png')):   # limpieza: solo lo que ya no sale en ninguna tecla
        if os.path.basename(viejo) not in usados and time.time() - os.path.getmtime(viejo) > 600:
            try: os.unlink(viejo)
            except OSError: pass
    try: actualizar_iconos_perfil(lista, a)
    except Exception: pass
    return len(trozos)



def paginas_de_la_carpeta():
    """Menú y páginas (en orden) de la carpeta PortAventuraNeXT ya instalada."""
    perfil, menu = pagina_menu()
    man = jload(os.path.join(menu, 'manifest.json'))
    acts = (man.get('Controllers') or [{}])[0].get('Actions') or {}
    pos = next((k for k, v in acts.items() if es_mia(v)), None)
    if not pos: return menu, []
    hija = ((acts.get(pos) or {}).get('Settings') or {}).get('ProfileUUID')
    if not hija: return menu, []
    raiz = os.path.join(os.path.dirname(menu), str(hija).upper())
    orden, vistos, actual = [], set(), raiz
    while actual and actual not in vistos and os.path.isdir(actual):
        vistos.add(actual); orden.append(actual); siguiente = None
        try: manp = jload(os.path.join(actual, 'manifest.json'))
        except (OSError, ValueError): break
        for control in manp.get('Controllers', []):
            for valor in (control.get('Actions') or {}).values():
                if any(e.get('Image') == 'Images/admira-mas.png' for e in (valor.get('States') or [])):
                    ident = (valor.get('Settings') or {}).get('ProfileUUID', '')
                    if re.fullmatch(r'[0-9a-fA-F-]{36}', ident):
                        siguiente = os.path.join(os.path.dirname(actual), ident.upper())
        actual = siguiente
    return menu, orden


def actualizar_iconos_perfil(lista, a=None):
    """Copia los PNG vivos a las Images del perfil (teclas de pieza y portada de la carpeta) para que el
    previo de la app de Elgato y de la tecla del menú sigan al último #streamdeck, sin reiniciar la app."""
    if os.name != 'nt' or not lista: return 0
    try: menu, paginas_dir = paginas_de_la_carpeta()
    except Exception: return 0
    if not paginas_dir or not os.path.exists(VIVAS): return 0
    try: vivas = json.load(open(VIVAS, encoding='utf-8'))
    except (OSError, ValueError): return 0
    copiadas = 0
    def copia(origen, destino):
        nonlocal copiadas
        if not origen or not os.path.exists(origen): return
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        tmp = destino + '.tmp'
        shutil.copyfile(origen, tmp); os.replace(tmp, destino); copiadas += 1
    # Portada de la carpeta en el menú = primer previo (lo último etiquetado #streamdeck).
    primera = ((vivas.get('paginas') or [[]])[0] or [{}])[0]
    if primera.get('img'):
        copia(os.path.join(AQUI, primera['img']) if not os.path.isabs(primera['img']) else primera['img'],
              os.path.join(menu, PORTADA.replace('/', os.sep)))
    for i, pagina in enumerate(vivas.get('paginas') or []):
        if i >= len(paginas_dir): break
        idir = os.path.join(paginas_dir[i], 'Images')
        for n, pieza in enumerate(pagina, 1):
            img = pieza.get('img') or ''
            origen = os.path.join(AQUI, img) if img and not os.path.isabs(img) else img
            if pieza.get('generico'):
                copia(origen, os.path.join(idir, 'generico.png'))
            else:
                copia(origen, os.path.join(idir, 'p%02d.png' % n))
    return copiadas


def escribir_paginas(a, padre, ids, hojas):
    sel = seleccion(a)
    for i, ((img, lista), identificador) in enumerate(zip(hojas, ids)):
        pd = os.path.join(padre, identificador.upper())
        idir = os.path.join(pd, 'Images')
        os.makedirs(idir)
        img.crop((0, 0, PX, PX)).save(os.path.join(idir, 'volver.png'))
        acciones = {'0,0': accion('Parent Folder', 'profile.backtoparent', {}, '', 'Images/volver.png')}
        vivas = vivas_activas(a)
        ultima = i + 1 == len(ids)
        huecos = (LIMITE_PAGINA if ultima else LIMITE_PAGINA - 1) if vivas else len(lista)   # en la última, tras las piezas va «Volver al player genérico»
        for n, pos in enumerate(posiciones(huecos), 1):
            c, f = [int(x) for x in pos.split(',')]
            nombre = 'p%02d.png' % n
            img.crop((c * PX, f * PX, (c + 1) * PX, (f + 1) * PX)).save(os.path.join(idir, nombre))
            if vivas:   # tecla del plugin: la imagen y la pieza las pone él en vivo desde teclas-vivas.json
                # La página Terminator reutiliza las teclas vivas de la primera página.
                # Una imagen guardada en el perfil prevalece sobre la imagen del plugin.
                acciones[pos] = accion_viva(i, n, None if i == 0 else 'Images/' + nombre)
            else:
                acciones[pos] = abrir('--saltar %d' % lista[n - 1]['num'])
                acciones[pos]['States'][0]['Image'] = 'Images/' + nombre
        if not vivas and ultima:
            pos = posiciones(len(lista) + 1)[-1]; c, f = [int(x) for x in pos.split(',')]
            img.crop((c * PX, f * PX, (c + 1) * PX, (f + 1) * PX)).save(os.path.join(idir, 'generico.png'))
            acciones[pos] = abrir('--generico'); acciones[pos]['States'][0]['Image'] = 'Images/generico.png'
        if i == 0 and vivas:   # carrusel de players: flechas y 6 huecos que el plugin pinta y pagina sin reiniciar la app
            for c in range(COLS):
                pos = '%d,%d' % (c, ROWS - 1)
                if c == 0 or c == COLS - 1:
                    acciones[pos] = accion_carrusel('flecha', 'Players ‹ ›', {'dir': -1 if c == 0 else 1})
                else:
                    acciones[pos] = accion_carrusel('destino', 'Player', {'slot': c})
        elif i == 0:
            for n, (e, _) in enumerate(a['destinos'][:COLS]):
                acciones['%d,%d' % (n, ROWS - 1)] = selector(e, sel[e], idir)
        if i + 1 < len(ids):
            img.crop(((COLS - 1) * PX, (ROWS - 2) * PX, COLS * PX, (ROWS - 1) * PX)).save(os.path.join(idir, 'admira-mas.png'))
            acciones['%d,%d' % (COLS - 1, ROWS - 2)] = accion(
                'Create Folder', 'profile.openchild', {'ProfileUUID': ids[i + 1]}, '', 'Images/admira-mas.png')
        nombre = a['titulo'] if not i else '%s · %s' % (a['titulo'], i + 1)
        jsave(os.path.join(pd, 'manifest.json'), {'Controllers': [{'Actions': acciones, 'Type': 'Keypad'}], 'Icon': '', 'Name': nombre})


def instalar(a):
    if os.name != 'nt': raise SystemExit('--instalar solo funciona en el Windows del Stream Deck')
    hojas, _ = atlas(a)
    if not any(lista for _, lista in hojas):
        raise SystemExit('No hay piezas lanzables; se conserva el perfil instalado.')
    perfil, menu = pagina_menu()
    man_menu = os.path.join(menu, 'manifest.json')
    pm = jload(man_menu)
    acts = (pm.get('Controllers') or [{}])[0].setdefault('Actions', {})
    pos = next((k for k, v in acts.items() if es_mia(v)), None)
    hija = ((acts.get(pos) or {}).get('Settings') or {}).get('ProfileUUID') if pos else None
    if not pos:
        pos = a['tecla_menu'] if a['tecla_menu'] and a['tecla_menu'] not in acts else next(
            ('%d,%d' % (c, f) for f in range(ROWS) for c in range(COLS) if '%d,%d' % (c, f) not in acts), None)
        if not pos: raise SystemExit('no queda ninguna tecla libre en el menu')
    raiz = (hija or str(uuid.uuid4())).lower()
    padre = os.path.dirname(menu)
    anterior = os.path.join(padre, raiz.upper())
    adicionales = list(reversed(list(subpaginas(anterior))))
    antiguas = adicionales + [anterior]
    ids = [raiz] + [os.path.basename(ruta).lower() for ruta in adicionales[:len(hojas) - 1]]
    ids.extend(str(uuid.uuid4()) for _ in range(len(hojas) - len(ids)))

    with tempfile.TemporaryDirectory(prefix='admira-stream-deck-', dir=os.path.dirname(perfil)) as temporal:
        nuevas = os.path.join(temporal, 'nuevas')
        guardadas = os.path.join(temporal, 'anteriores')
        os.makedirs(guardadas)
        escribir_paginas(a, nuevas, ids, hojas)
        portada = hojas[0][0].crop((PX, 0, 2 * PX, PX))
        carpeta = accion('Create Folder', 'profile.openchild', {'ProfileUUID': ids[0]}, a['titulo'], PORTADA)
        carpeta['States'][0].update({'FontFamily': '', 'FontSize': 8, 'FontStyle': '', 'FontUnderline': False, 'OutlineThickness': 2, 'TitleAlignment': 'bottom', 'TitleColor': '#ffffff'})
        acts[pos] = carpeta
        portada_menu = os.path.join(menu, PORTADA)
        portada.save(os.path.join(temporal, 'portada.png'))
        jsave(os.path.join(temporal, 'menu.json'), pm)
        app(False)
        movidas, instaladas = [], []
        try:
            os.makedirs(COPIAS, exist_ok=True)
            copia = shutil.make_archive(os.path.join(COPIAS, 'perfil-' + time.strftime('%Y%m%d-%H%M%S')), 'zip', perfil)
            for origen in antiguas + [portada_menu, man_menu]:
                if os.path.exists(origen):
                    destino = os.path.join(guardadas, os.path.basename(origen))
                    os.replace(origen, destino)
                    movidas.append((origen, destino))
            for origen, destino in [(os.path.join(nuevas, i.upper()), os.path.join(padre, i.upper())) for i in ids] + [
                    (os.path.join(temporal, 'portada.png'), portada_menu), (os.path.join(temporal, 'menu.json'), man_menu)]:
                os.makedirs(os.path.dirname(destino), exist_ok=True)
                os.replace(origen, destino)
                instaladas.append(destino)
        except Exception:
            for destino in reversed(instaladas):
                if os.path.isdir(destino): shutil.rmtree(destino)
                else: os.unlink(destino)
            for origen, destino in reversed(movidas):
                os.replace(destino, origen)
            raise
        finally:
            app(True)
    print('Instaladas %d piezas en %d páginas. Copia del perfil: %s' % (sum(len(lista) for _, lista in hojas), len(hojas), copia))


def quitar():
    if os.name != 'nt': raise SystemExit('--quitar solo funciona en el Windows del Stream Deck')
    _, menu = pagina_menu(); man_menu = os.path.join(menu, 'manifest.json'); pm = jload(man_menu)
    acts = (pm.get('Controllers') or [{}])[0].get('Actions') or {}
    pos = next((k for k, v in acts.items() if es_mia(v)), None)
    if not pos: print('no habia nada instalado'); return
    app(False)
    hija = (acts[pos].get('Settings') or {}).get('ProfileUUID')
    if hija:
        carpeta = os.path.join(os.path.dirname(menu), hija.upper())
        for destino in list(subpaginas(carpeta)) + [carpeta]:
            shutil.rmtree(destino, ignore_errors=True)
    del acts[pos]; jsave(man_menu, pm); app(True)
    print('quitada la carpeta de la tecla ' + pos)

ESTADO = os.path.join(AQUI, 'previos-estado.json')
COPIAS_MAX = 12

def firma(a, lista):
    """Lo que cambia las teclas: piezas (orden, número, título, póster) y destinos."""
    return json.dumps([[p['id'], p['num'], p['titulo'], p['poster'], bool(p['html'])] for p in lista]
                      + [list(d) for d in a.get('destinos') or []], ensure_ascii=False)

def podar_copias():
    copias = sorted(glob.glob(os.path.join(COPIAS, 'perfil-2*.zip')))
    for vieja in copias[:-COPIAS_MAX]:
        try: os.unlink(vieja)
        except OSError: pass

def estructura(a, lista):
    """Lo único que obliga a reescribir el perfil (y reiniciar la app) con teclas vivas: nº de páginas y destinos."""
    return json.dumps([len(list(paginas(lista))), [list(d) for d in a.get('destinos') or []]])

def sincronizar(a, instalar_fn=None):
    """Con el plugin: reescribe teclas-vivas.json (la tecla cambia al momento) y solo reinstala si cambia la estructura.
    Sin plugin: reinstala la carpeta si cambia la lista de piezas. Sin red o sin piezas no toca nada."""
    try: lista, _ = piezas(a)
    except Exception as e: return {'ok': False, 'cambio': False, 'error': str(e)[:200]}
    if not lista: return {'ok': False, 'cambio': False, 'error': 'sin piezas lanzables'}
    nueva = firma(a, lista)
    try: estado = json.load(open(ESTADO, encoding='utf-8'))
    except (OSError, ValueError): estado = {}
    vivas = vivas_activas(a)
    forma = estructura(a, lista) if vivas else None
    if nueva == estado.get('firma') and (not vivas or (estado.get('estructura') == forma and os.path.exists(VIVAS))):
        return {'ok': True, 'cambio': False, 'piezas': len(lista)}
    reinicio = not vivas or estado.get('estructura') != forma
    if vivas: escribir_vivas(lista, a)
    if reinicio: (instalar_fn or instalar)(a)
    open(ESTADO, 'w', encoding='utf-8').write(json.dumps({'firma': nueva, 'estructura': forma, 'cuando': time.strftime('%Y-%m-%d %H:%M:%S'),
                                                          'piezas': len(lista)}, ensure_ascii=False))
    if reinicio: podar_copias()
    return {'ok': True, 'cambio': True, 'piezas': len(lista), 'vivo': vivas and not reinicio}

def vigilar(a):
    """Proceso residente: pregunta al Stock y a la playlist cada pocos segundos con peticiones condicionales
    (ETag → 304 sin cuerpo) y sincroniza en cuanto algo cambia. Sustituye a la tarea de cada 3 minutos."""
    etags = {}
    def cambiado(url):
        h = dict(UA)
        if etags.get(url): h['If-None-Match'] = etags[url]
        try:
            with urllib.request.urlopen(urllib.request.Request(url + ('&' if '?' in url else '?') + 't=%d' % int(time.time() * 1000), headers=h), timeout=10) as r:
                nueva = r.headers.get('ETag') or hashlib.sha1(r.read()).hexdigest()
        except urllib.error.HTTPError as e:
            if e.code == 304: return False
            raise
        antes = etags.get(url); etags[url] = nueva
        return nueva != antes
    registro = os.path.join(AQUI, 'previos-sincro.log')
    ciclos = 0
    while True:
        a = a or ajustes()
        try:
            a = ajustes()
            ciclos += 1
            # Cada minuto (12 × 5 s) se sincroniza aunque el ETag no cambie: un póster nuevo a veces no altera el ETag del índice.
            if any([cambiado(STOCK), cambiado(a['playlist'])]) or ciclos % 12 == 0:
                t0 = time.time(); r = sincronizar(a); r['segundos'] = round(time.time() - t0, 1)
                if r.get('cambio') or not r.get('ok'):
                    with open(registro, 'a', encoding='utf-8') as log:
                        log.write('%s %s\n' % (time.strftime('%Y-%m-%d %H:%M:%S'), json.dumps(r, ensure_ascii=False)))
        except Exception as e:
            try:
                with open(registro, 'a', encoding='utf-8') as log:
                    log.write('%s vigilar: %s\n' % (time.strftime('%Y-%m-%d %H:%M:%S'), str(e)[:200]))
            except OSError: pass
        time.sleep(max(2, int(a.get('vigilar_segundos') or 5)))

def main():
    a = ajustes(); arg = sys.argv[1:]
    if '--sincronizar' in arg:
        r = sincronizar(a)
        try:
            with open(os.path.join(AQUI, 'previos-sincro.log'), 'a', encoding='utf-8') as log:
                log.write('%s %s\n' % (time.strftime('%Y-%m-%d %H:%M:%S'), json.dumps(r, ensure_ascii=False)))
        except OSError: pass
        print(json.dumps(r, ensure_ascii=False)); return
    if '--vigilar' in arg: vigilar(a); return
    if '--vivas' in arg: print(escribir_vivas(piezas(a)[0], a), 'páginas'); return
    if '--png-fila' in arg:
        raiz, extension = os.path.splitext(arg[arg.index('--png-fila') + 1])
        for pagina in range(paginas_carrusel(a)):
            destino = '%s-%d%s' % (raiz, pagina + 1, extension); fila_carrusel(a, pagina).save(destino); print(destino)
        return
    if '--generico' in arg:
        print(json.dumps(generico(a), ensure_ascii=False)); return
    if '--hackeo' in arg:
        print(json.dumps(hackeo(a), ensure_ascii=False)); return
    if '--liberar-estado' in arg:
        destinos = arg[arg.index('--liberar-estado') + 1:]
        if not destinos or len(set(destinos)) != len(destinos) or any(d not in LIBERAR_VIGILANTES for d in destinos):
            raise SystemExit('Destinos de liberación incorrectos')
        bloqueo = threading.Lock()
        def progreso(vigilante, resultado):
            with bloqueo:
                print(json.dumps({'destino': vigilante, 'estado': resultado['estado']}), flush=True)
        liberar_todos(destinos, progreso, a.get('verificar_verticales') or [])
        return
    if '--liberar-todos' in arg:
        print(json.dumps(liberar_todos(), ensure_ascii=False)); return
    if '--comprobar-previos' in arg:
        sel = seleccion(a)
        pantallas = [p for e, p in a['destinos'] if sel.get(e)]
        informe = comprobar_catalogo_compartido(pantallas)[1] if a.get('catalogo_compartido') else comprobar_previos(pantallas)
        print(json.dumps(informe, ensure_ascii=False)); return
    if '--saltar' in arg:
        print(json.dumps(saltar(arg[arg.index('--saltar') + 1], a), ensure_ascii=False)); return
    if '--destino' in arg:
        i = arg.index('--destino'); print(json.dumps(marcar(a, arg[i + 1], arg[i + 2] != 'off'))); return
    if '--png' in arg:
        salida = arg[arg.index('--png') + 1]
        hojas, nombre = atlas(a)
        raiz, extension = os.path.splitext(salida)
        for n, (img, lista) in enumerate(hojas, 1):
            destino = salida if n == 1 else '%s-%d%s' % (raiz, n, extension)
            img.save(destino)
            print('«%s», página %d: %d piezas -> %s' % (nombre, n, len(lista), destino))
            for p in lista: print(' play%s  %s' % (p['num'], p['titulo']))
        return
    if '--instalar' in arg: instalar(a); return
    if '--quitar' in arg: quitar(); return
    print('uso: previos.py --png fichero.png | --instalar | --sincronizar | --quitar | --saltar <num> | --destino <01> on|off')

if __name__ == '__main__': main()
