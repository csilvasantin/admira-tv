export function createAnalysisHeartbeat({send = fetch, clock = Date.now} = {}) {
  let startedAt = null;
  let observedAt = 0;
  let previousState;
  let lastActive = -Infinity;

  function publish(state) {
    const now = clock();
    // The ordering is preserved even if an active and final update share a tick.
    observedAt = Math.max(now, observedAt + 1);
    previousState = state;
    void send('/videoanalytics/api/analisis-latido', {
      method: 'POST', credentials: 'same-origin', keepalive: true,
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({state, startedAt, observedAt}),
    }).catch(() => {});
  }

  return {
    frame() {
      const now = clock();
      if (now - lastActive < 30_000) return;
      if (startedAt === null || previousState === 'pausado' || previousState === 'desconectado') {
        startedAt = Math.max(now, observedAt + 1);
      }
      lastActive = now;
      publish('analizando');
    },
    stop(state) {
      if (startedAt === null || previousState === state) return;
      publish(state);
      lastActive = -Infinity;
    },
    reconnect() {
      // The next successful inference reports recovery, never the network event alone.
      lastActive = -Infinity;
    },
  };
}
