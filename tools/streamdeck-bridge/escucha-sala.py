#!/usr/bin/python3
# AdmiraDesk · escucha de la SALA TERMINATOR en el MBP14 (26-nov-2026). Mismo contrato que escucha-mac.py:
# sondea la cola GET api.admira.store/locations/cmd?id=<pantalla>-vigilante de la Philips 86" y de la Pizarra
# y, con `abrir-<contenido>`, abre ese contenido en Chrome (kiosco, sin barra ni puntero encima) en su monitor.
# Solo abre lo que está en la lista blanca de lanzadera.json (sala.contenidos): la cola es pública y una orden
# no puede traer una URL propia. `cerrar` cierra el Chrome de esa pantalla. Nunca toca otras ventanas.
# La sala es de Elon y Trinity: NO se instala sin su visto bueno.
#   escucha-sala.py --prueba abrir-canal Philips   (dice qué haría, sin abrir nada)
#   escucha-sala.py --instalar · --quitar
import json, os, subprocess, sys, time, urllib.request

AQUI = os.path.dirname(os.path.abspath(__file__))
COLA = 'https://api.admira.store/locations/cmd?id=%s'
# Fuente única: el lanzadera.json publicado en admira.store (el mismo que usan el XL y el gemelo). Se guarda la
# última copia buena para arrancar sin red.
LANZADERA = os.environ.get('ADMIRADESK_LANZADERA') or 'https://www.admira.store/control/admiradesk/lanzadera.json'
ETIQUETA = 'com.admira.admiradesk.sala'
PLIST = os.path.expanduser('~/Library/LaunchAgents/%s.plist' % ETIQUETA)
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
PERFILES = os.path.expanduser('~/admira-sala')

CACHE = os.path.join(PERFILES, 'lanzadera.json')

def cargar(ruta=LANZADERA):
    if ruta.startswith('https://'):
        try:
            with urllib.request.urlopen(urllib.request.Request(ruta, headers={'User-Agent': 'admira-escucha-sala', 'Accept': 'application/json'}), timeout=10) as x:
                cfg = json.load(x)
            os.makedirs(PERFILES, exist_ok=True); json.dump(cfg, open(CACHE, 'w', encoding='utf-8'), ensure_ascii=False)
        except Exception:
            cfg = json.load(open(CACHE, encoding='utf-8'))
    else:
        cfg = json.load(open(ruta, encoding='utf-8'))
    pantallas = {d['pantalla']: d for d in cfg['carruseles']['sala']['destinos']}
    return pantallas, cfg['sala']['contenidos']

def resolver(cmd, pantalla, pantallas, contenidos):
    """Orden -> ('abrir', url) | ('cerrar', None) | (None, motivo). Solo lista blanca."""
    if pantalla not in pantallas: return None, 'pantalla desconocida'
    if cmd == 'cerrar': return 'cerrar', None
    if not cmd.startswith('abrir-'): return None, 'orden desconocida'
    c = contenidos.get(cmd[6:])
    if not c: return None, 'contenido fuera de la lista blanca'
    url = c['url'].replace('{pantalla}', pantalla)
    if not url.startswith('https://'): return None, 'url no https'
    return 'abrir', url

def marcos():
    """Pantallas de macOS (NSScreen) en coordenadas de ventana: [(x, y, ancho, alto)], la principal primero."""
    js = "ObjC.import('AppKit');var s=$.NSScreen.screens,h=s.objectAtIndex(0).frame.size.height,o=[];" \
         "for(var i=0;i<s.count;i++){var f=s.objectAtIndex(i).frame;o.push([f.origin.x,h-f.origin.y-f.size.height,f.size.width,f.size.height]);}JSON.stringify(o)"
    r = subprocess.run(['osascript', '-l', 'JavaScript', '-e', js], capture_output=True, text=True)
    return json.loads(r.stdout or '[]')

