// Esfera del Apple Watch Ultra (410 × 502) o pantalla del iPhone Pro Max (440 × 956, con Dynamic Island): esquinas
// redondeadas, pieza en contain y rótulos discretos.
import { containFrame } from './galleon-layout.mjs';
import { WATCH_SCREEN } from './apple-watch-sync.mjs';

function roundedPath(context, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(r, 0);
  context.lineTo(width - r, 0);
  context.arcTo(width, 0, width, r, r);
  context.lineTo(width, height - r);
  context.arcTo(width, height, width - r, height, r);
  context.lineTo(r, height);
  context.arcTo(0, height, 0, height - r, r);
  context.lineTo(0, r);
  context.arcTo(0, 0, r, 0, r);
  context.closePath();
}

/** Pinta la esfera: fondo negro, la pieza centrada sin deformar y, si procede, el contador y el símbolo de pausa. */
export function paintWatch(canvas, source, { paused = false, counter = '', clock = '', screen = WATCH_SCREEN, slice = null } = {}) {
  const { width, height, radius, island = false } = screen;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No se pudo abrir el lienzo del reloj.');
  context.save();
  context.clearRect(0, 0, width, height);
  roundedPath(context, width, height, radius);
  context.clip();
  context.fillStyle = '#000';
  context.fillRect(0, 0, width, height);
  const sourceWidth = source?.videoWidth || source?.naturalWidth || source?.width;
  const sourceHeight = source?.videoHeight || source?.naturalHeight || source?.height;
  if (source && sourceWidth && sourceHeight && slice) {
    // Pared extendida: este aparato pinta su trozo de la composición, a pantalla llena.
    context.drawImage(source, slice.x * sourceWidth, slice.y * sourceHeight, slice.w * sourceWidth, slice.h * sourceHeight, 0, 0, width, height);
  } else if (source && sourceWidth && sourceHeight) {
    const frame = containFrame(sourceWidth, sourceHeight, width, height);
    context.drawImage(source, frame.x, frame.y, frame.width, frame.height);
  }
  if (island) {
    // Dynamic Island: la píldora negra del iPhone, en su sitio, por encima de la pieza.
    context.fillStyle = '#000';
    context.beginPath();
    context.roundRect(width / 2 - 63, 11, 126, 37, 18.5);
    context.fill();
  }
  if (clock) {
    context.font = '600 30px system-ui, -apple-system, sans-serif';
    context.textAlign = 'right';
    context.textBaseline = 'top';
    context.fillStyle = 'rgba(0,0,0,.45)';
    context.fillRect(width - 118, 18, 104, 42);
    context.fillStyle = '#fff';
    context.fillText(clock, width - 24, 24);
  }
  if (counter) {
    context.font = '600 22px system-ui, -apple-system, sans-serif';
    context.textAlign = 'left';
    context.textBaseline = 'bottom';
    context.fillStyle = 'rgba(0,0,0,.45)';
    context.fillRect(18, height - 60, 20 + context.measureText(counter).width, 40);
    context.fillStyle = '#fff';
    context.fillText(counter, 28, height - 26);
  }
  if (paused) {
    context.fillStyle = 'rgba(0,0,0,.35)';
    context.fillRect(0, 0, width, height);
    context.fillStyle = 'rgba(255,255,255,.92)';
    context.fillRect(width / 2 - 34, height / 2 - 44, 24, 88);
    context.fillRect(width / 2 + 10, height / 2 - 44, 24, 88);
  }
  context.restore();
}
