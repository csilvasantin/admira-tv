# AdmiraDesk en el Stream Deck XL y en la sala

La lanzadera se define en admira-store (`control/admiradesk/lanzadera.json`, guía `admira-xp/docs/lanzadera-admiradesk.md`). Aquí están las piezas que corren en los equipos. **Nada de esto está instalado.**

- **`plugin/com.admira.admiradesk.sdPlugin`**: plugin del Stream Deck con una sola acción.
  - Cada tecla pide su imagen (SVG) a `…/objeto/stream-deck/api/lanzadera/cara` y manda su posición a `…/pulsar` con la clave de la máquina: `~/.admira_supercomputer_key` o `claveFichero` en `bridge.json`.
  - No tiene lógica propia: el gemelo de control usa la misma cara y la misma ruta.
  - Tests: `node --test plugin/com.admira.admiradesk.sdPlugin/plugin.test.mjs`.
- **`admiradesk-pagina.py`**: `--ver`, `--instalar` y `--quitar` de la página «AdmiraDesk» en el perfil del XL.
  - Solo añade su página al final del perfil; no toca las demás.
  - Antes de cambiar nada guarda una copia zip en `copias-perfil/`.
  - **Necesita el visto bueno de Neo (AdmiraNeXT01).**
- **`escucha-sala.py`**: escucha la Philips 86" y la Pizarra en el MBP14.
  - Abre en Chrome, en modo quiosco y en su monitor, solo los contenidos de la lista blanca de `lanzadera.json`.
  - **Necesita el visto bueno de Elon y Trinity.** Prueba sin abrir nada: `escucha-sala.py --prueba abrir-canal Philips`.
- **`../player-ventiladores/nube/lanzadera-estado.mjs`**: estado compartido con revisión (`/lanzadera/estado`) en el Durable Object.

## Gemelo virtual = XL físico: cola de admira.store (encargo #8378)

El gemelo web ya no llama a `127.0.0.1:18742` ni usa relays. Pulsa en la web → la orden entra en la cola de la nube
(`tools/player-ventiladores/nube/streamdeck-cola.mjs`) → **`puente.py` del AdmiraNeXT01** la recoge y la ejecuta en el
propio PC, como si fuera la tecla física. La lógica pura está en `puente_cola.py`.

### Qué hace `puente.py`
- **Cara y ficha cada 2,5 s.** Publica siempre las 32 posiciones de la vista, también en REPOSO. Las vacías van con `a:'vacia'`.
  - Campos de cada tecla: `n`, `u`, `t`, `s`, `i`, `a` (categoría), `l` (solo local) y `e` (etiqueta de estado).
  - Categorías `a`: `web`, `carpeta`, `volver`, `pagina`, `previos`, `hotkey`, `abrir` y `otro`.
  - `l:true` marca las teclas que solo funcionan en Windows: hotkey, texto y open (Mostrar escritorio, Paint, Deshacer, `sd-apagar.vbs`).
  - Etiquetas `e`: `Cenicienta`/`Trompeta`, `Hackeo`, `05V`… Salen de los títulos o imágenes de los estados.
  - El PNG solo se sube cuando cambia; la ficha viaja en cada envío.
- **Página robusta.** Prueba, por orden, `Pages.Current`, `Pages.Default`, la primera de `Pages.Pages` y cualquier página con manifest.
  - Antes, si `Current` no resolvía, salía `keyCount 0`.
  - Admite mayúsculas o minúsculas y llaves `{}`.
  - Cada cambio de respaldo deja una línea `pagina: …` en `puente.log`.
