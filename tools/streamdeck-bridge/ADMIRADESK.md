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
