import Foundation

/// Port de assets/galleon-schedule.mjs: la misma playlist, el mismo emparejado H·V y el mismo reloj de servidor que el
/// player web, para que el reloj físico y el gemelo pinten lo mismo sin hablarse. Si cambias uno, cambia el otro.
struct PlaylistItem: Codable {
    let id: String?
    let stockId: String?
    let title: String?
    let seconds: Double?
    let asset: String?
    let url: String?
    let assetType: String?
    let type: String?
    let tags: [String]?
    let width: Double?
    let height: Double?
    let orientation: String?
    let orientacion: String?
    let externalRef: String?
    var secondsGuessed = false

    private enum CodingKeys: String, CodingKey { case id, stockId, title, seconds, asset, url, assetType, type, tags, width, height, orientation, orientacion, externalRef }

    var identity: String { stockId ?? id ?? "" }
    var ids: Set<String> { Set([id, stockId].compactMap { $0 }.filter { !$0.isEmpty }) }
    var links: Set<String> {
        var out = Set<String>()
        if let ref = externalRef, !ref.isEmpty { out.insert(ref) }
        for tag in tags ?? [] where tag.lowercased().hasPrefix("par-") { out.insert(String(tag.dropFirst(4))) }
        return out
    }
}

struct Track: Equatable {
    let id: String
    let type: String
    let url: URL
    let title: String
    var isVideo: Bool { type == "video" || type == "animation" }
}

/// Pista reproducible a partir de una pieza de playlist, del Stock o del playout (trackOf).
func trackOf(_ item: PlaylistItem?) -> Track? {
    guard let item else { return nil }
    let raw = item.asset ?? item.url ?? ""
    let type = (item.assetType ?? item.type ?? "").lowercased()
    guard raw.hasPrefix("https://"), ["video", "image", "animation"].contains(type), let url = URL(string: raw) else { return nil }
    return Track(id: item.identity, type: type, url: url, title: item.title ?? "")
}

private let formatSuffix = try! NSRegularExpression(pattern: "\\s*(?:·|-|–|—|\\|)\\s*(?:admira|adaptaci[oó]n|subt[ií]tulos(?: [a-z]{2})?|16:9|9:16|4:3|3:4|horizontal|vertical|landscape|portrait|apaisad[oa]|formato[- ]altern[oa])\\s*$", options: [.caseInsensitive])

func orientationOf(_ item: PlaylistItem) -> String {
    let tags = (item.tags ?? []).map { $0.lowercased() }
    if tags.contains("vertical") || tags.contains("portrait") { return "portrait" }
    if tags.contains("horizontal") || tags.contains("landscape") { return "landscape" }
    let declared = (item.orientacion ?? item.orientation ?? "").lowercased()
    if declared == "vertical" || declared == "portrait" { return "portrait" }
    if declared == "horizontal" || declared == "landscape" { return "landscape" }
    if let w = item.width, let h = item.height, w > 0, h > 0, w != h { return w > h ? "landscape" : "portrait" }
    return ""
}

func familyKey(_ item: PlaylistItem) -> String {
    var key = (item.title ?? "").lowercased().precomposedStringWithCanonicalMapping
    var previous: String
    repeat {
        previous = key
        key = formatSuffix.stringByReplacingMatches(in: key, range: NSRange(key.startIndex..., in: key), withTemplate: "")
    } while key != previous
    return key.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
}

func linked(_ a: PlaylistItem, _ b: PlaylistItem) -> Bool {
    !a.links.isDisjoint(with: b.ids) || !b.links.isDisjoint(with: a.ids)
}

struct Slot {
    let title: String
    let landscape: PlaylistItem?
    let portrait: PlaylistItem?
    let paired: Bool
    var seconds: Double
    var guessed: Bool
    /// En la esfera va la vertical si la hay (pickTrack).
    var face: Track? { trackOf(portrait ?? landscape) }
    /// En la pared extendida va la horizontal, que es la que cubre la pared (288 × 152 mm).
    var wide: Track? { trackOf(landscape ?? portrait) }
}

private func secondsOf(_ item: PlaylistItem?) -> Double { max(0, item?.seconds ?? 0) }