- **Ejecutor de la cola** (hilo `cola`, cada ~1 s).
  - `GET https://www.admira.store/objeto/stream-deck/api/cola` y luego `POST …/cola/ack` con `{id, estado, detalle}`.
  - Usa el mismo Bearer que la cara (`clave()`).
  - Una orden con más de 20 s, o con `pagina` distinta de la vista actual, se acusa como `failed` (`caducada` o `pagina_cambiada`).
  - `web` (system.website):
    - Segundo plano: GET con 8 s de límite.
    - Navegador: `os.startfile(url)`.
    - Los puertos :8765 y :4749 (player y kiosko) se bloquean.
  - `carpeta` / `pagina` / `volver`: **navegación virtual**, porque Elgato no deja cambiar la carpeta del XL desde fuera.
    - El gemelo ve la carpeta con `vista:'virtual'` y `folder:true`. El deck físico no se mueve.
    - Vuelve a la página física con `volver` o tras 60 s sin uso.
    - Las carpetas son `Profiles/<ProfileUUID>`. Así funcionan las 4 páginas encadenadas de PortAventuraNeXT y Show Control.
  - `previos`: se pulsa en el propio plugin, en `127.0.0.1:18742` (`GET /estado` y luego `POST /pulsar`).
    - Lleva `Host` y `Origin` exactos y `revision` / `revisionMando`.
    - Si responde reposo: despierta y reintenta una vez.
    - Si el plugin no responde o la tecla no está habilitada, lanza `previos.py` con los mismos argumentos que usaría el plugin (`--saltar`, `--destino`, `--hackeo`, `--generico`).
    - Terminator, «Liberar todos» y las flechas solo funcionan por el plugin.
  - `hotkey` / `abrir` (solo local):
    - Sin `confirmar` → `blocked solo_local`.
    - Con `confirmar`: SendInput (hotkey o texto) o `startfile` / `Popen` sin shell (open, incluido `sd-apagar.vbs`).
    - `admira.exe` se bloquea siempre.
  - `despertar`: el XL sale del reposo con actividad física. El puente manda un movimiento de ratón nulo (SendInput, dx=dy=0) y comprueba `reposo.json`.
    - Si el reposo sigue: `failed reposo_persiste`.
    - Pulsar una tecla física siempre despierta.
- **`web-state.json` / `web-face.png`** (`%LOCALAPPDATA%\AdmiraStreamDeck`): estado que lee `control-web.js` del plugin. **Apagado por defecto**: en el 01 ya lo escribe un programa local que no está en el repo. Se enciende con `puente.json {"webState": true}` solo cuando se haya comprobado en el 01 que este lo sustituye.
- **Serie del XL** fuera del código.
  - Se lee de `puente.json {"serial": "…"}` (no versionado) o de `ADMIRA_SD_SERIAL`.
  - Sin ella no se manda el campo.

### Secreto del servidor :4751 (pendiente en el 01)
Las teclas web con `token=` / `key=` / `clave=` envían ese valor en la cabecera **`X-Admira-Token`** y lo quitan de la URL.

El token también se puede guardar fuera del perfil, en `%LOCALAPPDATA%\AdmiraStreamDeck\token-4751.txt` o en `ADMIRA_4751_TOKEN`. Así las URLs del perfil podrán ir sin él.

**Pendiente:** el servidor :4751 del 01 (lanzadera de Demo Studio, Admirito, Demo Pixeria y Música; su código no está en este repo) tiene que aceptar la cabecera.
- Hasta entonces, si responde 401/403 con la cabecera, el puente repite con la URL original, así que hoy no se rompe nada.
- El modo «abrir en navegador» no admite cabeceras y abre la URL tal cual.
- El token nunca se escribe en `puente.log` ni en el acuse.

### Instalar o actualizar en el 01
1. En la copia de `admira-tv` que usa la tarea `AdmiraStreamDeckBridge`: `git pull`.
   - Si la copia tiene cambios locales en `puente.py`, guárdalos antes y revísalos: puede que escriban `web-state.json`.
2. Opcional: crea `tools\streamdeck-bridge\puente.json` con `{"serial": "<serie del XL>"}`.
3. Reinicia la tarea:
   ```
   schtasks /End /TN AdmiraStreamDeckBridge
   schtasks /Run /TN AdmiraStreamDeckBridge
   ```

### Verificar
- `puente.log` muestra `arranque`, `pagina: current (…)` y `cara nueva … vista=fisica`.
- En la ficha de la nube hay 32 teclas, y salen también en REPOSO.
- Desde el gemelo, pulsa una tecla web: `puente.log` muestra `orden … -> executed web http://127.0.0.1:4751/… http 200 (cabecera|original)`, y el acuse llega a la cola.
- Abre PortAventuraNeXT desde el gemelo: la cara pasa a `vista=virtual` y vuelve sola a los 60 s.
- Una tecla Paint sin confirmar devuelve `blocked solo_local`.
- Tests (sin Windows ni Pillow): `cd tools/streamdeck-bridge && python3 -m unittest test_puente_cola test_reposo`.
