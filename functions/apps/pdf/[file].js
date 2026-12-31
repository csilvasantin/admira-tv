import { homePdfFile, publicMediaFile } from "../_public-media.js";

// La portada lleva sus 40 dosieres en el despliegue. Los PDF anteriores de la
// lanzadera protegida siguen en R2 VIDEOS. Ni una ruta del catálogo ni un objeto
// existente en R2 bastan para publicar otro documento: ambas listas son cerradas.
const CACHE = "public, max-age=3600";

function notFound(head = false) {
  return new Response(head ? null : "Not found", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function download(body, file, headers = new Headers(), status = 200) {
  headers = new Headers(headers);
  headers.set("Content-Type", "application/pdf");
  headers.set("Content-Disposition", `attachment; filename="admira-${file}"`);
  headers.set("Cache-Control", CACHE);
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(body, { status, headers });
}

async function servePdf(context, head) {
  const { params, env } = context;
  let file = Array.isArray(params.file) ? params.file[0] : params.file;
  try { file = decodeURIComponent(String(file || "")); }
  catch (_) { return notFound(head); }
  const localFile = homePdfFile(file);
  const legacyFile = publicMediaFile(file, "pdf");
  if (!localFile && !legacyFile) return notFound(head);

  if (localFile) {
    // next() llega al servidor de assets de Pages; no se hace fetch a la propia
    // Function (evita recursión) ni se reconstruye un PDF en cada petición.
    const asset = await context.next();
    if (asset.ok && /^application\/pdf(?:;|$)/i.test(asset.headers.get("Content-Type") || "")) {
      return download(head ? null : asset.body, localFile, asset.headers, asset.status);
    }
    if (!legacyFile) return notFound(head);
  }

  const bucket = env.VIDEOS;
  if (!bucket) return new Response(head ? null : "PDF storage not configured", { status: 500 });
  const obj = await (head ? bucket.head(legacyFile) : bucket.get(legacyFile));
  if (!obj) return notFound(head);
  const headers = new Headers({ "Content-Length": String(obj.size) });
  if (obj.httpEtag) headers.set("ETag", obj.httpEtag);
  return download(head ? null : obj.body, legacyFile, headers);
}

export function onRequestGet(context) { return servePdf(context, false); }
export function onRequestHead(context) { return servePdf(context, true); }
