# Arranque asistido de Xtore

En Windows PowerShell, con el usuario que opera Chrome y una copia estable del
repositorio, ejecuta `.\instalar-xtore-autoarranque.ps1 -WhatIf` para revisar y luego
`.\instalar-xtore-autoarranque.ps1` para registrar la tarea. Al iniciar sesión abre
Xtore en Chrome y comprueba el estado cada cinco minutos. Entre las 09:00 y las
21:00 de Madrid vuelve a abrir como máximo cada 15 minutos ante un aviso de
parada o tras diez minutos observando estado desconocido y recuentos a cero.
El registro local está en `%LOCALAPPDATA%\AdmiraNeXT\Xtore\vigilante.log`.

Para retirar la tarea, ejecuta `.\instalar-xtore-autoarranque.ps1 -Desinstalar`.
Las ventanas de Chrome abiertas siguen disponibles.

Con la sesión de Admira.tv y Puerta Cam abierta en el Digital Twin, pulsa
**Arrancar cámara y análisis** y selecciona la pestaña en Chrome. Si hay un
encuadre compatible guardado, el análisis arranca tras compartir. Chrome pide
gesto y permiso en cada captura nueva.

Hasta el primer latido guardado, `pasos-hoy` indica `desconocido` y `aviso: null`.
Con un latido previo, el aviso aparece en horario cuando pasan tres minutos sin
latido o cuando el analizador comunica que dejó de procesar.
