import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('./canal.html', import.meta.url), 'utf8');

function functionSource(source, name) {
  const re = new RegExp('(?:async\\s+)?function\\s+' + name + '\\s*\\([^)]*\\)\\s*\\{');
  const match = re.exec(source);
  assert.ok(match, 'missing function ' + name);
  let depth = 0, i = match.index + match[0].length - 1;
  for (; i < source.length; i++) {
    const c = source[i];
    if (c === '{') depth += 1;
    else if (c === '}' && --depth === 0) return source.slice(match.index, i + 1);
  }
  throw new Error('unterminated function ' + name);
}

test('syncBootHolding blocks play(0) while /api/playout or SYNC_REMOTE is pending, then enters directly on synced target index', () => {
  const syncBootBlock = html.slice(
    html.indexOf('const SYNC_BOOT_TIMEOUT_MS='),
    html.indexOf('if(syncBootHolding()){ _syncBootTimer=')
  );
  const rebuildFn = functionSource(html, 'rebuild');
  const syncTimelineFn = functionSource(html, 'syncTimeline');
  const syncIndexFn = functionSource(html, 'syncIndex');

  const played = [];
  let precacheCalls = 0;
  const ctx = vm.createContext({
    navigator: { onLine: true },
    scr: { circuit: 'admiranext', screen: 'admiranext03' },
    MODE_LOCK: false, URL_TAG: '', URL_SYNC: false, URL_IDS: [], AUDIENCE_REMOTE: false,
    _liveMode: false, _sdLock: null, _forcedTagPlayback: null, _liveTag: false,
    PREVIEW: { on: false, items: [] }, HOME_PREVIEW: false, VIRTUAL_PLAYER: false, directOn: false,
    _extendedAssignment: null,
    DEFAULT_DRAFT: { ready: true, managedEmpty: false, items: [
      { id: 'mj', title: 'Michael Jackson', type: 'video', _dur: 30 },
      { id: 'vid1', title: 'Video 1', type: 'video', _dur: 30 },
      { id: 'vid2', title: 'Video 2', type: 'video', _dur: 30 },
      { id: 'ht', title: 'Hotel Transilvania', type: 'video', _dur: 30 }
    ], name: 'Zona 0 · Previa' },
    all: [],
    playlist: [],
    cur: -1,
    syncOn: false,
    playoutMode: 'local',
    SYNC_REMOTE: null,
    SYNC_MASTER: 'admira.tv',
    _syncOwnPlaylist: false,
    gridInjected: [],
    XTORE_PARENT: '',
    _condPlaylist: false,
    _plPool: 0,
    _plSource: '',
    _liveTagFallback: false,
    _liveTagEmpty: '',
    _cortafuegos: 0,
    _porDefecto: '',
    _condFallback: false,
    seg: { medio: 'all', category: 'all', tag: '', ids: null },
    cfg: { max: 50 },
    TAG_DEFAULT: 'default',
    MOTOR_REFERENCIA: /^$/,
    CORTAFUEGOS_MIN: 1,
    stage: { innerHTML: '', querySelector: () => null },
    nowEl: { textContent: '' },
    $: () => ({ textContent: '' }),
    programScreen: () => 'admiranext03',
    programCircuit: () => 'admiranext',
    xtoreMusicEnabled: () => false,
    freshCancel: () => {},
    channelPool: () => [],
    esTinta: () => false,
    tieneTagDefault: () => false,
    matches: () => true,
    screenList: (list) => list.slice(),
    setLive: () => {},
    renderChan: () => {},
    renderRail: () => {},
    signagePlaylistPush: () => {},
    schedulePrecache: () => { precacheCalls += 1; },
    syncMasterOrder: () => ctx.SYNC_REMOTE.items,
    syncFallbackSlotMs: () => 20000,
    syncItemDurationMs: (it) => (Number(it._dur) || 20) * 1000,
    // Clock sits at 100s into the 120s loop -> index 3 (Hotel Transilvania), elapsed 10s
    syncNow: () => 100000,
    play: (idx) => { played.push({ idx, id: ctx.playlist[idx]?.id }); ctx.cur = idx; },
    setTimeout, clearTimeout
  });

  vm.runInContext(syncBootBlock + '\n' + syncTimelineFn + '\n' + syncIndexFn + '\n' + rebuildFn, ctx);

  // 1. Before /api/playout resolves, DEFAULT_DRAFT arrives and calls rebuild(false): MUST NOT play(0) (Michael Jackson)!
  assert.equal(ctx.syncBootHolding(), true);
  ctx.rebuild(false);
  assert.deepEqual(played, [], 'must never flash index 0 while playout mode is resolving');
  assert.equal(precacheCalls, 1, 'still schedules local precache while holding');

  // 2. /api/playout arrives with mode=synchronized, syncOn flips true, SYNC_REMOTE not yet loaded: STILL must not play(0)!
  vm.runInContext('_playoutBootResolved = true;', ctx);
  ctx.syncOn = true;
  ctx.playoutMode = 'sync';
  assert.equal(ctx.syncBootHolding(), true);
  ctx.rebuild(true);
  assert.deepEqual(played, [], 'must never play before SYNC_REMOTE arrives');

  // 3. SYNC_REMOTE arrives -> rebuild(true) enters DIRECTLY on index 3 (Hotel Transilvania) with 0 flashes of index 0!
  ctx.SYNC_REMOTE = {
    epochMs: 0,
    slotMs: 20000,
    offset: 0,
    items: ctx.DEFAULT_DRAFT.items.map(it => ({ ...it, _syncDurationLocked: true }))
  };
  assert.equal(ctx.syncBootHolding(), false);
  ctx.rebuild(true);
  assert.deepEqual(played, [{ idx: 3, id: 'ht' }]);
});

