import { onRequest as requireLogin } from '../envivo/_middleware.js';
import { envivoHeaders } from '../api/_envivo.js';

// Reuse the existing Google session and digitalsignage-player permission.
// Only a fixed home destination and a whitelisted language are accepted.
export async function onRequest(context, deps = {}) {
  const response = await requireLogin({ ...context, next: async () => {
    const language = new URL(context.request.url).searchParams.get('lang');
    const destination = '/' + (['es', 'en'].includes(language) ? '?lang=' + language : '') + '#en-antena-ahora';
    return new Response(null, {status:302, headers:envivoHeaders({Location:destination})});
  } }, deps);
  if (response.status === 401 && context.request.method === 'GET') {
    // Older cached auth-gate scripts do not know this new route's permission.
    const html = (await response.text()).replace('src="/auth-gate.js"', 'src="/auth-gate.js?v=en-antena-8391"');
    return new Response(html, {status:response.status, headers:response.headers});
  }
  return response;
}