def perfil(pantalla): return os.path.join(PERFILES, pantalla)

def cerrar(pantalla):
    subprocess.run(['pkill', '-f', '--user-data-dir=' + perfil(pantalla)], capture_output=True)

def abrir(pantalla, url, monitor):
    m = marcos()
    if monitor - 1 >= len(m): return 'monitor %d no conectado (hay %d)' % (monitor, len(m))
    x, y, w, h = [int(v) for v in m[monitor - 1]]
    cerrar(pantalla); time.sleep(1)
    os.makedirs(perfil(pantalla), exist_ok=True)
    subprocess.Popen([CHROME, '--user-data-dir=' + perfil(pantalla), '--no-first-run', '--no-default-browser-check',
                      '--window-position=%d,%d' % (x, y), '--window-size=%d,%d' % (w, h), '--kiosk', '--app=' + url],
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    return 'abierto en el monitor %d' % monitor

def ordenes(ident):
    r = urllib.request.Request(COLA % ident, headers={'User-Agent': 'admira-escucha-sala'})
    with urllib.request.urlopen(r, timeout=8) as x: return json.load(x).get('commands') or []

def bucle():
    pantallas, contenidos = cargar()
    vistos = {p: None for p in pantallas}
    print(time.strftime('%F %T'), 'escuchando', ', '.join(p + '-vigilante' for p in pantallas), flush=True)
    while True:
        for p, d in pantallas.items():
            try:
                cids = [(int(c.get('cid') or 0), str(c.get('cmd') or '')) for c in ordenes(p + '-vigilante')]
                if vistos[p] is None: vistos[p] = max([c for c, _ in cids] or [0])   # lo que ya había no se ejecuta
                for cid, cmd in sorted(cids):
                    if cid <= vistos[p]: continue
                    vistos[p] = cid
                    que, url = resolver(cmd, p, pantallas, contenidos)
                    if que == 'abrir': print(time.strftime('%F %T'), p, cmd, '->', abrir(p, url, int(d.get('monitor') or 2)), flush=True)
                    elif que == 'cerrar': cerrar(p); print(time.strftime('%F %T'), p, 'cerrado', flush=True)
                    else: print(time.strftime('%F %T'), p, cmd, 'ignorada:', url, flush=True)
            except Exception as e:
                print(time.strftime('%F %T'), p, 'error', str(e)[:120], flush=True)
        time.sleep(2)

def instalar():
    open(PLIST, 'w').write('''<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>Label</key><string>%s</string>
<key>ProgramArguments</key><array><string>/usr/bin/python3</string><string>%s</string></array>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
<key>StandardOutPath</key><string>/tmp/admiradesk-sala.log</string><key>StandardErrorPath</key><string>/tmp/admiradesk-sala.log</string>
</dict></plist>
''' % (ETIQUETA, os.path.abspath(__file__)))
    subprocess.run(['launchctl', 'bootout', 'gui/%d/%s' % (os.getuid(), ETIQUETA)], capture_output=True)
    subprocess.run(['launchctl', 'bootstrap', 'gui/%d' % os.getuid(), PLIST], capture_output=True)
    print('instalada la escucha de la sala')

def quitar():
    subprocess.run(['launchctl', 'bootout', 'gui/%d/%s' % (os.getuid(), ETIQUETA)], capture_output=True)
    if os.path.exists(PLIST): os.remove(PLIST)
    print('quitada')

if __name__ == '__main__':
    if '--prueba' in sys.argv:
        i = sys.argv.index('--prueba'); cmd, e = sys.argv[i + 1], sys.argv[i + 2]
        pantallas, contenidos = cargar()
        p = next((k for k, d in pantallas.items() if d['e'].lower() == e.lower()), e)
        print(resolver(cmd, p, pantallas, contenidos))
    elif '--instalar' in sys.argv: instalar()
    elif '--quitar' in sys.argv: quitar()
    else: bucle()
