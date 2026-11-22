// The lower right quarter is reserved for metadata while the left dial is muted.
export function capsuleTags(item) {
  const tags = [...(Array.isArray(item?.tags) ? item.tags : []),
    ...Array.from(String(item?.comment || '').matchAll(/#([\p{L}\p{N}_-]+)/gu), match => match[1])];
  const out = new Set();
  for (const raw of tags) {
    const tag = String(raw).trim().replace(/^#+/, '');
    if (!tag || /^(?:t[ií]tulo|title)(?:$|[:=\s])/i.test(tag)) continue;
    if (/^(?:m[uú]sica|music)$/i.test(tag)) { out.add('#música'); out.add('#music'); }
    else out.add('#' + tag);
  }
  return [...out].join(' ');
}

export function createMuteInfo() {
  let current = null, started = 0;
  return function info(key, muted, title, tags, now) {
    if (!muted || !key) { current = null; return null; }
    if (key !== current) { current = key; started = now; }
    const elapsed = Math.max(0, now - started);
    const showTags = Math.floor(elapsed / 10000) % 2 === 1;
    return { text: showTags ? tags || 'Sin etiquetas / No tags' : title || 'Sin título / Untitled',
      phase: elapsed % 10000 };
  };
}

export function paintMuteInfo(canvas, info) {
  if (!info) return;
  const ctx = canvas.getContext('2d');
  const right = canvas.width - 14, bottom = canvas.height - 14;
  ctx.save();
  ctx.font = 'bold 29px system-ui, sans-serif';
  const length = ctx.measureText(info.text).width;
  const width = Math.min(canvas.width * 0.54, Math.ceil(length) + 24);
  const left = right - width;
  ctx.fillStyle = 'rgba(0,0,0,0.84)';
  ctx.fillRect(left, bottom - 54, width, 54);
  ctx.beginPath();
  ctx.rect(left + 10, bottom - 54, width - 20, 54);
  ctx.clip();
  const travel = Math.max(0, length - width + 24);
  const progress = Math.min(1, Math.max(0, (info.phase - 900) / 8200));
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ff9292';
  ctx.fillText(info.text, left + 12 - travel * progress, bottom - 26);
  ctx.restore();
}
