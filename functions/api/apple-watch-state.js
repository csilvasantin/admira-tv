// Apple Watch Ultra · estado cruzado entre el reloj físico y el gemelo: la misma función que /api/device-state fijada a
// la pantalla apple-watch-ultra (la app watchOS y el player la usan por este nombre desde el 22-nov-2026).
import { readState, writeState } from './device-state.js';

export function onRequestGet({ env }) { return readState({ env, screen: 'apple-watch-ultra' }); }
export function onRequestPost({ request, env }) { return writeState({ request, env, screen: 'apple-watch-ultra' }); }
