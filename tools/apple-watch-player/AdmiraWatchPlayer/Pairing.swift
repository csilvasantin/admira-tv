import Foundation

/// Qué pantalla de la flota es este aparato (App Store, 28-nov-2026). El reloj sigue fijo en `apple-watch-ultra`; el
/// iPhone ya no: una app de tienda no puede presentarse como el iPhone de Carlos. Sin vincular, va en **modo demo**:
/// lee la playlist pública `admira-tv-demo` y no late en la flota ni obedece al gemelo (guidelines 2.1 y 5.1.1).
/// Vincular = escribir el código de pantalla que da el operador (el mismo `screen` de admira.tv/mando).
enum Pairing {
    static let demoScreen = "admira-tv-demo"
    static let privacyURL = URL(string: "https://admira.tv/tv/privacidad/")!
    private static let key = "admira.screen"
    private static let chosenKey = "admira.chosen"

    #if os(watchOS)
    static var screen: String { Device.screen }
    static var isDemo: Bool { false }
    static var chosen: Bool { true }
    #else
    /// Pantalla vinculada, o la de demo. También se fija al lanzar: `-admira.screen iphone-pro-max` (argumentos de
    /// UserDefaults), que es como Xcode y devicectl instalan el iPhone de Carlos sin pasar por la bienvenida.
    static var screen: String { linked ?? demoScreen }
    static var isDemo: Bool { linked == nil }
    static var linked: String? { clean(UserDefaults.standard.string(forKey: key) ?? "") }
    /// Ya se eligió demo o vínculo una vez: la bienvenida no vuelve a salir.
    static var chosen: Bool { UserDefaults.standard.bool(forKey: chosenKey) || linked != nil }

    static func link(_ code: String) -> Bool {
        guard let screen = clean(code), screen != demoScreen else { return false }
        UserDefaults.standard.set(screen, forKey: key)
        UserDefaults.standard.set(true, forKey: chosenKey)
        return true
    }
    static func useDemo() {
        UserDefaults.standard.removeObject(forKey: key)
        UserDefaults.standard.set(true, forKey: chosenKey)
    }
    #endif

    /// Misma regla de `screen` que el servidor (functions/api/playlist.js: cleanScreen).
    static func clean(_ value: String) -> String? {
        let screen = value.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return screen.range(of: "^[a-z0-9][a-z0-9-]{1,79}$", options: .regularExpression) != nil ? screen : nil
    }
}

/// Lo que enseña la demo cuando la playlist `admira-tv-demo` está vacía o no hay red: tarjetas propias, sin medios de
/// terceros, para que el revisor (y cualquiera) vea qué hace el player sin cuenta.
struct DemoCard: Identifiable {
    let id: Int
    let symbol: String
    let title: String
    let body: String

    static let all: [DemoCard] = [
        DemoCard(id: 0, symbol: "play.rectangle.on.rectangle", title: String(localized: "Admira TV"),
                 body: String(localized: "Convierte este iPhone en una pantalla de cartelería digital de la red Admira.")),
        DemoCard(id: 1, symbol: "clock.arrow.2.circlepath", title: String(localized: "Siempre a la par"),
                 body: String(localized: "Cada pantalla emite su playlist anclada al reloj del servidor: todas van sincronizadas.")),
        DemoCard(id: 2, symbol: "arrow.down.circle", title: String(localized: "Sin internet, también"),
                 body: String(localized: "Los contenidos se descargan al aparato y siguen emitiéndose aunque se caiga la red.")),
        DemoCard(id: 3, symbol: "hand.draw", title: String(localized: "Toca para pausar"),
                 body: String(localized: "Desliza para cambiar de pieza. Mantén pulsado para vincular una pantalla o volver a la demo.")),
    ]
    static let seconds = 6.0
    static func at(_ date: Date) -> DemoCard {
        // Capturas de la ficha (appstore/capturas.sh): `-AdmiraDemoCard N` fija la tarjeta.
        if let fixed = UserDefaults.standard.string(forKey: "AdmiraDemoCard").flatMap(Int.init), all.indices.contains(fixed) { return all[fixed] }
        return all[Int(date.timeIntervalSince1970 / seconds) % all.count]
    }
}
