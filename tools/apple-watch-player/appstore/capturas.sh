#!/bin/zsh
# Capturas de la ficha de App Store del player iPhone (Admira TV), sin tocar el aparato de nadie: compila para el
# simulador, instala y lanza cada escena con argumentos de UserDefaults, y guarda los PNG en
# appstore/screenshots/<idioma>/ con el nombre que espera fastlane deliver.
#   ./appstore/capturas.sh                    # 6,9" (iPhone 18 Pro Max) y 6,3" (iPhone 18 Pro)
#   SCREEN=mi-pantalla ./appstore/capturas.sh # añade una escena emitiendo esa pantalla (sólo contenido propio)
# Escenas: 1 bienvenida · 2-5 tarjetas de la demo · 6 hoja de vínculo.
set -euo pipefail
cd "${0:A:h}/.."
BUNDLE=com.admira.tv.phoneplayer
DERIVED=build/appstore-sim
DEVICES=("iPhone 18 Pro Max:IPHONE_69" "iPhone 18 Pro:IPHONE_63")
LANGS=(es-ES en-US)

xcodegen generate -q
xcodebuild -project AdmiraWatchPlayer.xcodeproj -scheme AdmiraPhonePlayer -configuration Release \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$DERIVED" CODE_SIGNING_ALLOWED=NO build -quiet
APP="$DERIVED/Build/Products/Release-iphonesimulator/AdmiraPhonePlayer.app"

shot() { # udid, fichero, argumentos de lanzamiento…
  local udid=$1 file=$2; shift 2
  xcrun simctl terminate "$udid" "$BUNDLE" 2>/dev/null || true
  xcrun simctl launch "$udid" "$BUNDLE" "$@" >/dev/null
  sleep "${WAIT:-4}"
  xcrun simctl io "$udid" screenshot --type=png "$file" >/dev/null
  echo "  $file"
}

for entry in "${DEVICES[@]}"; do
  name=${entry%%:*}; tag=${entry##*:}
  udid=$(xcrun simctl list devices available -j | python3 -c "import json,sys; print(next(d['udid'] for r in json.load(sys.stdin)['devices'].values() for d in r if d['name']==sys.argv[1]))" "$name")
  xcrun simctl boot "$udid" 2>/dev/null || true
  xcrun simctl bootstatus "$udid" -b >/dev/null
  xcrun simctl status_bar "$udid" override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
  xcrun simctl install "$udid" "$APP"
  for lang in "${LANGS[@]}"; do
    out=appstore/screenshots/$lang; mkdir -p "$out"
    loc=(-AppleLanguages "(${lang%%-*})" -AppleLocale "${lang/-/_}")
    echo "$name · $lang"
    shot "$udid" "$out/${tag}_1_bienvenida.png" "${loc[@]}" -admira.chosen NO
    for card in 0 1 2 3; do shot "$udid" "$out/${tag}_$((card + 2))_demo.png" "${loc[@]}" -admira.chosen YES -AdmiraDemoCard $card; done
    shot "$udid" "$out/${tag}_6_vincular.png" "${loc[@]}" -admira.chosen YES -AdmiraDemoCard 0 -AdmiraOpenLink YES
    if [[ -n "${SCREEN:-}" ]]; then WAIT=15 shot "$udid" "$out/${tag}_7_emision.png" "${loc[@]}" -admira.screen "$SCREEN"; fi
  done
  xcrun simctl status_bar "$udid" clear
done
