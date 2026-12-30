#!/usr/bin/env bash
# Publica admira.tv. Desde 01-jul-2026 el ORIGEN de producción es CLOUDFLARE PAGES
# (custom domains admira.tv + www.admira.tv → proyecto admira-tv). GitHub Pages YA NO sirve
# el dominio; el `git push` queda solo como backup de código + tags.
# Uso: ./deploy.sh            (push a GitHub [backup] + deploy a Cloudflare Pages)
#      ./deploy.sh cf         (solo Cloudflare Pages)
# Commit/tag se hacen antes a mano (versión v.DD.MM.AAAA.rN); esto solo PUBLICA.
set -euo pipefail
cd "$(dirname "$0")"
MODE="${1:-both}"

# ── FIRMA DEL RELEASE (regla 08 de admiranext.com/normativa) ────────────────
# Toda publicación lleva la firma del responsable REAL y del equipo físico desde
# el que se cerró. Se exige por entorno para que nadie publique en nombre de otro
# sin darse cuenta, y se contrasta con release-signature.json, que va commiteado.
: "${ADMIRA_RELEASE_AGENT:?Define ADMIRA_RELEASE_AGENT con el agente responsable (ej. MorfeoMacMini)}"
: "${ADMIRA_RELEASE_MACHINE:?Define ADMIRA_RELEASE_MACHINE con el equipo fisico (ej. MacMini)}"

# Pong control is a separate Worker; use this same reviewed entry point after approval.
if [ "$MODE" = "pong-control" ]; then
  PONG_MACHINE="$(scutil --get ComputerName 2>/dev/null || true)"
  case "$PONG_MACHINE" in
    *MacStudio*|*"Mac Studio"*) ;;
    *) echo "Pong: publicar desde Mac Studio; comprobar manualmente la excepción Mac Mini." >&2; exit 1 ;;
  esac
  cd tools/pong-control
  npx wrangler deploy
  exit
fi

if [ "$MODE" = "both" ]; then
  echo "→ GitHub (sincronía + push de código + tags)…"
  # GUARDA ANTI-PISADA: si otra máquina pusheó mientras trabajabas, desplegar tu estado local
  # PISA producción con una versión vieja (pasó el 15-jul-2026: se perdió /usuarios). Comparamos
  # local vs origin/main y ABORTAMOS si hay que rebasar — nunca desplegamos un árbol desactualizado.
  git fetch -q origin main
  LOCAL="$(git rev-parse @)"; REMOTE="$(git rev-parse origin/main)"; BASE="$(git merge-base @ origin/main)"
  if [ "$LOCAL" = "$REMOTE" ]; then
    echo "  ✓ al día con origin/main"
  elif [ "$REMOTE" = "$BASE" ]; then
    echo "  → subiendo commits locales…"
    git push origin main --follow-tags || { echo "  ✖ push RECHAZADO (otra máquina se adelantó). Haz: git pull --rebase && ./deploy.sh"; exit 1; }
  elif [ "$LOCAL" = "$BASE" ]; then
    echo "  ✖ origin/main va POR DELANTE (otra máquina ya desplegó). NO piso producción."
    echo "    Haz:  git pull --rebase && ./deploy.sh"; exit 1
  else
    echo "  ✖ local y origin/main DIVERGEN. Haz:  git pull --rebase && ./deploy.sh"; exit 1
  fi
fi

echo "→ Rejilla de soluciones…"
# Las tarjetas de la home se GENERAN desde apps/home-catalog.json (+ pilares.json y public-catalog.json). Si alguien
# toca el catálogo y no regenera, la home diría algo distinto del catálogo: se
# para la publicación en vez de servir la contradicción.
python3 tools/gen-apps-grid.py --check

echo "→ Literales de version…"
# El sello canonico esta en el <meta> de index.html, pero 34 paginas declaraban
# ademas su propia version a mano. admira-nav.js las corrige leyendo /version.json,
# asi que casi siempre el literal es invisible… hasta que una pagina pinta el suyo
# en un elemento que el nav NO corrige. Paso el 12-ago-2026: el CMS de flota
# enseñaba una version de JULIO mientras servia la del dia.
# Arreglar aquel caso no bastaba: el siguiente literal volveria a mentir. Aqui se
# PARA la publicacion, que es donde se puede garantizar.
python3 tools/sella-versiones.py --check || {
  echo "  ✖ hay versiones escritas a mano que no son la del release."; exit 1; }

