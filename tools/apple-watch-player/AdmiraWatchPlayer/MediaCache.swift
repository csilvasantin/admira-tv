import Foundation

/// Pseudostreaming (Carlos, 22-nov-2026: «los contenidos se descargan en el dispositivo IoT para reproducirse»): cada pieza
/// de la playlist se baja por adelantado a Caches/admira-media y el player la reproduce desde el fichero local. La primera
/// vez que una pieza aún no está bajada se emite desde la red mientras se descarga; desde la siguiente vuelta va local.
/// Una descarga cada vez (ancho de banda del reloj), y se purga lo que ya no está en la playlist.
@MainActor
final class MediaCache: ObservableObject {
    static let shared = MediaCache()

    @Published private(set) var ready: Set<String> = []      // claves ya en disco
    @Published private(set) var downloading: Set<String> = []
    private var queue: [Track] = []
    private var wanted: Set<String> = []
    private let directory: URL
    private let session: URLSession = {
        let c = URLSessionConfiguration.default
        c.timeoutIntervalForRequest = 60
        c.timeoutIntervalForResource = 1800
        c.waitsForConnectivity = true
        return URLSession(configuration: c)
    }()

    init() {
        let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first ?? FileManager.default.temporaryDirectory
        directory = caches.appendingPathComponent("admira-media", isDirectory: true)
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let files = (try? FileManager.default.contentsOfDirectory(atPath: directory.path)) ?? []
        ready = Set(files.filter { !$0.hasPrefix(".") })
        NSLog("[AdmiraWatch] caché de medios: %d piezas en disco", ready.count)
    }

    /// Clave estable de una pieza: id del Stock + huella de la URL (cambia si cambia la versión ?v=) + extensión.
    static func key(_ track: Track) -> String {
        let id = track.id.replacingOccurrences(of: "[^A-Za-z0-9_-]", with: "_", options: .regularExpression)
        var hash: UInt64 = 5381
        for byte in track.url.absoluteString.utf8 { hash = (hash &* 33) &+ UInt64(byte) }
        let ext = track.url.pathExtension.isEmpty ? (track.isVideo ? "mp4" : "img") : track.url.pathExtension
        return id + "-" + String(hash, radix: 16) + "." + ext
    }

    /// URL local si la pieza ya está bajada; si no, nil (se emite desde la red mientras baja).
    func localURL(_ track: Track) -> URL? {
        let key = Self.key(track)
        return ready.contains(key) ? directory.appendingPathComponent(key) : nil
    }
    func isLocal(_ track: Track?) -> Bool { track.map { localURL($0) != nil } ?? false }

    /// Lo que debe estar en el dispositivo: se encola lo que falta (en este orden) y se purga lo demás.
    func want(_ tracks: [Track]) {
        var seen = Set<String>()
        let unique = tracks.filter { seen.insert(Self.key($0)).inserted }
        wanted = seen
        queue = unique.filter { !ready.contains(Self.key($0)) && !downloading.contains(Self.key($0)) }
        prune()
        Task { await self.next() }
    }

    private func next() async {
        guard downloading.isEmpty, !queue.isEmpty else { return }
        let track = queue.removeFirst()
        let key = Self.key(track)
        downloading.insert(key)
        defer { downloading.remove(key); Task { await self.next() } }
        do {
            let (temporary, response) = try await session.download(from: track.url)
            let code = (response as? HTTPURLResponse)?.statusCode ?? 0
            let size = (try? FileManager.default.attributesOfItem(atPath: temporary.path)[.size] as? Int) ?? 0
            guard code == 200, size > 0 else { NSLog("[AdmiraWatch] descarga rechazada %@ (%d, %d bytes)", track.id, code, size); return }
            let target = directory.appendingPathComponent(key)
            try? FileManager.default.removeItem(at: target)
            try FileManager.default.moveItem(at: temporary, to: target)
            ready.insert(key)
            NSLog("[AdmiraWatch] descargada %@ · %.1f MB · local", track.id, Double(size) / 1_048_576)
        } catch {
            NSLog("[AdmiraWatch] descarga fallida %@: %@", track.id, String(describing: error))
        }
    }

    /// Borra del disco lo que ya no está en la playlist (y no se está bajando).
    private func prune() {
        for key in ready where !wanted.contains(key) && !downloading.contains(key) {
            try? FileManager.default.removeItem(at: directory.appendingPathComponent(key))
            ready.remove(key)
            NSLog("[AdmiraWatch] purgada %@", key)
        }
    }

    /// Resumen para el latido y la pantalla.
    var summary: (local: Int, pending: Int) { (ready.filter { wanted.contains($0) }.count, queue.count + downloading.count) }
}