test('safe fallback releases sync boot hold if network fails so screen never stays black', () => {
  const syncBootBlock = html.slice(
    html.indexOf('const SYNC_BOOT_TIMEOUT_MS='),
    html.indexOf('if(syncBootHolding()){ _syncBootTimer=')
  );
  let rebuilt = 0;
  const ctx = vm.createContext({
    navigator: { onLine: true },
    scr: { circuit: 'admiranext', screen: 'admiranext03' },
    MODE_LOCK: false, URL_TAG: '', URL_SYNC: false, AUDIENCE_REMOTE: false,
    _liveMode: false, _sdLock: null, _forcedTagPlayback: null, _liveTag: false,
    PREVIEW: { on: false }, HOME_PREVIEW: false, VIRTUAL_PLAYER: false, directOn: false,
    _extendedAssignment: null,
    syncOn: true, SYNC_REMOTE: null, cur: -1,
    stage: { querySelector: () => null },
    rebuild: () => { rebuilt += 1; },
    setTimeout, clearTimeout
  });
  vm.runInContext(syncBootBlock, ctx);
  assert.equal(ctx.syncBootHolding(), true);
  ctx.releaseSyncBootFallback();
  assert.equal(ctx.syncBootHolding(), false);
  assert.equal(rebuilt, 1);
});

test('fetchSyncState fetches clock, theme and leader in parallel and play waits for seeked on synced seek', () => {
  const fetchSync = functionSource(html, 'fetchSyncState');
  assert.match(fetchSync, /Promise\.all\(\[syncP,\s*temaP,\s*leaderP\]\)/);
  const playFn = functionSource(html, 'play');
  assert.match(playFn, /_waitSyncSeek=!seamless&&syncOn&&syncElapsedMs\(\)>250/);
  assert.match(playFn, /v\.addEventListener\('seeked',\s*_reveal,\s*\{once:true\}\)/);
  assert.match(html, /cacheAdopt\(\)\.catch\(\(\)=>\{\}\)/);
});
