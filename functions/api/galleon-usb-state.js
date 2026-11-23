import {authHeaders} from '../_auth-session.js';

const screen = 'corsair-galleon-100';
const producer = 'galleon-usb-' + screen;
// El teclado ya no es sólo del Mac Studio (23-nov-2026): el adaptador late desde el equipo donde está enchufado
// (AdmiraNeXT01…05 en Planeta 7, MacStudio, MacMini…). Se exige un nombre de equipo con forma, no uno concreto.
const validMachine = machine => typeof machine === 'string' && /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,39}$/.test(machine);
const reply = (data, status=200) => Response.json(data,{status,headers:authHeaders()});

export async function onRequestGet({env}) {
  try {
    const row = await env.PROGRAMACION_DB.prepare('SELECT state FROM galleon_usb_state WHERE device=1').first();
    const state = row && JSON.parse(row.state);
    return reply({state:state && Date.now()-state.received < 30000 ? state : null});
  } catch (error) {
    return String(error).includes('no such table') ? reply({state:null}) : reply({error:'unavailable'},503);
  }
}

export async function onRequestPost({request,env}) {
  if (request.headers.get('Origin') !== new URL(request.url).origin) return reply({error:'origin'},403);
  const raw = await request.text();
  if (raw.length > 24000) return reply({error:'too_large'},413);
  let body;
  try { body = JSON.parse(raw); } catch { return reply({error:'invalid_json'},400); }
  if (body?.screen !== screen || body.producer !== producer || !validMachine(body.machine) ||
      body.role !== 'galleon' || body.loc !== 'corsair') return reply({error:'device'},400);
  const playback = body.item?.playback;
  const received = Date.now();
  if (playback && (!Number.isSafeInteger(playback.at) || Math.abs(received-playback.at)>60000 ||
      typeof playback.wheelMuted !== 'boolean' || typeof playback.paused !== 'boolean')) return reply({error:'state'},400);

  // Preserve the fleet's producer lease. Only reflect a heartbeat accepted by the fleet.
  const upstream = await fetch('https://api.admira.store/signage/now',{method:'POST',
    headers:{'Content-Type':'application/json'},body:raw});
  if (!upstream.ok) return reply({error:'fleet'},upstream.status);
  const accepted = await upstream.json();
  if (accepted.ok !== true) return reply({error:'fleet'},503);
  if (!playback || body.health?.output !== 'usb') return reply({ok:true});
  const state = {received,at:playback.at,id:String(body.item.id).slice(0,120),
    seconds:Number(playback.seconds)||0,muted:playback.wheelMuted,paused:playback.paused,
    selection:String(body.item.playlist?.selection || '').slice(0,80)};
  const db = env.PROGRAMACION_DB;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS galleon_usb_state(device INTEGER PRIMARY KEY, at INTEGER NOT NULL, state TEXT NOT NULL)'),
    db.prepare('INSERT INTO galleon_usb_state(device,at,state) VALUES(1,?,?) ON CONFLICT(device) DO UPDATE SET at=excluded.at,state=excluded.state WHERE excluded.at>galleon_usb_state.at')
      .bind(state.at,JSON.stringify(state))
  ]);
  return reply({ok:true});
}
