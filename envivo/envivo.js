/* Vista de solo lectura. La sesión y el Xpacio se comprueban en el servidor. */
(function (G) {
  "use strict";
  var CADA_MS = 15000;
  function portadaSegura(url) {
    try {
      var u = new URL(String(url || ""));
      if (u.protocol !== "https:" || u.username || u.password || u.port) return "";
      if (u.hostname !== "stock.admira.store" && u.hostname !== "api.admira.store") return "";
      return u.href;
    } catch (_) { return ""; }
  }
  function duracion(seconds) {
    var s = Math.floor(Number(seconds));
    return Number.isFinite(s) && s > 0 ? Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0") : "";
  }
  G.AdmiraEnvivo = { portadaSegura: portadaSegura, duracion: duracion, refrescoMs: CADA_MS };
  var doc = G.document;
  if (!doc || !doc.getElementById) return;
  var timer = null, pending = null, controller = null, ultima = null, fallo = "", caducada = false;
  var el = function (id) { return doc.getElementById(id); };
  var txt = function (es, en) { return /^en/i.test(doc.documentElement.lang) ? en : es; };

  function portada(id, url, title) {
    var img = el(id + "Portada"), sin = el(id + "SinPortada"), src = portadaSegura(url);
    img.hidden = !src; sin.hidden = Boolean(src); img.alt = title || "";
    img.onerror = function () { img.hidden = true; sin.hidden = false; };
    if (!src) img.removeAttribute("src");
    else if (img.getAttribute("src") !== src) img.src = src;
  }
  function limpiar() {
    portada("ahora", "", ""); portada("siguiente", "", "");
    el("ahoraMeta").textContent = ""; el("siguienteTitulo").textContent = "—";
    el("siguienteNota").textContent = ""; el("cola").replaceChildren();
    el("playlistMeta").textContent = ""; el("emisionPunto").classList.remove("on");
  }
  function pintar() {
    el("sesionAviso").hidden = !caducada;
    if (fallo) {
      limpiar();
      el("ahoraTitulo").textContent = caducada ? txt("Inicia sesión para continuar.", "Sign in to continue.") : txt("No se ha podido actualizar.", "Unable to refresh.");
      el("emisionEstado").textContent = txt("Lectura no disponible", "Reading unavailable");
      el("envivoEstado").textContent = caducada ? txt("Tu sesión ha caducado o no tiene acceso.", "Your session has expired or does not have access.") : txt("Se reintentará automáticamente en 15 segundos.", "Retrying automatically in 15 seconds.");
      return;
    }
    if (!ultima) return;
    var actual = ultima.current, siguiente = ultima.next;
    var avisos = {
      paused: txt("Reproducción pausada", "Playback paused"),
      stalled: txt("Reproducción detenida", "Playback stalled"),
      offline: txt("Equipo sin señal", "No device signal"),
      standby: txt("Equipo en reposo", "Device on standby"),
      waiting: txt("Esperando reproducción", "Waiting for playback")
    };
    el("emisionPunto").classList.toggle("on", Boolean(actual));
    el("emisionEstado").textContent = actual ? txt("En emisión", "On air") : avisos[ultima.estado] || txt("Sin emisión confirmada", "No confirmed playback");
    el("playlistMeta").textContent = ultima.trackCount + txt(" piezas · actualización cada 15 s", " tracks · refreshes every 15 s");
    el("ahoraTitulo").textContent = actual ? actual.title : ultima.estado === "empty" ? txt("Playlist vacía", "Empty playlist") : txt("Esperando emisión", "Waiting for playback");
    el("ahoraMeta").textContent = actual ? [duracion(actual.seconds), txt("Reproducción confirmada por el player", "Playback confirmed by the player")].filter(Boolean).join(" · ") : ultima.estado === "empty" ? txt("No hay piezas programadas en este Xpacio.", "There are no tracks scheduled for this venue.") : txt("La playlist está disponible. El player todavía no confirma una pista actual.", "The playlist is available. The player has not confirmed a current track yet.");
    portada("ahora", actual && actual.cover, actual && actual.title);
    el("siguienteTitulo").textContent = siguiente ? siguiente.title : "—";
    el("siguienteNota").textContent = siguiente ? [duracion(siguiente.seconds), actual ? txt("Siguiente en la cola", "Next in the queue") : txt("Primera de la playlist · emisión por confirmar", "First in the playlist · playback unconfirmed")].filter(Boolean).join(" · ") : txt("No hay otra pieza en cola.", "There is no other track in the queue.");
    portada("siguiente", siguiente && siguiente.cover, siguiente && siguiente.title);
    var nodes = (ultima.upcoming || []).map(function (track) {
      var li = doc.createElement("li"), name = doc.createElement("span"), time = doc.createElement("span");
      name.textContent = track.title; time.textContent = duracion(track.seconds); time.className = "meta";
      if (actual && actual.id === track.id) { li.className = "actual"; name.textContent += txt(" · Ahora", " · Now"); }
      li.append(name, time); return li;
    });
    el("cola").replaceChildren.apply(el("cola"), nodes);
    var at = new Date(ultima.refreshedAt);
    var hora = Number.isFinite(at.getTime()) ? at.toLocaleTimeString(/^en/i.test(doc.documentElement.lang) ? "en-GB" : "es-ES", {hour:"2-digit",minute:"2-digit",second:"2-digit"}) : "";
    el("envivoEstado").textContent = txt("Actualizado", "Updated") + (hora ? " " + hora : "") + txt(" · refresco automático cada 15 s", " · auto refresh every 15 s");
  }
  function refrescar() {
    if (pending || caducada) return pending || Promise.resolve();
    controller = new G.AbortController();
    var timeout = G.setTimeout(function () { controller.abort(); }, 12000);
    pending = G.fetch("/api/envivo", {method:"GET", credentials:"same-origin", cache:"no-store", signal:controller.signal})
      .then(function (r) {
        if (r.status === 401 || r.status === 403) { caducada = true; G.clearInterval(timer); throw new Error("session"); }
        if (!r.ok) throw new Error("read");
        return r.json();
      }).then(function (data) {
        if (!data || data.ok !== true) throw new Error("read");
        ultima = data; fallo = "";
      }).catch(function () { ultima = null; fallo = "read"; })
      .finally(function () { G.clearTimeout(timeout); pending = null; controller = null; pintar(); });
    return pending;
  }
  function arrancar() {
    refrescar(); timer = G.setInterval(refrescar, CADA_MS);
    el("envivoRefrescar").addEventListener("click", refrescar);
    doc.addEventListener("admira:languagechange", pintar);
    doc.addEventListener("visibilitychange", function () { if (!doc.hidden) refrescar(); });
    G.addEventListener("pagehide", function () { G.clearInterval(timer); if (controller) controller.abort(); });
    G.addEventListener("pageshow", function (e) { if (e.persisted && !caducada) { refrescar(); timer = G.setInterval(refrescar, CADA_MS); } });
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", arrancar);
  else arrancar();
})(window);
