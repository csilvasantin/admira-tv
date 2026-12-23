import { autorizarLectura } from '../api/_programacion/acceso.js';
import { envivoHeaders } from '../api/_envivo.js';

// The login shell contains no panel, playlist or destination. The existing
// first-party Google flow returns to the same URL with its HttpOnly cookie.
const LOGIN = `<!doctype html><html lang="es" data-auth-server-session><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Admira.tv · Acceso / Sign in</title>
<script src="/auth-gate.js"></script>
<style>body{margin:0;padding:32px;background:#070a10;color:#e8eef6;font:16px/1.5 system-ui,sans-serif}</style>
</head><body><main><h1>Acceso / Sign in</h1><p>Inicia sesión para continuar. / Sign in to continue.</p></main>
<script>window.AdmiraTvAuth.ready().then(function(){return fetch('/auth/session?project=digitalsignage-player',{cache:'no-store',credentials:'same-origin'});}).then(function(r){return r.ok?r.json():null;}).then(function(d){if(d&&d.allowed===true)location.reload();}).catch(function(){});</script>
</body></html>`;
const DENIED = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Admira.tv · Acceso</title></head><body>Acceso no autorizado. / Access denied.</body></html>';
const HTML_HEADERS = envivoHeaders({
  'Content-Type': 'text/html; charset=utf-8',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' https://accounts.google.com; style-src 'self' 'unsafe-inline' https://accounts.google.com; frame-src https://accounts.google.com; connect-src 'self' https://accounts.google.com; img-src 'self' https://*.googleusercontent.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
});

export async function onRequest(context, deps = {}) {
  const { request, env } = context;
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: envivoHeaders({ Allow: 'GET, HEAD' }) });
  const access = await (deps.authorize || autorizarLectura)(request, env);
  if (!access.ok) {
    const page = access.status === 401 ? LOGIN : DENIED;
    return new Response(request.method === 'HEAD' ? null : page, { status: access.status, headers: HTML_HEADERS });
  }
  const response = await context.next();
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(envivoHeaders())) headers.set(key, value);
  return new Response(request.method === 'HEAD' ? null : response.body, { status: response.status, statusText: response.statusText, headers });
}
