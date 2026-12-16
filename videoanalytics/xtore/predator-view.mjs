const PROFILE = 'M .50 .03 C .74 .03 .78 .20 .66 .29 C .85 .33 .91 .44 .94 .61 L .82 .64 L .70 .49 L .68 .68 L .79 .97 L .62 .97 L .50 .75 L .37 .97 L .21 .97 L .32 .68 L .30 .49 L .17 .65 L .05 .62 C .09 .43 .14 .35 .35 .29 C .23 .20 .27 .03 .50 .03 Z';

function drawGrid(context, width, height, phase = 0, offset = 0) {
  const spacing = width / 32;
  context.beginPath();
  for (let x = -spacing; x < width + spacing; x += spacing) {
    context.moveTo(x + offset, 0);
    for (let y = 0; y <= height + 12; y += 12) {
      context.lineTo(x + offset + Math.sin(y / 26 + phase) * offset, y);
    }
  }
  for (let y = 0; y < height; y += spacing) {
    context.moveTo(0, y + offset);
    context.lineTo(width, y - offset);
  }
  context.stroke();
}

// Fondo y siluetas sintéticas del Modo Depredador, reutilizables por otras vistas (ventanas de modos).
export function paintPredatorBackground(context, width, height) {
  context.fillStyle = '#091522';
  context.fillRect(0, 0, width, height);
  context.strokeStyle = '#173044';
  drawGrid(context, width, height);
}

export function paintPredatorPeople(context, canvas, predictions, frameWidth, frameHeight, roi, capturedAt) {
  const [left, top, regionWidth, regionHeight] = roi;
  const {width, height} = canvas;
  const phase = capturedAt / 160;
  const profile = new Path2D(PROFILE);
  for (const {class: category, bbox} of predictions || []) {
    if (category !== 'person' || !bbox?.every(Number.isFinite)) continue;
    const [x, y, w, h] = bbox;
    if (!(w > 0 && h > 0)) continue;
    context.save();
    const transform = context.getTransform();
    context.translate((left + x / frameWidth * regionWidth) * width, (top + y / frameHeight * regionHeight) * height);
    context.scale(w / frameWidth * regionWidth * width, h / frameHeight * regionHeight * height);
    context.clip(profile);
    context.setTransform(transform);
    context.fillStyle = 'rgba(89, 217, 240, .22)';
    context.fillRect(0, 0, width, height);
    context.strokeStyle = 'rgba(89, 217, 240, .50)';
    drawGrid(context, width, height, phase, 8);
    context.restore();
  }
}

// The renderer accepts boxes only. Every pixel is painted from synthetic shapes.
export function installPredatorView({button, canvas, stage, onToggle}) {
  const context = canvas.getContext('2d');
  let profile;
  let enabled = false;
  let timer;

  function reset() {
    clearTimeout(timer);
    if (!enabled) return;
    if (canvas.width !== 960) canvas.width = 960;
    if (canvas.height !== 540) canvas.height = 540;
    paintPredatorBackground(context, canvas.width, canvas.height);
  }

  function setEnabled(value) {
    value = !!value;
    if (value === enabled) return;
    enabled = value;
    button.setAttribute('aria-pressed', String(enabled));
    stage.classList.toggle('predator-active', enabled);
    canvas.hidden = !enabled;
    reset();
    onToggle(enabled);
  }
  button.addEventListener('click', () => setEnabled(!enabled));

  function update(predictions, frameWidth, frameHeight, roi, capturedAt) {
    if (!enabled) return;
    reset();
    paintPredatorPeople(context, canvas, predictions, frameWidth, frameHeight, roi, capturedAt);
    timer = setTimeout(reset, 1500);
  }

  return {get enabled() { return enabled; }, setEnabled, reset, update};
}
