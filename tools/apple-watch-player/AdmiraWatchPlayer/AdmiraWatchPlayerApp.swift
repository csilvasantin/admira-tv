import SwiftUI

/// Player de Admira TV para el Apple Watch Ultra (misión «Apple Watch Ultra Digital Twin», DeepAgent Neo, 22-nov-2026).
/// El reloj es la pantalla `apple-watch-ultra` de la flota: emite su playlist anclada al reloj del servidor (la misma
/// que el gemelo 3D de ainimation.studio), late en /api/apple-watch-state → /signage/now y obedece las órdenes del gemelo.
@main
struct AdmiraWatchPlayerApp: App {
    @StateObject private var player = PlayerClient()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(player)
                .onAppear { player.start() }
                .onChange(of: phase) { p in if p == .active { player.start() } else if p == .background { player.stop() } }
        }
    }
}
