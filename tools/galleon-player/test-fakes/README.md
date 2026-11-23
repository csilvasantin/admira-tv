Módulos falsos para `galleon-usb.test.mjs`: sustituyen `@elgato-stream-deck/node`, `sharp` y `puppeteer-core`: el test los copia a `<HOME temporal>/node_modules` (el
adaptador los resuelve primero desde `ADMIRA_GALLEON_HOME/node_modules`). El USB se enchufa/desenchufa escribiendo
`1`/`0` en `FAKE_USB_STATE`; todo lo que pasa (aperturas, Chrome, `window.admiraGalleonOutput`, jingle) va a `FAKE_LOG`.
Sin hardware real: sólo prueba la lógica (detección en caliente, cesión, standby, latido, parada).
