#!/usr/bin/python3
# Escucha de arranque del player en un Mac (mismo contrato que el vigilante de los AdmiraNeXT de Windows):
# sondea su propia cola GET api.admira.store/locations/cmd?id=<maquina>-vigilante y, con la orden `start`,
# pone en marcha AdmiraSignageMac y lo trae al frente. Cerrar el player sigue siendo Escape en el propio Mac.
# Pantallas (plan diario 23-dic-2026, aprobado por Carlos): `cenicienta` apaga las pantallas (pmset displaysleepnow)
# SIN suspender el equipo ni cerrar agentes ni players; `trompeta` las despierta (caffeinate -u -t 2).
# Cada orden se acusa en POST …/locations/cmd/ack (executed · failed), como los players;
# las órdenes que esta escucha no conoce no se acusan, por si otra escucha de la misma cola las atiende.
# Lo usan los selectores MBP14/MBP16 del Stream Deck (previos.py) para mandar el player a un Mac que no lo tiene abierto.
# Instalar: escucha-mac.py --instalar   ·   quitar: escucha-mac.py --quitar
import json, os, subprocess, sys, time, urllib.request

COLA = 'https://api.admira.store/locations/cmd?id=%s'
ACUSE = 'https://api.admira.store/locations/cmd/ack'
ETIQUETA = 'tv.admira.signage.escucha'
PLIST = os.path.expanduser('~/Library/LaunchAgents/%s.plist' % ETIQUETA)
PLAYER = 'tv.admira.signage.mac'

def maquina():
    r = subprocess.run(['defaults', 'read', PLAYER, 'screen'], capture_output=True, text=True)
    return (r.stdout.strip() or subprocess.run(['scutil', '--get', 'LocalHostName'], capture_output=True, text=True).stdout.strip()).lower()

def identidades():
    """Colas que escucha: la de su pantalla (`<screen>-vigilante`) y, si se llama distinto, la del equipo
    (`<LocalHostName>-vigilante`, p. ej. `macmini-vigilante` en el Mac Mini, cuya pantalla es `admiranext-mupi`)."""
    equipo = subprocess.run(['scutil', '--get', 'LocalHostName'], capture_output=True, text=True).stdout.strip().lower()
    return list(dict.fromkeys(x + '-vigilante' for x in (maquina(), equipo) if x))

def ordenes(ident):
    r = urllib.request.Request(COLA % ident, headers={'User-Agent': 'admira-escucha-mac'})
    with urllib.request.urlopen(r, timeout=8) as x: return json.load(x).get('commands') or []

def arrancar():
    """Pone el player en marcha y SIEMPRE lo trae al frente: arrancado por launchd se queda detras de las demas ventanas."""
    como = 'ya estaba'
    if subprocess.run(['pgrep', '-x', 'AdmiraSignageMac'], capture_output=True).returncode != 0:
        servicio = 'gui/%d/%s' % (os.getuid(), PLAYER); como = 'open'
        if subprocess.run(['launchctl', 'print', servicio], capture_output=True).returncode == 0:
            subprocess.run(['launchctl', 'kickstart', servicio], capture_output=True); como = 'kickstart'; time.sleep(2)
    subprocess.run(['open', '-a', 'AdmiraSignageMac'], capture_output=True)
    return como + ' + al frente'

def cenicienta():
    """Apaga las pantallas y nada más: ni sleepnow ni cierre de apps; los agentes y el player siguen vivos."""
    r = subprocess.run(['pmset', 'displaysleepnow'], capture_output=True, text=True, timeout=10)
    if r.returncode != 0: raise RuntimeError('pmset rc=%d' % r.returncode)
    return 'pantallas apagadas'

def trompeta():
    """Despierta las pantallas con una afirmación de actividad de usuario de 2 s."""
    r = subprocess.run(['caffeinate', '-u', '-t', '2'], capture_output=True, text=True, timeout=10)
    if r.returncode != 0: raise RuntimeError('caffeinate rc=%d' % r.returncode)
    return 'pantallas despiertas'

ORDENES = {'start': arrancar, 'cenicienta': cenicienta, 'trompeta': trompeta}

def acusar(ident, orden, status):
    cuerpo = {'id': ident, 'screen': ident, 'cid': orden.get('cid'), 'action': orden.get('action'),
              'cmd': orden.get('cmd'), 'status': status, 'queuedAt': orden.get('queuedAt') or orden.get('ts')}
    r = urllib.request.Request(ACUSE, data=json.dumps(cuerpo).encode(), method='POST',
                               headers={'User-Agent': 'admira-escucha-mac', 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(r, timeout=8) as x: x.read()
    except Exception as e:
        print(time.strftime('%F %T'), 'acuse sin enviar', str(e)[:120], flush=True)

def ejecutar(ident, orden):
    cmd = str(orden.get('cmd') or '')
    hacer = ORDENES.get(cmd)
    if not hacer: return None   # otra orden de la cola (p. ej. `quit`): no es de esta escucha y no se acusa
    try:
        print(time.strftime('%F %T'), cmd, '->', hacer(), flush=True); status = 'executed'
    except Exception as e:
        print(time.strftime('%F %T'), cmd, 'falló', str(e)[:120], flush=True); status = 'failed'
    acusar(ident, orden, status)
    return status

def bucle():
    idents = identidades(); visto = {}
    print(time.strftime('%F %T'), 'escuchando', ', '.join(idents), flush=True)
    while True:
        for ident in idents:
            try:
                cola = sorted(((int(c.get('cid') or 0), c) for c in ordenes(ident)), key=lambda x: x[0])
                if ident not in visto: visto[ident] = max([c for c, _ in cola] or [0])   # lo que ya habia en la cola al arrancar no se ejecuta
                for cid, orden in cola:
                    if cid <= visto[ident]: continue
                    visto[ident] = cid
                    ejecutar(ident, orden)
            except Exception as e:
                print(time.strftime('%F %T'), ident, 'error', str(e)[:120], flush=True)
        time.sleep(3)

def instalar():
    yo = os.path.abspath(__file__)
    open(PLIST, 'w').write('''<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>%s</string>
<key>ProgramArguments</key><array><string>/usr/bin/python3</string><string>%s</string></array>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
<key>StandardOutPath</key><string>/tmp/admira-escucha-mac.log</string>
<key>StandardErrorPath</key><string>/tmp/admira-escucha-mac.log</string>
</dict></plist>
''' % (ETIQUETA, yo))
    subprocess.run(['launchctl', 'bootout', 'gui/%d/%s' % (os.getuid(), ETIQUETA)], capture_output=True)
    r = subprocess.run(['launchctl', 'bootstrap', 'gui/%d' % os.getuid(), PLIST], capture_output=True, text=True)
    print('instalada la escucha %s %s' % (', '.join(identidades()), r.stderr.strip()))

def quitar():
    subprocess.run(['launchctl', 'bootout', 'gui/%d/%s' % (os.getuid(), ETIQUETA)], capture_output=True)
    if os.path.exists(PLIST): os.remove(PLIST)
    print('quitada')

if __name__ == '__main__':
    if '--instalar' in sys.argv: instalar()
    elif '--quitar' in sys.argv: quitar()
    else: bucle()
