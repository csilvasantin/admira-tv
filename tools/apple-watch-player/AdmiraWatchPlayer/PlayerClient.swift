import Foundation

/// Lo que la esfera enseña ahora.
struct OnAir: Equatable {
    var source = "none"          // none | off | playout | playlist
    var track: Track? = nil
    var index = -1
    var total = 0
    var positionMs: Ms = 0       // posición dentro del turno (reloj del servidor)
}

/// Respuesta de /api/playout: sólo lo que el reloj necesita.
struct PlayoutPlan: Codable {
    struct Variants: Codable { let landscape: PlaylistItem?; let portrait: PlaylistItem? }
    let ok: Bool?
    let serverNow: Double?
    let power: String?
    let updatedAt: Double?
    let item: PlaylistItem?
    let variants: Variants?
    /// Sin red y sin plan guardado: autónomo (la playlist propia manda), que es lo que haría la flota sin playout.
    static let autonomous = PlayoutPlan(ok: true, serverNow: nil, power: nil, updatedAt: nil, item: nil, variants: nil)
}

struct PlaylistResponse: Decodable {
    struct Draft: Codable { let name: String?; let rev: Double?; let items: [PlaylistItem] }
    let ok: Bool?
    let draft: Draft?
    let auto: [PlaylistItem]?
}

/// Lo que se guarda en disco para emitir sin internet (Carlos, 22-nov-2026: «si no tiene internet tienen que
/// reproducirse igual»): la última playlist (propia + dirigidas + etiquetadas), el último plan del playout y el desfase
/// del reloj de servidor. Con eso y la caché de medios, el aparato arranca y emite igual sin red.
struct PersistedState: Codable {
    var draft: PlaylistResponse.Draft?
    var auto: [PlaylistItem] = []
    var tagged: [PlaylistItem] = []
    var plan: PlayoutPlan?
    var clockOffset = 0.0
    var savedAt = 0.0
    var screen: String? = nil   // pantalla a la que pertenece: al revincular no se restaura la de otra
}

struct Command: Decodable, Equatable { let nonce: String; let action: String; let expires: Double }
struct StateReply: Decodable { let ok: Bool?; let command: Command? }

