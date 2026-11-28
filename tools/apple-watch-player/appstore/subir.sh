#!/bin/zsh
# Archivo y subida del player iPhone (Admira TV) a App Store Connect, por pasos y con candado: nada sale del Mac sin
# CONFIRMO=si, y cada paso lo autoriza Carlos (App Store, 28-nov-2026).
#   ./appstore/subir.sh archivar             # local: archive firmado con el equipo de Config/Secrets.xcconfig
#   CONFIRMO=si ./appstore/subir.sh testflight   # sube el último archive (requiere la app creada en App Store Connect)
# La firma es automática (-allowProvisioningUpdates): la cuenta de Xcode del equipo Admira crea el certificado
# Apple Distribution y el perfil App Store si faltan. El número de build se toma de BUILD (por defecto, fecha y hora).
set -euo pipefail
cd "${0:A:h}/.."
TEAM=$(sed -n 's/^ADMIRA_TEAM_ID *= *\([A-Z0-9]\{10\}\).*/\1/p' Config/Secrets.xcconfig 2>/dev/null | tail -1)
[[ -n "$TEAM" ]] || { echo "Falta ADMIRA_TEAM_ID en Config/Secrets.xcconfig (ver Secrets.xcconfig.example)"; exit 1; }
ARCHIVE=build/AdmiraPhonePlayer.xcarchive
BUILD=${BUILD:-$(date +%Y%m%d%H%M)}

case "${1:-}" in
  archivar)
    xcodegen generate -q
    xcodebuild -project AdmiraWatchPlayer.xcodeproj -scheme AdmiraPhonePlayer -configuration Release \
      -destination 'generic/platform=iOS' -archivePath "$ARCHIVE" -allowProvisioningUpdates \
      DEVELOPMENT_TEAM="$TEAM" CURRENT_PROJECT_VERSION="$BUILD" archive -quiet
    echo "Archive listo: $ARCHIVE (build $BUILD)"
    ;;
  testflight)
    [[ "${CONFIRMO:-}" == si ]] || { echo "Subir a App Store Connect necesita el OK de Carlos: CONFIRMO=si $0 testflight"; exit 1; }
    [[ -d "$ARCHIVE" ]] || { echo "No hay archive: $0 archivar"; exit 1; }
    options=$(mktemp -t admira-export).plist
    cat > "$options" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>teamID</key><string>$TEAM</string>
  <key>signingStyle</key><string>automatic</string>
  <key>uploadSymbols</key><true/>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
EOF
    xcodebuild -exportArchive -archivePath "$ARCHIVE" -exportOptionsPlist "$options" -exportPath build/export -allowProvisioningUpdates
    echo "Subido. Aparece en App Store Connect → TestFlight tras el procesado (10-30 min)."
    ;;
  *) sed -n '2,7p' "$0"; exit 1 ;;
esac
