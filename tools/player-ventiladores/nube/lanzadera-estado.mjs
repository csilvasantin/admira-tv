// AdmiraDesk · estado compartido de la lanzadera en el Durable Object (26-nov-2026).
// Lo escriben las dos caras (Stream Deck XL y gemelo de control) a través de admira.store; la revisión hace
// de compare-and-set: un PUT con una revisión vieja recibe 409 y la función de Pages repite sobre el estado nuevo.
export const MAX_ESTADO = 64000;

export async function lanzaderaEstado(storage, metodo, cuerpo) {
  const guardado = (await storage.get('lanzadera')) || { estado: null, rev: 0 };
  if (metodo === 'GET') return { status: 200, cuerpo: { ok: true, estado: guardado.estado, rev: guardado.rev } };
  if (metodo !== 'PUT') return { status: 405, cuerpo: { ok: false, error: 'method' } };
  if (!cuerpo || typeof cuerpo !== 'object' || typeof cuerpo.estado !== 'object' || cuerpo.estado === null || Array.isArray(cuerpo.estado))
    return { status: 400, cuerpo: { ok: false, error: 'estado' } };
  if (JSON.stringify(cuerpo.estado).length > MAX_ESTADO) return { status: 413, cuerpo: { ok: false, error: 'too_large' } };
  if (Number(cuerpo.rev) !== guardado.rev) return { status: 409, cuerpo: { ok: false, error: 'conflicto', rev: guardado.rev } };
  const rev = guardado.rev + 1;
  await storage.put('lanzadera', { estado: cuerpo.estado, rev, at: Date.now() });
  return { status: 200, cuerpo: { ok: true, rev } };
}