/// Reloj de servidor + playlist + playout, latido y órdenes del gemelo. Mismas constantes que assets/apple-watch-player.mjs.
@MainActor
final class PlayerClient: ObservableObject {
    enum Conn { case loading, ok, offline }
    static var screen: String { Pairing.screen }
    static let base = URL(string: "https://admira.tv/")!
    static let stockIndex = URL(string: "https://stock.admira.store/stock/index.json")!
    static let version = "watch-" + (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0")

    @Published private(set) var onAir = OnAir()
    @Published private(set) var paused = false
    @Published private(set) var conn: Conn = .loading
    @Published private(set) var playlistName = ""
    @Published var flash = ""
    @Published private(set) var wallMode = "own"   // own | sync | extended (/api/wall); la pantalla efectiva cambia en sync/extended
    @Published private(set) var wallGroup = ""     // trio | iphone-galleon | …
    @Published private(set) var wallScreen = ""    // pantalla cuya playlist se comparte en sync/extended
    @Published private(set) var demo = Pairing.isDemo  // sin vincular: sólo lee la playlist de demo, no late ni obedece

    private var tasks: [Task<Void, Never>] = []
    private var clockOffset = 0.0
    private var clockRtt = Double.infinity   // latencia de la muestra que fijó clockOffset
    private var clockAt = Date.distantPast
    private var plan: PlayoutPlan?
    private var draft: PlaylistResponse.Draft?
    private var auto: [PlaylistItem] = []
    private var tagged: [PlaylistItem] = []
    private var slots: [Slot] = []
    private var rev = ""
    private var jumpMs: Ms = 0
    private var jumpRev = ""
    private var pausedAt: Ms? = nil
    private var lastAck: String? = nil
    private var lastOk = Date.distantPast
    let cache = MediaCache.shared
    private static let stateFile: URL = {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first ?? FileManager.default.temporaryDirectory
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        return base.appendingPathComponent("admira-player-state.json")
    }()
    private let session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForRequest = 8
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: c)
    }()

    var serverNowMs: Ms { Ms((Date().timeIntervalSince1970 + clockOffset) * 1000) }

    func start() {
        guard tasks.isEmpty else { return }
        demo = Pairing.isDemo
        restore()
        if demo {
            // Demo (App Store, 28-nov-2026): ni playout, ni Stock, ni pared, ni latido, ni órdenes; nada sale del aparato.
            plan = .autonomous
            tasks = [
                loop(seconds: 12) { await self.refreshPlaylist() },
                loop(seconds: 0.5) { self.program() },
            ]
            return
        }
        tasks = [
            loop(seconds: 2.5) { await self.refreshPlayout() },
            loop(seconds: 12) { await self.refreshPlaylist() },
            loop(seconds: 60) { await self.refreshStock() },
            loop(seconds: 0.5) { self.program() },
            loop(seconds: 10) { await self.beat() },
            loop(seconds: 2) { await self.receiveCommand() },
            loop(seconds: 5) { await self.refreshWall() },
        ]
    }
    func stop() { tasks.forEach { $0.cancel() }; tasks = [] }

    /// Otra pantalla (o la demo): se olvida lo de la anterior y se arranca de cero.
    func relink() {
        stop()
        plan = nil; draft = nil; auto = []; tagged = []; slots = []; rev = ""; jumpMs = 0; jumpRev = ""
        pausedAt = nil; paused = false; lastAck = nil; playlistName = ""; flash = ""
        wallMode = "own"; wallGroup = ""; wallScreen = ""
        onAir = OnAir(); conn = .loading
        start()
    }

    // ── Sin internet: lo último conocido, guardado en disco ──
    private func restore() {
        guard let data = try? Data(contentsOf: Self.stateFile), let saved = try? JSONDecoder().decode(PersistedState.self, from: data),
              (saved.screen ?? Device.screen) == PlayerClient.screen else { return }
        clockOffset = saved.clockOffset
        draft = saved.draft; auto = saved.auto; tagged = saved.tagged
        plan = saved.plan ?? .autonomous
        NSLog("[AdmiraWatch] estado restaurado de disco (%@): %d piezas propias, %d dirigidas, %d etiquetadas", Date(timeIntervalSince1970: saved.savedAt).description, draft?.items.count ?? 0, auto.count, tagged.count)
        composePlaylist()
        program()
    }
    private func persist() {
        let state = PersistedState(draft: draft, auto: auto, tagged: tagged, plan: plan, clockOffset: clockOffset, savedAt: Date().timeIntervalSince1970, screen: PlayerClient.screen)
        if let data = try? JSONEncoder().encode(state) { try? data.write(to: Self.stateFile, options: .atomic) }
    }

    private func loop(seconds: Double, _ body: @escaping @MainActor () async -> Void) -> Task<Void, Never> {
        Task { [weak self] in
            while !Task.isCancelled, self != nil {
                await body()
                try? await Task.sleep(nanoseconds: UInt64(seconds * 1_000_000_000))
            }
        }
    }

    private func get<T: Decodable>(_ url: URL, _ type: T.Type) async -> T? {
        guard let (data, response) = try? await session.data(from: url), (response as? HTTPURLResponse)?.statusCode == 200 else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }

    /// Pantalla cuya playlist se emite: la propia, o la compartida de la pared en sync/extended.
    var effectiveScreen: String { wallMode != "own" && !wallScreen.isEmpty ? wallScreen : PlayerClient.screen }
    /// Trozo de la composición que pinta este aparato (sólo en el mural extendido, nunca en el espejo iPhone·Galleon).
    func wallSlice(sourceW: Double, sourceH: Double) -> WallRect? {
        wallMode == "extended" ? Wall.slice(group: wallGroup, for: PlayerClient.screen, sourceW: sourceW, sourceH: sourceH) : nil
    }

    // ── Pared: modo compartido (el servidor resuelve qué grupo manda para esta pantalla) ──
    private func refreshWall() async {
        guard Wall.isMember(PlayerClient.screen) else { return }
        guard let state = await get(PlayerClient.base.appendingPathComponent("api/wall").appending(queryItems: [.init(name: "screen", value: PlayerClient.screen)]), WallState.self),
              let mode = state.mode, ["own", "sync", "extended"].contains(mode) else { return }
        let group = state.group ?? ""
        let screen = state.screen ?? ""
        guard mode != wallMode || group != wallGroup || screen != wallScreen else { return }
        let before = effectiveScreen
        wallMode = mode
        wallGroup = group
        wallScreen = screen
        NSLog("[AdmiraWatch] pared: grupo %@ modo %@", group, mode)
        program() // misma playlist, otra rendición (vertical ↔ horizontal) al instante
        if effectiveScreen != before {
            // Otra playlist: se vacía lo compuesto y se recarga al instante.
            draft = nil; auto = []; tagged = []; slots = []; rev = ""; jumpMs = 0; jumpRev = ""
            if onAir.source == "playlist" { onAir = OnAir(source: "playlist") }
            await refreshPlaylist()
            await refreshStock()
        }
    }

    // ── Señal de la flota ──
    private func refreshPlayout() async {
        let start = Date()
        guard let next = await get(PlayerClient.base.appendingPathComponent("api/playout").appending(queryItems: [.init(name: "screen", value: effectiveScreen)]), PlayoutPlan.self), next.ok == true else {
            if Date().timeIntervalSince(lastOk) > 10 { conn = .offline }
            if plan == nil { plan = .autonomous; program() } // sin red y sin nada guardado: la playlist propia manda igual
            return
        }
        if let serverNow = next.serverNow { adoptClock(serverNow: serverNow / 1000, rtt: Date().timeIntervalSince(start)) }
        plan = next
        lastOk = Date(); conn = .ok
        program()
        persist()
        if let track = onAir.track, onAir.source == "playout" { cache.want([track] + slots.compactMap(\.face)) }
    }

    /// Reloj de servidor a lo NTP: sólo manda la muestra de menor latencia (una respuesta lenta desplazaba la estimación
    /// hasta ±2 s y la pieza «arrancaba dos o tres veces» al resincronizar; Carlos, 22-nov-2026). La mejor muestra
    /// caduca a los 10 min para seguir la deriva del reloj del aparato.
    private func adoptClock(serverNow: Double, rtt: Double) {
        let fresh = Date().timeIntervalSince(clockAt) < 600
        guard !fresh || rtt <= clockRtt * 1.5 else { return }
        let offset = serverNow + rtt / 2 - Date().timeIntervalSince1970
        if !fresh || abs(offset - clockOffset) > 0.25 { clockOffset = offset }
        clockRtt = rtt; clockAt = Date()
    }

    private func refreshPlaylist() async {
        guard let data = await get(PlayerClient.base.appendingPathComponent("api/playlist").appending(queryItems: [.init(name: "screen", value: effectiveScreen)]), PlaylistResponse.self),
              data.ok == true, let draft = data.draft else { if demo { conn = .offline }; return }
        if demo { conn = .ok } // en demo no hay playout: el piloto lo pone la playlist
        self.draft = draft
        auto = (data.auto ?? []).map { var item = $0; item.secondsGuessed = true; return item }
        composePlaylist()
    }

    private func refreshStock() async {
        guard let (data, response) = try? await session.data(from: PlayerClient.stockIndex), (response as? HTTPURLResponse)?.statusCode == 200 else { return }
        let pieces = stockPieces(from: data)
        let next = taggedForScreen(pieces, screen: effectiveScreen)
        NSLog("[AdmiraWatch] Stock: %d piezas, %d dirigidas a %@", pieces.count, next.count, effectiveScreen)
        if next.map(\.identity) != tagged.map(\.identity) { tagged = next; composePlaylist() }
    }

    private func composePlaylist() {
        guard let draft else { return }
        var seen = Set(draft.items.map(\.identity))
        var extra: [PlaylistItem] = []
        for item in auto + tagged where !item.identity.isEmpty && !seen.contains(item.identity) { seen.insert(item.identity); extra.append(item) }
        let nextRev = String(Int64(draft.rev ?? 0)) + (extra.isEmpty ? "" : "+" + extra.map(\.identity).joined(separator: ","))
        guard nextRev != rev else { return }
        let mirroring = wallMode == "sync"
        let before = onAir.source == "playlist" && pausedAt == nil && !mirroring ? slotAt(slots, nowMs: serverNowMs + jumpMs) : nil
        let lead: String = {
            if let rect = Wall.groups[wallGroup]?.devices[Wall.groups[wallGroup]?.screen ?? ""] { return rect.w >= rect.h ? "landscape" : "portrait" }
            return "portrait"
        }()
        let next = mirroring ? composeMirrorSlots(draft.items + extra, leadOrientation: lead) : pairPlaylist(draft.items + extra)
        let keep = before != nil && onAir.track != nil ? next.firstIndex { $0.face?.id == onAir.track?.id } : nil
        slots = next; rev = nextRev; playlistName = draft.name ?? ""
        jumpMs = mirroring ? 0 : (keep.map { rebaseMs(next, index: $0, offsetMs: before!.offsetMs, nowMs: serverNowMs) } ?? 0)
        jumpRev = rev
        program()
        persist()
        // Pseudostreaming: toda la playlist al disco, empezando por lo que está en antena.
        // En una pared se bajan las dos rendiciones (vertical para la esfera, horizontal para la pared extendida).
        let faces = Wall.isMember(PlayerClient.screen) ? next.flatMap { [$0.face, $0.wide].compactMap { $0 } } : next.compactMap(\.face)
        let first = onAir.track.map { [$0] } ?? []
        cache.want(first + faces)
    }

    /// Qué va en la esfera ahora: playout si manda, si no la playlist propia por reloj de servidor (más el salto).
    private func program() {
        guard let plan, pausedAt == nil else { return }
        if plan.power == "off" { onAir = OnAir(source: "off"); return }
        if plan.variants != nil || plan.item != nil {
            let track = trackOf(plan.variants?.portrait ?? plan.variants?.landscape ?? plan.item)
            let elapsed: Ms = plan.updatedAt.map { serverNowMs - Ms($0) } ?? 0
            onAir = OnAir(source: "playout", track: track, index: 0, total: 1, positionMs: max(0, elapsed))
            return
        }
        if jumpRev != rev { jumpMs = 0; jumpRev = rev }
        guard let at = slotAt(slots, nowMs: serverNowMs + jumpMs) else { onAir = OnAir(source: "playlist"); return }
        onAir = OnAir(source: "playlist", track: wallMode == "extended" ? at.slot.wide : at.slot.face, index: at.index, total: at.total, positionMs: at.offsetMs)
    }

    /// El vídeo ha contado su duración real: el turno dirigido por etiqueta la aprende (learnDuration).
    func learnDuration(seconds: Double, for track: Track) {
        guard onAir.source == "playlist", onAir.index >= 0, onAir.index < slots.count, slots[onAir.index].guessed, slots[onAir.index].face?.id == track.id, seconds > 0 else { return }
        slots[onAir.index].seconds = max(2, seconds.rounded(.up))
        slots[onAir.index].guessed = false
        jumpMs = rebaseMs(slots, index: onAir.index, offsetMs: onAir.positionMs, nowMs: serverNowMs); jumpRev = rev
    }

    // ── Transporte: corona y toque en el reloj, órdenes del gemelo ──
    @discardableResult
    func jump(to index: Int) -> Bool {
        guard onAir.source == "playlist", index >= 0, index < slots.count else { return false }
        if pausedAt != nil { resume() }
        jumpMs = jumpOffsetMs(slots, index: index, nowMs: serverNowMs); jumpRev = rev
        program()
        return true
    }
    func pause() { guard pausedAt == nil else { return }; pausedAt = serverNowMs; paused = true }
    func resume() {
        guard let at = pausedAt else { return }
        jumpMs -= serverNowMs - at; pausedAt = nil; paused = false
        program()
    }
    @discardableResult
    func transport(_ action: String, fromTwin: Bool = false) -> Bool {
        var done = false
        switch action {
        case "toggle": if pausedAt == nil { pause() } else { resume() }; done = true
        case "next", "prev":
            guard onAir.source == "playlist", !slots.isEmpty else { break }
            let total = slots.count
            done = jump(to: (((onAir.index + (action == "next" ? 1 : -1)) % total) + total) % total)
        default: break
        }
        if done {
            Device.haptic(fromTwin: fromTwin)
            flash = fromTwin ? String(localized: "Desde el gemelo") : ""
            Task { await beat() } // el gemelo sigue al reloj por la telemetría: que la vea cuanto antes
        }
        return done
    }

    private func receiveCommand() async {
        guard !demo, let reply = await get(PlayerClient.stateURL, StateReply.self),
              let command = reply.command, command.nonce != lastAck, command.expires > Date().timeIntervalSince1970 * 1000 else { return }
        lastAck = command.nonce
        transport(command.action, fromTwin: true)
    }

    /// Cada aparato (reloj, iPhone) tiene su pantalla en /api/device-state: telemetría para su gemelo y órdenes de éste.
    static var stateURL: URL { base.appendingPathComponent("api/device-state").appending(queryItems: [.init(name: "screen", value: PlayerClient.screen)]) }

    /// Latido: /api/device-state lo reenvía a /signage/now (la flota) y guarda la telemetría para el gemelo.
    private func beat() async {
        guard !demo else { return }
        let battery = Device.battery
        var item: [String: Any]? = nil
        if let track = onAir.track {
            item = ["id": track.id, "title": track.title, "type": track.type,
                    "playback": ["paused": pausedAt != nil, "at": Ms(Date().timeIntervalSince1970 * 1000), "seconds": Double(onAir.positionMs) / 1000],
                    "playlist": ["name": playlistName, "index": onAir.index + 1, "total": onAir.total, "source": onAir.source, "paired": false]]
        }
        let body: [String: Any] = [
            "screen": PlayerClient.screen, "producer": Device.producer, "role": Device.role, "version": PlayerClient.version,
            // Opcionales a NSNull: JSONSerialization no admite Optional y el latido saldría vacío (22-nov-2026).
            "item": item ?? NSNull(), "standby": onAir.track == nil, "ack": lastAck ?? NSNull(),
            "device": ["display": ["width": Device.display.width, "height": Device.display.height, "cssWidth": Device.display.width, "cssHeight": Device.display.height, "devicePixelRatio": Device.display.scale, "orientation": "portrait"],
                       "system": ["os": Device.os + " " + Device.systemVersion, "platform": Device.platform, "language": Locale.current.identifier, "timezone": TimeZone.current.identifier],
                       "hardware": ["dedicated": true, "model": Device.model, "name": Device.name],
                       "software": ["player": "Admira TV · " + Device.model, "playerVersion": PlayerClient.version, "engine": "SwiftUI"],
                       "battery": ["level": battery.level, "state": battery.state],
                       "audio": ["muted": true, "volume": 0, "playing": false]],
            "health": ["source": "live", "ready": onAir.track != nil, "output": Device.output, "paused": pausedAt != nil, "jump": jumpMs != 0,
                       "cache": ["local": cache.summary.local, "pending": cache.summary.pending, "playingLocal": cache.isLocal(onAir.track)]],
            "loc": PlayerClient.screen, "locName": Device.model, "machine": Device.machine,
        ]
        var request = URLRequest(url: PlayerClient.stateURL)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        guard request.httpBody != nil else { NSLog("[AdmiraWatch] latido sin cuerpo: JSON no serializable"); return }
        let result: (Data, URLResponse)
        do { result = try await session.data(for: request) } catch { NSLog("[AdmiraWatch] latido sin red: %@", String(describing: error)); return }
        let code = (result.1 as? HTTPURLResponse)?.statusCode ?? 0
        if code != 200 { NSLog("[AdmiraWatch] latido rechazado %d: %@", code, String(data: result.0.prefix(200), encoding: .utf8) ?? ""); return }
        NSLog("[AdmiraWatch] latido aceptado · pieza %@", onAir.track?.id ?? "-")
        guard let reply = try? JSONDecoder().decode(StateReply.self, from: result.0) else { return }
        if let command = reply.command, command.nonce != lastAck { lastAck = command.nonce; transport(command.action, fromTwin: true) }
    }
}
