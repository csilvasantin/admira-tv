#!/usr/bin/env bash
# ES: Solo ejecutar deploy/rollback tras aprobación de Carlos.
# EN: Run deploy/rollback only after Carlos approves the operation.
set -euo pipefail
cd "$(dirname "$0")"
BASELINE=aa1b49ba-b277-4b02-b9ec-5b9144193809
case "${1:-}" in
  --dry-run) exec npx --yes wrangler@4 deploy --dry-run ;;
  deploy|rollback) ;;
  *) echo 'Uso / Usage: ./deploy.sh --dry-run | deploy | rollback'; exit 2 ;;
esac
: "${CARLOS_APPROVED:?Se requiere aprobación de Carlos / Carlos approval required}"
[ "$CARLOS_APPROVED" = "$1" ] || { echo 'Aprobación incorrecta / Approval does not match operation'; exit 1; }
MACHINE="$(scutil --get ComputerName)"
case "$MACHINE" in
 MacStudio*) ;;
 MacMini*) [ "${STUDIO_OFFLINE_CONFIRMED:-}" = yes ] || { echo 'Confirma Studio apagado / Confirm Studio is off'; exit 1; } ;;
 *) echo 'Equipo no autorizado / Unauthorized machine'; exit 1 ;;
esac
[ -z "$(git status --porcelain)" ] || { echo 'Árbol con cambios / Working tree has changes'; exit 1; }
git rev-parse --verify refs/tags/rollback/supercomputer-8611-baseline >/dev/null
if [ "$1" = rollback ]; then
 exec npx --yes wrangler@4 rollback "$BASELINE" --message 'Carlos approved: restore task 8611 baseline'
fi
exec npx --yes wrangler@4 deploy
