'use strict';

const deck = document.querySelector('#deck');
const aviso = document.querySelector('#estado');
const respuesta = document.querySelector('#respuesta');
const botones = new Map();
let visible = null, enviando = false;

for (let fila = 0; fila < 4; fila++) {
  for (let col = 0; col < 8; col++) {
    const pos = col + ',' + fila;
    const boton = document.createElement('button');
    boton.className = 'tecla';
    boton.disabled = true;
    boton.style.backgroundPosition = (col / 7 * 100) + '% ' + (fila / 3 * 100) + '%';
    boton.addEventListener('click', () => pulsar(pos));
    deck.append(boton);
    botones.set(pos, boton);
  }
}

function pintarTeclas(estado) {
  const sala = !estado.reposo && estado.terminator?.abierta ? estado.terminator : null;
  deck.classList.toggle('sala', Boolean(sala));
  aviso.textContent = sala ? 'Terminator · ' + (sala.operador || 'Mando libre')
    : estado.reposo ? 'Reposo · admira.tv player'
    : estado.pagina + (estado.habilitadas.length ? '' : ' · visualización');
  for (const [pos, boton] of botones) {
    const tecla = estado.teclas[pos];
    const mando = sala?.teclas[pos];
    boton.disabled = sala ? !mando?.action : !estado.habilitadas.includes(pos);
    boton.title = sala ? [mando?.label, mando?.result || mando?.detail].filter(Boolean).join(' · ')
      : tecla?.t || tecla?.n || 'Tecla ' + pos;
    boton.setAttribute('aria-label', boton.title);
    if (mando) {
      const titulo = document.createElement('b'), detalle = document.createElement('small');
      titulo.textContent = mando.label;
      detalle.textContent = mando.result || mando.detail || '';
      boton.replaceChildren(titulo, detalle);
    } else if (boton.childNodes.length) {
      boton.replaceChildren();
    }
  }
}

async function pintar() {
  try {
    const r = await fetch('/estado');
    const estado = await r.json();
    if (!r.ok) throw new Error(estado.error);
    if (visible?.revision !== estado.revision) {
      const img = new Image();
      img.src = '/cara.png?v=' + estado.revision;
      await img.decode();
      for (const b of botones.values()) b.style.backgroundImage = 'url(' + img.src + ')';
    }
    visible = estado;
    pintarTeclas(estado);
  } catch (e) {
    visible = null;
    aviso.textContent = e.message;
    for (const b of botones.values()) b.disabled = true;
  } finally {
    setTimeout(pintar, 750);
  }
}

async function pulsar(pos) {
  if (enviando || !visible || botones.get(pos).disabled) return;
  enviando = true;
  const instante = visible;
  const sala = !instante.reposo && instante.terminator?.abierta ? instante.terminator : null;
  try {
    const r = await fetch(sala ? '/terminator' : '/pulsar', {method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({revision: sala?.revision || instante.revision, pos, revisionMando: instante.terminator?.revision})});
    const resultado = await r.json();
    if (!r.ok) throw new Error(resultado.error);
    if (visible === instante && resultado.terminator) {
      visible = {...instante, terminator: resultado.terminator};
      pintarTeclas(visible);
    }
    respuesta.textContent = resultado.confirmar ? 'Pulsa Liberar todos de nuevo en 4 segundos para confirmar.' : 'Pulsación enviada';
  } catch (e) {
    respuesta.textContent = e.message;
  } finally {
    enviando = false;
  }
}

pintar();


const AINIMATION = ['https://ainimation.studio', 'https://www.ainimation.studio'];
const autorizar = document.querySelector('#autorizar');
if (location.hash === '#ainimation' && window.opener) {
  autorizar.hidden = false;
  autorizar.addEventListener('click', () => {
    // postMessage entrega el puerto solo al origen exacto de la ventana que abrió el panel.
    const canales = AINIMATION.map(() => new MessageChannel());
    let puertoActivo;
    const responder = port => async ({data}) => {
      if (!data || !Number.isSafeInteger(data.id) || (puertoActivo && puertoActivo !== port)) return;
      const {id, route, revision, revisionMando, pos} = data;
      try {
        let init;
        let path;
        switch (route) {
          case 'estado': path = '/estado'; break;
          case 'cara':
            if (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision)) return;
            path = '/cara.png?v=' + revision;
            break;
          case 'pulsar':
          case 'terminator':
            path = '/' + route;
            init = {method: 'POST', headers: {'Content-Type': 'application/json'},
              body: JSON.stringify({revision, revisionMando, pos})};
            break;
          default: return;
        }
        if (!puertoActivo) {
          puertoActivo = port;
          for (const channel of canales) {
            if (channel.port1 !== port) channel.port1.close();
          }
        }
        const result = await fetch(path, init);
        if (route === 'cara' && result.ok) {
          const image = await result.arrayBuffer();
          port.postMessage({id, image}, [image]);
        } else {
          const resultBody = await result.json();
          port.postMessage(result.ok ? {id, result: resultBody} : {id, error: resultBody.error});
        }
      } catch {
        port.postMessage({id, error: 'El puente local no responde'});
      }
    };
    AINIMATION.forEach((origin, i) => {
      const {port1, port2} = canales[i];
      port1.onmessage = responder(port1);
      window.opener.postMessage({type: 'admira-stream-deck-control'}, origin, [port2]);
    });
    autorizar.disabled = true;
    autorizar.textContent = 'Control autorizado. Deja abierta esta ventana.';
  }, {once: true});
}
