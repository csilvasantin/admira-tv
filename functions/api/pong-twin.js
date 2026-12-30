// Private read-only command mirror for the two vertical twins.
import { sesionViva } from '../_panel-gate.js';
import { onRequestGet as follow } from './pong-follow.js';
export async function onRequestGet(context) {
  if (!await sesionViva(context.request, context.env)) {
    return Response.json({ ok: false, error: 'login_required' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
  const ids = new URL(context.request.url).searchParams.get('ids') || '';
  if (!['admiranext01-b', 'admiranext05-b'].includes(ids)) {
    return Response.json({ ok: false, error: 'ids' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
  const response = await follow(context);
  const headers = new Headers(response.headers);
  headers.delete('Access-Control-Allow-Origin');
  return new Response(response.body, { status: response.status, headers });
}
