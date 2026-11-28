# Admira TV en la App Store (player iPhone · SubNeo, 28-nov-2026)

Decisiones de Carlos (28-nov-2026): **app nueva «Admira TV»** (`tv.admira.tv`; `com.admira.tv.phoneplayer` está en el equipo personal de Carlos; no sustituye a AdmiraNeXT
Player `tv.admira.player.ipad`), distribución **Unlisted** (solo por enlace), **solo iPhone** en la v1 (el reloj sigue por
instalación de desarrollo) y equipo **Admira Digital Networks S.L. (JTVR8HASG7)**.

## Qué hay aquí
| Fichero | Qué es |
|---|---|
| `metadata/` | Ficha ES/EN con el layout de `fastlane deliver`: nombre, subtítulo, descripción, keywords, textos, URLs, categorías (Business / Productivity), notas para el revisor. |
| `screenshots/` | Capturas 6,9" (1320×2868) y 6,3" (1206×2622), ES y EN. Se regeneran con `capturas.sh`. |
| `capturas.sh` | Compila para el simulador y captura bienvenida, demo y hoja de vínculo con argumentos de lanzamiento. `SCREEN=…` añade una escena emitiendo una pantalla real (solo con contenido propio de Admira). |
| `rating.json` | Cuestionario de edad: todo «NONE» → 4+. |
| `app_privacy_details.json` | Etiquetas de App Privacy: Diagnóstico (otros) e Interacción con el producto, sin vincular a la persona y sin rastreo, para el funcionamiento de la app. Mismo contenido que `PrivacyInfo.xcprivacy`. |
| `subir.sh` | `archivar` (local) y `testflight` (sube; exige `CONFIRMO=si`). |

Política de privacidad: <https://admira.tv/tv/privacidad/> · soporte: <https://admira.tv/tv/> (`tv/` en la raíz del repo).

## Guidelines revisadas
- **2.1 (demo sin cuenta):** la primera vez la app ofrece «Ver la demo» o «Vincular pantalla». La demo lee la playlist pública
  `admira-tv-demo` y, si está vacía o no hay red, enseña tarjetas propias. **Antes de enviar a revisión, cargar en
  `admira-tv-demo` (admira.tv/mando.html?screen=admira-tv-demo) solo piezas con derechos de Admira**: nada bajado de YouTube.
- **4.2 (funcionalidad mínima):** es un player de cartelería con sincronía de flota, caché offline y vínculo con el operador.
  Con distribución Unlisted, Apple acepta apps de uso de una organización.
- **5.1.1 (datos):** en demo no sale nada del aparato. Vinculada, el latido lleva estado técnico, declarado en la app (pie
  de «Vincular pantalla»), en la política y en las etiquetas. Antes, todas las instalaciones se presentaban como el iPhone de
  Carlos (`iphone-pro-max`) y obedecían a su gemelo: eso queda cerrado.
- **2.5.4:** se quita `UIBackgroundModes: audio` del iPhone (la app no reproduce audio en segundo plano).

## Pasos que necesitan el OK de Carlos (uno a uno)
1. **Cuenta:** la cuenta de Xcode con rol Admin o App Manager en el equipo Admira (Xcode → Settings → Accounts).
2. **App en App Store Connect:** Apps → «+» → iOS, nombre «Admira TV» (si está cogido: «Admira TV Player»), idioma
   principal Español (España), bundle `tv.admira.tv`, SKU `admira-tv-iphone`.
3. **Archive:** `./appstore/subir.sh archivar` (crea el certificado Apple Distribution y el perfil si faltan).
4. **TestFlight:** `CONFIRMO=si ./appstore/subir.sh testflight`.
5. **Ficha:** copiar `metadata/`, `screenshots/`, `rating.json`, App Privacy y los datos de contacto del revisor (nombre,
   teléfono y correo: rellenar en `metadata/review_information/`).
6. **Enviar a revisión** con publicación manual (antes: playlist `admira-tv-demo`, contacto del revisor y merge).
7. **Unlisted:** solo después de enviar a revisión (lo exige el formulario). Texto, campos y orden en [`unlisted.md`](unlisted.md).

Compliance de cifrado: `ITSAppUsesNonExemptEncryption = false` (solo HTTPS del sistema).