echo "→ Firma del release…"
# El sello canónico es el del index.html: la firma se deriva de él, nunca al revés.
release="$(sed -n 's/.*admiranext-version.*content="\(v\.[^"]*\)".*/\1/p' index.html | head -1)"
[ -n "$release" ] || { echo "  ✖ no encuentro el sello canónico en index.html"; exit 1; }
d_ver="$(jq -r '.version // empty' release-signature.json)"
d_sig="$(jq -r '.signature // empty' release-signature.json)"
[ "$d_ver" = "$release" ] || { echo "  ✖ release-signature.json dice $d_ver y el sello es $release"; exit 1; }
[ "$d_sig" = "$ADMIRA_RELEASE_AGENT · $ADMIRA_RELEASE_MACHINE" ] || { echo "  ✖ la firma declarada no es la de este agente/equipo"; exit 1; }
# version.json se GENERA aquí y no se commitea: si viviera en el repo se quedaría
# congelado y cada despliegue republicaría la firma del anterior — es el fallo que
# apareció el 3-ago en admiranext (producción declaraba la r7 estando viva la r8).
git_full="$(git rev-parse HEAD)"
# NOVEDADES DEL SELLO (Merovingio, 06-10-2026 · sello con novedades en toda la suite).
# novedades.json[sello] o .default → version.json.novedades[] (2-4 líneas en español). Las
# pinta al pasar el ratón el cargador compartido https://www.admiranext.com/assets/sello-novedades.js
NOVEDADES_JSON='[]'
if [ -f novedades.json ]; then
  NOVEDADES_JSON="$(jq -c --arg v "$release" '
    (if type=="object" then (.[$v] // .default // .novedades // []) elif type=="array" then . else [] end)
    | if type=="array" then . else [] end | map(tostring) | map(select(length>0)) | .[0:4]
  ' novedades.json 2>/dev/null || echo '[]')"
fi
[ -n "$NOVEDADES_JSON" ] || NOVEDADES_JSON='[]'
jq -n --argjson novedades "$NOVEDADES_JSON" --arg version "$release" --arg deployedAt "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
      --arg deployer "$ADMIRA_RELEASE_AGENT" --arg machine "$ADMIRA_RELEASE_MACHINE" \
      --arg signature "$ADMIRA_RELEASE_AGENT · $ADMIRA_RELEASE_MACHINE" --arg git "$git_full" \
      '{version:$version,deployedAt:$deployedAt,deployer:$deployer,signature:$deployer,git:$git,gitShort:($git[0:7]),gitFull:$git,dirty:false,novedades:$novedades}' \
      > version.json
# Encargo #8073 (2-dic-2026): el version.json PÚBLICO ya no dice desde qué máquina se publicó.
# La firma completa (agente · equipo) sigue exigiéndose arriba y queda en release-signature.json.
echo "  ✓ $release · $ADMIRA_RELEASE_AGENT · $ADMIRA_RELEASE_MACHINE"

# El service worker guarda el shell del canal en una cache cuyo nombre lleva el
# sello. Si no se bumpea, el navegador no ve cambiar sw.js, no reactiva y no
# purga: equipos sin red pueden quedarse con un shell de hace semanas. Se para
# la publicacion antes que dejar esa trampa puesta.
sw_cache="$(sed -n "s/^const CACHE = 'admira-shell-\(.*\)';$/\1/p" sw.js)"
[ "$sw_cache" = "$release" ] || {
  echo "  ✖ sw.js cachea como '$sw_cache' y el sello es '$release'"
  echo "    Ajusta la constante CACHE de sw.js al sello y repite."; exit 1; }
echo "  ✓ sw.js purga con el release ($sw_cache)"

echo "→ Cloudflare Pages (deploy, ORIGEN de producción)…"
# Desde 07-jul-2026 hay wrangler.toml (proyecto + output dir + binding KV LEADS de /lead):
# el proyecto y el directorio salen de la config; no repetir por CLI.
npx wrangler pages deploy --branch=main --commit-dirty=true

echo "✓ Producción: https://admira.tv (Cloudflare Pages) · mirror https://admira-tv.pages.dev"
