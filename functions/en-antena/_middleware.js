import { onRequest as requireLogin } from '../envivo/_middleware.js';
import { envivoHeaders } from '../api/_envivo.js';

// Reuse the existing Google session and digitalsignage-player permission.
// Only a fixed home destination and a whitelisted language are accepted.
export function onRequest(context, deps = {}) {
  return requireLogin({ ...context, next: async () => {
    const language = new URL(context.request.url).searchParams.get('lang');
    const destination = '/' + (['es', 'en'].includes(language) ? '?lang=' + language : '') + '#en-antena-ahora';
    return new Response(null, {status:302, headers:envivoHeaders({Location:destination})});
  } }, deps);
}