/// Turnos H·V: cada pieza busca su pareja de la otra orientación (enlazada o misma familia). Igual que pairPlaylist.
/// La vecina inmediata (sin enlace ni familia) no se usa por defecto: unía el 1985 vertical con ROCKY (t1380u).
func pairPlaylist(_ items: [PlaylistItem], allowNeighbor: Bool = false) -> [Slot] {
    var used = [Bool](repeating: false, count: items.count)
    let orientations = items.map(orientationOf)
    var slots: [Slot] = []
    for (index, item) in items.enumerated() where !used[index] {
        used[index] = true
        var mate: Int? = nil
        if !orientations[index].isEmpty {
            let opposite = orientations[index] == "landscape" ? "portrait" : "landscape"
            let candidates = items.indices.filter { !used[$0] && orientations[$0] == opposite }
            mate = candidates.first { linked(item, items[$0]) }
                ?? candidates.first { !familyKey(items[$0]).isEmpty && familyKey(items[$0]) == familyKey(item) }
                ?? (allowNeighbor ? candidates.first { $0 == index + 1 } : nil)
        }
        if let mate { used[mate] = true }
        let mateItem = mate.map { items[$0] }
        let (landscape, portrait) = orientations[index] == "portrait" ? (mateItem, item) : (item, mateItem)
        slots.append(Slot(title: item.title ?? mateItem?.title ?? "", landscape: landscape ?? portrait, portrait: portrait ?? landscape,
                          paired: mate != nil, seconds: max(secondsOf(item), secondsOf(mateItem), 2),
                          guessed: item.secondsGuessed || (mateItem?.secondsGuessed ?? false)))
    }
    return slots
}

/// Turnos de un espejo (modo sync): misma lista y duraciones que la pantalla líder. Descarta las piezas sueltas
/// de la orientación contraria (ROCKY horizontal etiquetado #iphone no secuestra el turno de 1985).
func composeMirrorSlots(_ items: [PlaylistItem], leadOrientation: String = "portrait") -> [Slot] {
    let lead = leadOrientation == "landscape" ? "landscape" : "portrait"
    return pairPlaylist(items, allowNeighbor: false).compactMap { slot in
        if !slot.paired {
            let piece = (lead == "portrait" ? slot.portrait : slot.landscape) ?? slot.landscape ?? slot.portrait
            let orientation = piece.map(orientationOf) ?? ""
            if !orientation.isEmpty && orientation != lead { return nil }
        }
        let leadItem: PlaylistItem? = {
            if let item = (lead == "portrait" ? slot.portrait : slot.landscape), orientationOf(item) == lead { return item }
            if let item = slot.portrait, orientationOf(item) == lead { return item }
            if let item = slot.landscape, orientationOf(item) == lead { return item }
            return (lead == "portrait" ? slot.portrait : slot.landscape) ?? slot.landscape ?? slot.portrait
        }()
        var next = slot
        next.seconds = max(secondsOf(leadItem), 2)
        next.guessed = leadItem?.secondsGuessed ?? false
        return next
    }
}

// Milisegundos en Int64: en watchOS (arm64_32) Int es de 32 bits y los ms de época lo desbordan (fallo fatal, 22-nov-2026).
typealias Ms = Int64
func cycleMs(_ slots: [Slot]) -> Ms { slots.reduce(0) { $0 + Ms((($1.seconds * 1000).rounded())) } }

struct SlotAt { let index: Int; let slot: Slot; let offsetMs: Ms; let total: Int }

/// Turno en antena en nowMs (reloj del servidor): el ciclo se ancla a la época, no a quien arranca.
func slotAt(_ slots: [Slot], nowMs: Ms) -> SlotAt? {
    let total = cycleMs(slots)
    guard total > 0 else { return nil }
    var t = ((nowMs % total) + total) % total
    for (index, slot) in slots.enumerated() {
        let duration = Ms((slot.seconds * 1000).rounded())
        if t < duration { return SlotAt(index: index, slot: slot, offsetMs: t, total: slots.count) }
        t -= duration
    }
    return nil
}

/// Milisegundos que hay que sumar al reloj para que el turno `index` empiece justo ahora (salto).
func jumpOffsetMs(_ slots: [Slot], index: Int, nowMs: Ms) -> Ms {
    let total = cycleMs(slots)
    guard total > 0, index >= 0, index < slots.count else { return 0 }
    let start = slots[..<index].reduce(Ms(0)) { $0 + Ms(($1.seconds * 1000).rounded()) }
    let t = ((nowMs % total) + total) % total
    return start - t
}

