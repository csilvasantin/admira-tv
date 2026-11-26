# AdmiraDesk · página nueva «AdmiraDesk» en el perfil del Stream Deck XL (AdmiraNeXT01), 26-nov-2026.
# Añade UNA página al final del perfil con las 32 teclas de la acción com.admira.admiradesk.tecla (el plugin las
# pinta y ejecuta desde lanzadera.json). No modifica ninguna página existente: solo añade su id a Pages.Pages del
# manifiesto del perfil y crea su carpeta. Antes guarda una copia zip del perfil en copias-perfil/.
#   python admiradesk-pagina.py --ver        plan, sin tocar nada
#   python admiradesk-pagina.py --instalar   cierra la app de Elgato, añade la página y la vuelve a abrir
#   python admiradesk-pagina.py --quitar     quita la página (y solo ella)
# NECESITA EL VISTO BUENO DE NEO (AdmiraNeXT01 es su equipo) antes de --instalar.
import glob, json, os, shutil, sys, time, uuid

PERFILES = os.path.join(os.environ.get('APPDATA', ''), 'Elgato', 'StreamDeck', 'ProfilesV3')
AQUI = os.path.dirname(os.path.abspath(__file__))
COPIAS = os.path.join(AQUI, 'copias-perfil')
NOMBRE = 'AdmiraDesk'
ACCION = 'com.admira.admiradesk.tecla'
COLS, ROWS = 8, 4

def jload(p): return json.load(open(p, encoding='utf-8-sig'))
def jsave(p, d): open(p, 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False))

def perfil_xl(raiz=PERFILES):
    mejor = None
    for d in glob.glob(os.path.join(raiz, '*.sdProfile')):
        try: man = jload(os.path.join(d, 'manifest.json'))
        except Exception: continue
        nota = (2 if 'FF088C93' in d.upper() else 0) + (1 if '20GAT' in str((man.get('Device') or {}).get('Model', '')) else 0)
        if mejor is None or nota > mejor[0]: mejor = (nota, d, man)
    if not mejor: raise SystemExit('no encuentro el perfil del Stream Deck XL en ' + raiz)
    return mejor[1], mejor[2]

def tecla():
    return {'ActionID': str(uuid.uuid4()), 'LinkedTitle': False, 'Name': 'Tecla AdmiraDesk',
            'Plugin': {'Name': 'AdmiraDesk', 'UUID': 'com.admira.admiradesk', 'Version': '1.0'}, 'Resources': None,
            'Settings': {}, 'State': 0, 'States': [{'ShowTitle': False}], 'UUID': ACCION}

def manifiesto_pagina():
    return {'Controllers': [{'Actions': {'%d,%d' % (c, f): tecla() for f in range(ROWS) for c in range(COLS)}, 'Type': 'Keypad'}],
            'Icon': '', 'Name': NOMBRE}

def es_admiradesk(dir_pagina):
    try: return jload(os.path.join(dir_pagina, 'manifest.json')).get('Name') == NOMBRE
    except Exception: return False

def existente(perfil, man):
    for pid in (man.get('Pages') or {}).get('Pages') or []:
        pd = os.path.join(perfil, 'Profiles', pid.upper())
        if es_admiradesk(pd): return pid, pd
    return None, None

def instalar(raiz=PERFILES, app=None):
    perfil, man = perfil_xl(raiz)
    pid, pd = existente(perfil, man)
    if pid: return 'ya estaba: ' + pid
    os.makedirs(COPIAS, exist_ok=True)
    copia = shutil.make_archive(os.path.join(COPIAS, 'perfil-admiradesk-' + time.strftime('%Y%m%d-%H%M%S')), 'zip', perfil)
    nuevo = str(uuid.uuid4())
    if app: app(False)
    try:
        os.makedirs(os.path.join(perfil, 'Profiles', nuevo.upper()))
        jsave(os.path.join(perfil, 'Profiles', nuevo.upper(), 'manifest.json'), manifiesto_pagina())
        pages = man.setdefault('Pages', {}); pages.setdefault('Pages', []).append(nuevo)   # al final: Current/Default no cambian
        jsave(os.path.join(perfil, 'manifest.json'), man)
    finally:
        if app: app(True)
    return 'instalada %s · copia %s' % (nuevo, copia)

def quitar(raiz=PERFILES, app=None):
    perfil, man = perfil_xl(raiz)
    pid, pd = existente(perfil, man)
    if not pid: return 'no estaba'
    if app: app(False)
    try:
        man['Pages']['Pages'] = [p for p in man['Pages']['Pages'] if p != pid]
        if (man['Pages'].get('Current') or '').lower() == pid.lower(): man['Pages']['Current'] = man['Pages'].get('Default') or man['Pages']['Pages'][0]
        jsave(os.path.join(perfil, 'manifest.json'), man)
        shutil.rmtree(pd)
    finally:
        if app: app(True)
    return 'quitada ' + pid

def app_elgato(arrancar):
    import subprocess
    exe = os.path.join(os.environ.get('ProgramFiles', r'C:\Program Files'), 'Elgato', 'StreamDeck', 'StreamDeck.exe')
    if arrancar: subprocess.Popen([exe], close_fds=True)
    else: subprocess.run(['taskkill', '/IM', 'StreamDeck.exe', '/F'], capture_output=True); time.sleep(2)

if __name__ == '__main__':
    if '--ver' in sys.argv:
        perfil, man = perfil_xl(); pid, _ = existente(perfil, man)
        print('perfil', os.path.basename(perfil), '· páginas', len((man.get('Pages') or {}).get('Pages') or []), '· AdmiraDesk', pid or 'no instalada')
    elif '--instalar' in sys.argv:
        if os.name != 'nt': raise SystemExit('--instalar solo en el Windows del Stream Deck')
        print(instalar(app=app_elgato))
    elif '--quitar' in sys.argv:
        if os.name != 'nt': raise SystemExit('--quitar solo en el Windows del Stream Deck')
        print(quitar(app=app_elgato))
    else: print(__doc__ or 'usa --ver, --instalar o --quitar')
