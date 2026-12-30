/* Hourly playlist piece. No commands, playlist edits or hardware input switches. */
(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AdmiraPongHourly = api;
})(globalThis, function() {
  'use strict';
  const DEFAULT = Object.freeze({enabled:false, minute:0, durationSeconds:180});
  const HOUR = 3600000;
  function config(raw) {
    if (!raw || typeof raw.enabled !== 'boolean' || !Number.isInteger(raw.minute) || raw.minute < 0 || raw.minute > 59 ||
        !Number.isInteger(raw.durationSeconds) || raw.durationSeconds < 10 || raw.durationSeconds > 1800) throw Error('invalid_schedule');
    return {enabled:raw.enabled, minute:raw.minute, durationSeconds:raw.durationSeconds};
  }
  function sideFor(screen) {
    return ({'admiranext01-b':'norte', 'virtual-admiranext01-vertical':'norte',
      'admiranext05-b':'sur', 'virtual-admiranext05-vertical':'sur',
      'p7-mupi':'completo','terminator-philips':'completo'})[String(screen).toLowerCase()] || null;
  }
  // Europe/Madrid has whole-hour UTC offsets: the minute is identical across DST.
  // A slot can cross the hour (e.g. :59 + 180s). Its end is always exclusive.
  function slotAt(raw, now) {
    const c = config(raw);
    if (!c.enabled || !Number.isFinite(now)) return null;
    let start = Math.floor(now/HOUR)*HOUR + c.minute*60000;
    if (now < start) start -= HOUR;
    const end = start + c.durationSeconds*1000;
    return now < end ? {id:String(start), start, end} : null;
  }
  function createRunner(opts) {
    let cfg = DEFAULT, active = null, cancelled = null, freshUntil = 0;
    const now = opts.now || Date.now;
    const side = sideFor(opts.screen);
    function tick() {
      const at = now();
      const slot = side ? slotAt(cfg, at) : null;
      if (active && (!slot || active.id !== slot.id)) {
        const old = active; active = null; opts.stop(old);
      }
      if (active && slot && active.id === slot.id) active = slot;
      if (slot && at < freshUntil && slot.id !== cancelled && !active) {
        active = slot; opts.start(side, slot);
      }
      return active;
    }
    return {
      update(raw) { cfg = config(raw); freshUntil = now()+90000; return tick(); },
      tick,
      cancel() { cancelled = (active || slotAt(cfg, now()) || {}).id; if (active) {const old=active;active=null;opts.stop(old);} },
      destroy() { cfg=DEFAULT; freshUntil=0; tick(); },
      get active() { return active; }
    };
  }
  return {DEFAULT,config,sideFor,slotAt,createRunner};
});