func rebaseMs(_ slots: [Slot], index: Int, offsetMs: Ms, nowMs: Ms) -> Ms {
    let base = jumpOffsetMs(slots, index: index, nowMs: nowMs)
    let duration: Ms = index >= 0 && index < slots.count ? Ms((slots[index].seconds * 1000).rounded()) : 0
    return base + max(0, min(offsetMs, max(0, duration - 1)))
}

/// Piezas del índice público del Stock etiquetadas con el nombre de la pantalla (taggedForScreen).
struct StockPiece: Decodable {
    let id: String?
    let title: String?
    let type: String?
    let url: String?
    let seconds: Double?
    let tags: [String]?
    let width: Double?
    let height: Double?
    let oculto: Bool?
}

/// Un elemento que no decodifica se descarta en vez de tumbar la lista entera (una pieza rara no deja sin playlist al reloj).
struct Lenient<T: Decodable>: Decodable {
    let value: T?
    init(from decoder: Decoder) { value = try? T(from: decoder) }
}

/// stock.admira.store/stock/index.json: {items, total, builtAt} (también vale una lista a secas o {assets}).
/// 22-nov-2026: se decodificaba como [String: [StockPiece]] y `total`/`builtAt` lo hacían fallar: el reloj nunca veía
/// las piezas etiquetadas (#applewatch).
struct StockIndex: Decodable {
    let items: [Lenient<StockPiece>]?
    let assets: [Lenient<StockPiece>]?
}
func stockPieces(from data: Data) -> [StockPiece] {
    let decoder = JSONDecoder()
    if let list = try? decoder.decode([Lenient<StockPiece>].self, from: data) { return list.compactMap(\.value) }
    if let index = try? decoder.decode(StockIndex.self, from: data) { return (index.items ?? index.assets ?? []).compactMap(\.value) }
    return []
}

private func tagKey(_ value: String) -> String {
    var key = value.folding(options: .diacriticInsensitive, locale: nil).lowercased()
    if key.hasPrefix("#") { key.removeFirst() }
    if key.hasPrefix("pantalla:") { key = String(key.dropFirst(9)) }
    return key.trimmingCharacters(in: .whitespaces)
}

/// Etiquetas de destino de cada aparato (misma tabla que SCREEN_ALIASES en assets/galleon-schedule.mjs): #applewatch
/// va al reloj, #iphone al Pro Max, #corsair al Galleon (Carlos, 22-nov-2026).
let screenAliases: [String: [String]] = [
    "corsair-galleon-100": ["corsair", "galleon"],
    "apple-watch-ultra": ["applewatch", "apple-watch", "watch", "reloj"],
    "iphone-pro-max": ["iphone", "iphonepromax", "iphone-pro-max", "maxpro18", "promax18"],
]
func screenTagKeys(_ screen: String) -> Set<String> {
    let key = tagKey(screen)
    return key.isEmpty ? [] : Set([key] + (screenAliases[key] ?? []))
}

func taggedForScreen(_ stock: [StockPiece], screen: String) -> [PlaylistItem] {
    let accepted = screenTagKeys(screen)
    guard !accepted.isEmpty else { return [] }
    return stock.filter { piece in
        guard piece.oculto != true, let type = piece.type?.lowercased(), ["video", "image", "animation"].contains(type),
              let url = piece.url, url.hasPrefix("https://") else { return false }
        return (piece.tags ?? []).contains { accepted.contains(tagKey($0)) }
    }
    .sorted { ($0.id ?? "") < ($1.id ?? "") }
    .map { piece in
        var item = PlaylistItem(id: piece.id ?? "", stockId: piece.id ?? "", title: piece.title ?? "", seconds: (piece.seconds ?? 0) > 0 ? piece.seconds : 10,
                                asset: piece.url, url: nil, assetType: piece.type?.lowercased(), type: nil, tags: piece.tags, width: piece.width, height: piece.height,
                                orientation: nil, orientacion: nil, externalRef: nil)
        item.secondsGuessed = !((piece.seconds ?? 0) > 0)
        return item
    }
}

extension PlaylistItem {
    init(id: String?, stockId: String?, title: String?, seconds: Double?, asset: String?, url: String?, assetType: String?, type: String?, tags: [String]?,
         width: Double?, height: Double?, orientation: String?, orientacion: String?, externalRef: String?) {
        self.id = id; self.stockId = stockId; self.title = title; self.seconds = seconds; self.asset = asset; self.url = url; self.assetType = assetType
        self.type = type; self.tags = tags; self.width = width; self.height = height; self.orientation = orientation; self.orientacion = orientacion; self.externalRef = externalRef
    }
}
