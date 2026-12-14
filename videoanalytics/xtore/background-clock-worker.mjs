// Worker del reloj del analizador: espera con MessageChannel, que Chrome no frena en pestañas ocultas.
// Además emite un pulso periódico ({pulse:true}) para el latido del análisis aunque la pestaña esté oculta.
const waits = new Map();
onmessage = ({data}) => {
  if (data.pulseEvery) { setInterval(() => postMessage({pulse: true}), data.pulseEvery); return; }
  if (data.cancel) { const w = waits.get(data.id); if (w) { w.port1.close(); waits.delete(data.id); } return; }
  const channel = new MessageChannel();
  const end = performance.now() + data.delay;
  waits.set(data.id, channel);
  channel.port1.onmessage = () => {
    if (!waits.has(data.id)) return;
    if (performance.now() < end) { channel.port2.postMessage(0); return; }
    waits.delete(data.id); channel.port1.close(); postMessage(data.id);
  };
  channel.port2.postMessage(0);
};
