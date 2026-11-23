#!/bin/bash
# Nombre antiguo (hasta el 23-nov-2026): el instalador de Mac ya sirve para cualquier Mac → macos-galleon.command.
exec "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/macos-galleon.command" "$@"
