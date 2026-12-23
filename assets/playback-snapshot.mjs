// Local playback evidence. Presence and successful fetches never establish playback.
export const PLAYBACK_STALL_MS = 12_000;

export function createPlaybackObserver({ stallAfterMs = PLAYBACK_STALL_MS } = {}) {
  const delay = Math.max(PLAYBACK_STALL_MS, Number(stallAfterMs) || PLAYBACK_STALL_MS);
  let key, element, beganAt = 0, progressAt = 0, position = null, interrupted = false;
  return function observe(input = {}, time = Date.now()) {
    const now = Number.isFinite(time) && time >= 0 ? time : Date.now();
    const media = input.media || {};
    const numericPosition = Number(media.currentTime);
    const currentPosition = Number.isFinite(numericPosition) && numericPosition >= 0 ? numericPosition : null;
    if (input.key !== key || input.element !== element) {
      key = input.key; element = input.element;
      beganAt = now; progressAt = 0; position = currentPosition; interrupted = false;
    }
    const snapshot = state => ({
      state,
      observedAt: now,
      progressAt,
      positionSeconds: currentPosition === null ? 0 : Math.round(Math.min(currentPosition, 86400) * 1000) / 1000,
    });
    if (input.standby || input.operatorPaused) {
      interrupted = true;
      position = currentPosition;
      return snapshot(input.standby ? 'standby' : 'paused');
    }
    if (interrupted) {
      // A resume command is intent. Require new measured progress after it.
      interrupted = false; beganAt = now; progressAt = 0; position = currentPosition;
    }
    if (!input.active) return snapshot('waiting');
    if (input.kind === 'image') {
      if (input.imageReady && input.slotActive) {
        progressAt = now;
        return snapshot('playing');
      }
    } else if (input.kind === 'audio' || input.kind === 'video') {
      const capable = media.connected === true && !media.error && !media.paused && !media.ended
        && !media.seeking && Number(media.readyState) >= 2 && currentPosition !== null;
      const moved = position !== null && currentPosition !== null && Math.abs(currentPosition - position) >= 0.01;
      position = currentPosition;
      if (capable && moved) progressAt = now;
      if (capable && progressAt > 0 && now - progressAt < delay) return snapshot('playing');
    } else {
      // An iframe load or an item id cannot prove the embedded application is playing.
      return snapshot('unknown');
    }
    return snapshot(now - (progressAt || beganAt) >= delay ? 'stalled' : 'waiting');
  };
}
