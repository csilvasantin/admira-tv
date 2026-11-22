import SwiftUI
import AVFoundation
import WatchKit

/// Esfera: la pieza en antena a pantalla completa (imagen con AsyncImage; vídeo con el reproductor del sistema),
/// contador discreto (la hora la pone watchOS arriba a la derecha). Toque: pausa/reanuda. Digital Crown: pieza anterior/siguiente. Las mismas tres órdenes
/// que manda el gemelo 3D; cada una late al instante para que el virtual la siga.
struct ContentView: View {
    @EnvironmentObject var player: PlayerClient
    @State private var crown = 0.0
    @State private var lastCrownStep = 0
    @State private var presentedTrack: Track? = nil

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { ctx in
            ZStack {
                Color.black.ignoresSafeArea()
                face
                overlay(now: ctx.date)
            }
        }
        .ignoresSafeArea()
        .contentShape(Rectangle())
        .onTapGesture { player.transport("toggle") }
        .focusable(true)
        .digitalCrownRotation($crown, from: -1000, through: 1000, by: 1, sensitivity: .low, isContinuous: true, isHapticFeedbackEnabled: true)
        .onChange(of: crown) { value in
            let step = Int(value.rounded())
            let delta = step - lastCrownStep
            lastCrownStep = step
            if delta > 0 { player.transport("next") } else if delta < 0 { player.transport("prev") }
        }
        .onChange(of: player.onAir) { air in presentVideoIfNeeded(air) }
        .onChange(of: player.paused) { _ in presentVideoIfNeeded(player.onAir) }
        .onAppear { player.start(); presentVideoIfNeeded(player.onAir) }
    }

    @ViewBuilder private var face: some View {
        if let track = player.onAir.track {
            if track.isVideo {
                // Mientras el reproductor del sistema no está delante (pausa), el póster del Stock sostiene la esfera.
                poster(for: track)
            } else {
                AsyncImage(url: track.url) { image in image.resizable().scaledToFit() } placeholder: { poster(for: track) }
            }
        } else {
            VStack(spacing: 6) {
                Text("ADMIRA TV").font(.system(size: 13, weight: .heavy, design: .monospaced)).foregroundStyle(.secondary)
                Text(player.onAir.source == "off" ? String(localized: "Pantalla apagada") : player.onAir.source == "playlist" ? String(localized: "Playlist vacía") : String(localized: "Esperando señal…"))
                    .font(.system(size: 15, weight: .semibold)).multilineTextAlignment(.center)
            }
        }
    }

    private func poster(for track: Track) -> some View {
        AsyncImage(url: URL(string: "https://stock.admira.store/stock/\(track.id)/poster.jpg")) { image in image.resizable().scaledToFit() } placeholder: { Color.black }
    }

    @ViewBuilder private func overlay(now: Date) -> some View {
        VStack {
            HStack {
                Circle().fill(player.conn == .ok ? .green : player.conn == .loading ? .orange : .red).frame(width: 7, height: 7)
                if !player.flash.isEmpty { Text(player.flash).font(.system(size: 10, weight: .bold, design: .monospaced)).foregroundStyle(.orange) }
                Spacer()
            }
            Spacer()
            HStack {
                if player.onAir.source == "playlist", player.onAir.total > 1 {
                    Text("\(player.onAir.index + 1)/\(player.onAir.total)").font(.system(size: 12, weight: .bold, design: .monospaced))
                        .padding(.horizontal, 6).padding(.vertical, 2).background(.black.opacity(0.45), in: RoundedRectangle(cornerRadius: 5))
                }
                Spacer()
                if player.paused { Image(systemName: "pause.fill").font(.system(size: 14, weight: .heavy)) }
            }
        }
        .padding(8)
        .shadow(radius: 2)
    }

    /// Un vídeo se entrega al reproductor del sistema (único vídeo posible en una app SwiftUI de watchOS): empieza por la
    /// posición del turno y, al acabar, el programa ya habrá pasado al siguiente. En pausa se retira y queda el póster.
    private func presentVideoIfNeeded(_ air: OnAir) {
        guard let controller = WKExtension.shared().visibleInterfaceController else { return }
        let wanted = air.track?.isVideo == true && !player.paused ? air.track : nil
        if wanted == presentedTrack { return }
        if presentedTrack != nil { controller.dismissMediaPlayerController(); presentedTrack = nil }
        guard let track = wanted else { return }
        presentedTrack = track
        let start = max(0, Double(air.positionMs) / 1000)
        let options: [String: Any] = [WKMediaPlayerControllerOptionsAutoplayKey: true, WKMediaPlayerControllerOptionsStartTimeKey: start,
                                      WKMediaPlayerControllerOptionsVideoGravityKey: WKVideoGravity.resizeAspect.rawValue, WKMediaPlayerControllerOptionsLoopsKey: false]
        controller.presentMediaPlayerController(with: track.url, options: options) { [weak player] _, endTime, _ in
            if endTime > 0, let player { Task { @MainActor in player.learnDuration(seconds: endTime, for: track) } }
            Task { @MainActor in if self.presentedTrack == track { self.presentedTrack = nil } }
        }
    }
}
