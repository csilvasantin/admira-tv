// Chromes huérfanos de los ventiladores (AdmiraNeXT01, 2-dic-2026 · t155u).
// Si un Chrome de un ventilador se relanza solo (--restart) o el player muere sin cerrarlo, el Chrome queda vivo con el perfil
// tomado: los nuevos le pasan los argumentos y salen sin abrir DevTools, el player se reinicia en bucle («restarting», sin
// ventiladores y sin nube) y solo se arreglaba a mano. Al fallar así se cierran los Chrome cuyo --user-data-dir cuelga de
// la carpeta de perfiles de ESTE player (nada más: ni otros Chrome ni el propio player) y el bucle los vuelve a abrir.
import { execFile } from 'node:child_process';

// PowerShell: los procesos chrome.exe con la carpeta de perfiles en su línea de comandos; devuelve sus PID.
export function scriptLimpieza(profileRoot) {
  const raiz = String(profileRoot).replace(/'/g, "''");
  return `$r='${raiz}'; Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | ` +
    `Where-Object { $_.CommandLine -and $_.CommandLine.Contains($r) } | ` +
    `ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; $_.ProcessId }`;
}

export const esFalloDeDevTools = e => /puerto de DevTools/.test(String(e?.message || e || ''));

export function cerrarChromesHuerfanos(profileRoot, { plataforma = process.platform, ejecutar = execFile } = {}) {
  if (plataforma !== 'win32' || !profileRoot) return Promise.resolve(0);
  return new Promise(resolve => {
    ejecutar('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', scriptLimpieza(profileRoot)], { timeout: 20000, windowsHide: true },
      (err, salida) => resolve(err ? 0 : String(salida || '').split(/\r?\n/).filter(l => /^\d+$/.test(l.trim())).length));
  });
}
