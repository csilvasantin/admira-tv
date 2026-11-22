// Paneles del gemelo de la taza sobre el menú común de AInimation (site-shell):
// izquierda = chat y proyecto · derecha = cámara y guía · abajo = consola Expert.
await import('/assets/site-shell.mjs?v=692590f');
const header = document.querySelector('[data-ain-shell]'), ui = header?.ainQuadraticUI;
const $ = id => document.getElementById(id);
const API = new URL('.', import.meta.url);

if (ui) {
  ui.panels.options.append($('tpl-options').content);
  ui.panels.advanced.append($('tpl-advanced').content);

  // Expert: se reutiliza la barra de una línea del site, con la consola de la taza.
  const expert = ui.panels.expert, form = expert.querySelector('form'), input = form.querySelector('input'), log = expert.querySelector('.ain-quad-log');
  form.id = 'command-form'; input.id = 'command'; log.id = 'terminal';
  delete input.dataset.shellPlaceholderEs; delete input.dataset.shellPlaceholderEn;
  input.placeholder = 'help · status · señal · siguiente · toque · deslizar · mantener · boton · encender · base · enviar · vista frente|izquierda|derecha|arriba · /demo 1|2|stop';
  log.textContent = '';

  // La barra Expert no tapa la taza: el contenido reserva su altura (que el site recuerda).
  const reserve = () => {
    const open = !expert.hidden, h = open ? expert.getBoundingClientRect().height : 0;
    document.documentElement.style.setProperty('--taza-expert-h', h + 'px');
    expert.classList.toggle('taza-expert-tall', open && h >= 130);
  };
  new ResizeObserver(reserve).observe(expert);
  new MutationObserver(reserve).observe(expert, { attributes: true, attributeFilter: ['hidden', 'style'] });
  reserve();

  // La guía (avatar) solo se carga cuando se abre el panel derecho.
  new MutationObserver(() => { const f = $('guide-avatar'); if (!ui.panels.advanced.hidden && f && !f.src) f.src = f.dataset.src; })
    .observe(ui.panels.advanced, { attributes: true, attributeFilter: ['hidden'] });

  const script = src => new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = new URL(src, API).href; s.onload = resolve; s.onerror = reject; document.head.append(s); });
  await script('demo.js?v=demo-1');
  await script('control.js?v=twin-1');

  // Órdenes propias del gemelo; el resto sigue en la consola del player (control.js).
  const player = form.onsubmit;
  const print = text => { log.textContent += (log.textContent ? '\n' : '') + new Date().toLocaleTimeString() + ' ' + text; log.scrollTop = log.scrollHeight; };
  form.onsubmit = event => {
    const raw = input.value.trim(), [cmd, arg] = raw.toLowerCase().replace(/^\//, '').split(/\s+/), twin = window.TazaTwin;
    const answer = !twin ? null : ({
      'señal': () => { twin.select(-1); return 'Señal real del player.'; }, senal: () => { twin.select(-1); return 'Señal real del player.'; },
      siguiente: () => { twin.next(); return 'Pieza: ' + twin.signal(); }, anterior: () => { twin.previous(); return 'Pieza: ' + twin.signal(); },
      toque: () => twin.interact('touch'), deslizar: () => twin.interact('swipe', arg === 'derecha' ? -1 : 1),
      mantener: () => twin.interact('hold'), boton: () => twin.interact('power'), 'botón': () => twin.interact('power'),
      encender: () => twin.interact('power', 'hold'), apagar: () => twin.interact('power', 'hold'), base: () => twin.interact('dock'),
      enviar: () => { twin.send(); return 'Enviando a la taza física lo que muestra el gemelo…'; },
      vista: () => twin.view(arg) ? 'Vista ' + arg + '.' : 'Usa: vista frente|izquierda|derecha|arriba|detras',
      gemelo: () => 'señal · siguiente · anterior · toque · deslizar [derecha] · mantener · boton · encender|apagar · base · enviar · vista <lado>',
    })[cmd];
    if (!answer) return player.call(form, event);
    event.preventDefault(); input.value = '';
    print('› ' + raw); print(answer());
  };
}

// Chat (panel izquierdo)
$('chat-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const field = $('chat-text'), text = field.value.trim();
  if (!text) return;
  field.disabled = true;
  try {
    const r = await fetch(new URL('api/log', API), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ author: 'Carlos', text, via: 'web' }) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    field.value = '';
  } catch (e) { field.placeholder = 'No se pudo enviar: ' + e.message; }
  finally { field.disabled = false; field.focus(); }
});

// Cámara local (panel derecho): la imagen no sale del navegador.
let stream = null;
$('camera-open')?.addEventListener('click', async () => {
  const video = $('camera'), state = $('camera-state'), button = $('camera-open');
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; button.textContent = 'Abrir cámara'; state.textContent = 'Cámara cerrada.'; return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
    video.srcObject = stream; button.textContent = 'Cerrar cámara'; state.textContent = 'En directo · la imagen no sale de este navegador.';
  } catch (e) { state.textContent = e.name === 'NotAllowedError' ? 'Permite la cámara y vuelve a pulsar.' : 'No se pudo abrir la cámara: ' + e.message; }
});
addEventListener('pagehide', () => stream?.getTracks().forEach(t => t.stop()));
