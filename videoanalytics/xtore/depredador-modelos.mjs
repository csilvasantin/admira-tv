// Modelos ligeros, solo en este navegador y solo bajo demanda, para los filtros avanzados del Depredador.
// - Caras: face-api 1.7.15 (MIT) sobre el mismo tfjs 4.22.0 que ya usa el detector (sin segundo tfjs ni
//   segundo analizador). Solo recibe el recorte de la cabeza de la presa; devuelve sexo y edad estimados.
// - Matrícula: tesseract.js 5 (Apache-2.0) en un worker. Solo recibe el recorte de la parte baja del
//   vehículo. El texto leído se convierte en año dentro de plateYearFromText y se descarta: nunca se
//   guarda, envía, registra ni muestra. Sin caché del modelo en IndexedDB.
import {plateYearFromText, findPlateRegion} from './depredador-atributos.mjs';

const VENDOR = new URL('./vendor/', import.meta.url);
const TESS_CORE = 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1/';
const TESS_LANG = 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int/';

export const modelState = {face: 'off', ocr: 'off'};
let faceP = null, faceFailAt = 0;
function loadFace() {
  if (faceP) return faceP;
  if (Date.now() - faceFailAt < 30000) return Promise.reject(new Error('reintento pendiente'));
  modelState.face = 'loading';
  faceP = (async () => {
    if (!globalThis.tf?.ready) throw new Error('tfjs no disponible');
    const faceapi = await import(new URL('face-api/face-api.esm-globaltf.mjs', VENDOR).href);
    const m = new URL('face-api/model/', VENDOR).href;
    await faceapi.nets.tinyFaceDetector.loadFromUri(m);
    await faceapi.nets.ageGenderNet.loadFromUri(m);
    modelState.face = 'ready';
    return faceapi;
  })().catch(error => { faceP = null; faceFailAt = Date.now(); modelState.face = 'error'; throw error; });
  return faceP;
}
// Devuelve {sexo, age} o null si no hay cara visible en el recorte.
export async function estimateFace(canvas) {
  const faceapi = await loadFace();
  const r = await faceapi.detectSingleFace(canvas, new faceapi.TinyFaceDetectorOptions({inputSize: 224, scoreThreshold: 0.35})).withAgeAndGender();
  if (!r) return null;
  return {sexo: r.genderProbability >= 0.6 ? (r.gender === 'male' ? 'hombre' : 'mujer') : null, age: Number.isFinite(r.age) ? r.age : null};
}

let ocrP = null, ocrFailAt = 0;
function loadOcr() {
  if (ocrP) return ocrP;
  if (Date.now() - ocrFailAt < 30000) return Promise.reject(new Error('reintento pendiente'));
  modelState.ocr = 'loading';
  ocrP = (async () => {
    const T = await import(new URL('tesseract/tesseract.esm.min.js', VENDOR).href);
    const createWorker = T.createWorker || T.default?.createWorker;
    const worker = await createWorker('eng', 1, {
      workerPath: new URL('tesseract/worker.min.js', VENDOR).href, workerBlobURL: false,
      corePath: TESS_CORE, langPath: TESS_LANG, cacheMethod: 'none', logger: () => {}, errorHandler: () => {},
    });
    await worker.setParameters({tessedit_char_whitelist: '0123456789BCDFGHJKLMNPRSTVWXYZ ', tessedit_pageseg_mode: '6'});
    modelState.ocr = 'ready';
    return worker;
  })().catch(error => { ocrP = null; ocrFailAt = Date.now(); modelState.ocr = 'error'; throw error; });
  return ocrP;
}
// Devuelve solo el año estimado de la matrícula (o null). Nunca el texto.
export async function estimatePlateYear(canvas) {
  const worker = await loadOcr();
  // Primero se busca la placa (franja clara alargada) y se lee como una sola línea; si no aparece,
  // se lee el recorte entero como bloque.
  let target = canvas, psm = '6';
  try {
    const small = document.createElement('canvas');
    const sc = Math.min(1, 240 / canvas.width);
    small.width = Math.max(1, Math.round(canvas.width * sc)); small.height = Math.max(1, Math.round(canvas.height * sc));
    const sx = small.getContext('2d', {willReadFrequently: true});
    sx.drawImage(canvas, 0, 0, small.width, small.height);
    const r = findPlateRegion(sx.getImageData(0, 0, small.width, small.height));
    if (r) {
      const pad = r.h * 0.25, x = Math.max(0, (r.x - pad) / sc), y = Math.max(0, (r.y - pad) / sc);
      const w = Math.min(canvas.width - x, (r.w + pad * 2) / sc), h = Math.min(canvas.height - y, (r.h + pad * 2) / sc);
      const k = Math.max(1, 64 / h);
      const plate = document.createElement('canvas');
      plate.width = Math.round(w * k); plate.height = Math.round(h * k);
      plate.getContext('2d').drawImage(canvas, x, y, w, h, 0, 0, plate.width, plate.height);
      target = plate; psm = '7';
    }
  } catch {}
  await worker.setParameters({tessedit_pageseg_mode: psm});
  const result = await worker.recognize(target);
  return plateYearFromText(result?.data?.text || '');
}
