import SwiftUI
import AVFoundation
import AVKit
#if !os(watchOS)
import UIKit
#endif

/// Esfera: la pieza en antena a pantalla completa (imagen con AsyncImage; vídeo con el VideoPlayer de AVKit, inline, sin
/// controles del sistema), contador discreto (la hora la pone watchOS arriba a la derecha). Toque: pausa/reanuda.
/// Digital Crown: pieza anterior/siguiente. Las mismas tres órdenes que manda el gemelo 3D; cada una late al instante.
struct ContentView: View {
    @EnvironmentObject var player: PlayerClient
    @StateObject private var video = VideoEngine()
    @ObservedObject private var cache = MediaCache.shared
    @State private var crown = 0.0
    @State private var lastCrownStep = 0
    #if !os(watchOS)
    @State private var linking = UserDefaults.standard.bool(forKey: "AdmiraOpenLink") // hoja de vínculo (mantener pulsado; capturas: -AdmiraOpenLink YES)
    @State private var welcome = !Pairing.chosen   // primera vez: demo o vincular
    #endif

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { ctx in
            ZStack {
                Color.black.ignoresSafeArea()
                face(now: ctx.date)
                overlay(now: ctx.date)
            }
        }
        .ignoresSafeArea()
        .contentShape(Rectangle())
        .onTapGesture { player.transport("toggle") }
        .modifier(Navigation(player: player, crown: $crown, lastCrownStep: $lastCrownStep))
        .onChange(of: player.onAir) { air in video.sync(air, paused: player.paused, learn: player.learnDuration) }
        .onChange(of: player.paused) { paused in video.sync(player.onAir, paused: paused, learn: player.learnDuration) }
        .onAppear { player.start(); video.sync(player.onAir, paused: player.paused, learn: player.learnDuration) }
        #if !os(watchOS)
        .simultaneousGesture(LongPressGesture(minimumDuration: 1).onEnded { _ in linking = true })
        .sheet(isPresented: $linking) { LinkView { linking = false; player.relink() } }
        .fullScreenCover(isPresented: $welcome) { LinkView(welcome: true) { welcome = false; player.relink() } }
        #endif
    }

    @ViewBuilder private func face(now: Date) -> some View {
        if let track = player.onAir.track {
            if track.isVideo {
                GeometryReader { geo in
                    // Pared extendida: la composición entera se pinta en un marco mayor que la vista, desplazado para que
                    // esta pantalla enseñe su trozo (Wall.layerFrame); recortado a la vista. Sin pared, contain normal.
                    let size = video.naturalSize
                    let slice = size.width > 0 ? player.wallSlice(sourceW: size.width, sourceH: size.height) : nil
                    let frame = Wall.layerFrame(slice, viewW: geo.size.width, viewH: geo.size.height)
                    ZStack(alignment: .topLeading) {
                        // El póster del Stock sostiene la esfera mientras el vídeo carga o si el aparato no lo decodifica.
                        poster(for: track).frame(width: geo.size.width, height: geo.size.height)
                        if video.error.isEmpty {
                            #if os(watchOS)
                            // En pausa el VideoPlayer de watchOS saca sus controles (OK, barra, tiempo): se retira y queda el póster
                            // del Stock con el símbolo de pausa del player (watchOS no deja copiar el fotograma).
                            // watchOS no pinta un VideoPlayer de miles de puntos: se deja del tamaño de la vista (el vídeo
                            // cabe entero, contain) y se escala/desplaza la vista para que asome sólo el trozo de la pared.
                            if !player.paused {
                                let fit = size.width > 0 ? min(geo.size.width / size.width, geo.size.height / size.height) : 1
                                let drawnW = size.width * fit, drawnH = size.height * fit // tamaño del vídeo dentro de la vista (contain)
                                let sx = slice == nil ? 1 : frame.width / drawnW, sy = slice == nil ? 1 : frame.height / drawnH
                                let originX = (geo.size.width - drawnW) / 2, originY = (geo.size.height - drawnH) / 2
                                VideoPlayer(player: video.player).allowsHitTesting(false)
                                    .frame(width: geo.size.width, height: geo.size.height)
                                    .scaleEffect(x: sx, y: sy, anchor: .topLeading)
                                    .offset(x: slice == nil ? 0 : frame.minX - originX * sx, y: slice == nil ? 0 : frame.minY - originY * sy)
                            }
                            #else
                            PlayerLayerView(player: video.player, fill: slice != nil).allowsHitTesting(false)
                                .frame(width: frame.width, height: frame.height).offset(x: frame.minX, y: frame.minY)
                            #endif
                        }
                    }
                    .frame(width: geo.size.width, height: geo.size.height).clipped()
                }
            } else {
                AsyncImage(url: MediaCache.shared.localURL(track) ?? track.url) { image in image.resizable().scaledToFit() } placeholder: { poster(for: track) }
            }
        } else if player.demo {
            DemoCardView(card: DemoCard.at(now))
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
                // Pseudostreaming: ⇣ mientras baja la pieza en antena (se emite desde la red); nada cuando ya va desde el disco.
                if let track = player.onAir.track, !cache.isLocal(track) { Image(systemName: "arrow.down.circle").font(.system(size: 10, weight: .bold)).foregroundStyle(.orange) }
                if !player.flash.isEmpty { Text(player.flash).font(.system(size: 10, weight: .bold, design: .monospaced)).foregroundStyle(.orange) }
                Spacer()
                if player.demo {
                    Text("DEMO").font(.system(size: 10, weight: .heavy, design: .monospaced))
                        .padding(.horizontal, 5).padding(.vertical, 1).background(.orange.opacity(0.85), in: RoundedRectangle(cornerRadius: 4))
                }
            }
            Spacer()
            if !video.error.isEmpty {
                Text(video.error).font(.system(size: 10, weight: .semibold)).foregroundStyle(.orange).multilineTextAlignment(.center).lineLimit(3)
            }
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
}

/// Tarjeta de la demo integrada (playlist de demo vacía o sin red).
private struct DemoCardView: View {
    let card: DemoCard
    var body: some View {
        VStack(spacing: 14) {
            Image(systemName: card.symbol).font(.system(size: 54, weight: .semibold)).foregroundStyle(.orange)
            Text(card.title).font(.system(.title, design: .rounded, weight: .heavy)).foregroundStyle(.white).multilineTextAlignment(.center)
            Text(card.body).font(.system(.body, design: .rounded)).foregroundStyle(.white.opacity(0.7)).multilineTextAlignment(.center)
        }
        .padding(28)
        .id(card.id)
        .transition(.opacity)
        .animation(.easeInOut(duration: 0.6), value: card.id)
    }
}

#if !os(watchOS)
/// Vincular este iPhone a una pantalla de la flota, o quedarse en demo. Sale la primera vez y al mantener pulsado.
private struct LinkView: View {
    var welcome = false
    let done: () -> Void
    @State private var code = Pairing.linked ?? ""
    @State private var invalid = false
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text(welcome ? String(localized: "Admira TV convierte este iPhone en una pantalla de cartelería digital. Puedes ver la demo sin cuenta o vincularlo a una pantalla de tu red Admira.")
                                 : Pairing.isDemo ? String(localized: "Ahora: modo demo.") : String(localized: "Ahora: pantalla \(Pairing.screen)."))
                }
                Section {
                    TextField(String(localized: "Código de pantalla"), text: $code)
                        .textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.done)
                        .onSubmit(link)
                    Button(String(localized: "Vincular"), action: link).disabled(code.isEmpty)
                } header: { Text("Vincular pantalla") } footer: {
                    Text(invalid ? String(localized: "Código no válido: minúsculas, números y guiones.")
                                 : String(localized: "El operador de la red te da el código. Al vincular, el player envía a Admira su estado técnico (pieza en emisión, batería, versión) para que la flota lo vea."))
                }
                Section {
                    Button(String(localized: "Ver la demo")) { Pairing.useDemo(); done() }
                } footer: { Text("En modo demo no se envía nada desde el aparato.") }
                Section {
                    Link(String(localized: "Política de privacidad"), destination: Pairing.privacyURL)
                    LabeledContent(String(localized: "Versión"), value: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")
                }
            }
            .navigationTitle("Admira TV")
            .toolbar { if !welcome { ToolbarItem(placement: .cancellationAction) { Button(String(localized: "Cerrar")) { dismiss() } } } }
        }
        .interactiveDismissDisabled(welcome)
    }

    private func link() {
        invalid = !Pairing.link(code)
        if !invalid { done() }
    }
}
#endif

/// Cómo se navega la playlist: deslizar a la derecha = siguiente, a la izquierda = anterior (Carlos, 22-nov-2026), en el
/// reloj y en el iPhone; en el reloj también con la Digital Crown. El toque (pausa/reanuda) es común.
private struct Navigation: ViewModifier {
    let player: PlayerClient
    @Binding var crown: Double
    @Binding var lastCrownStep: Int

    func body(content: Content) -> some View {
        #if os(watchOS)
        content
            .gesture(swipe)
            .focusable(true)
            .digitalCrownRotation($crown, from: -1000, through: 1000, by: 1, sensitivity: .low, isContinuous: true, isHapticFeedbackEnabled: true)
            .onChange(of: crown) { value in
                let step = Int(value.rounded())
                let delta = step - lastCrownStep
                lastCrownStep = step
                if delta > 0 { player.transport("next") } else if delta < 0 { player.transport("prev") }
            }
        #else
        content
            .statusBarHidden(true)
            .persistentSystemOverlays(.hidden)
            .gesture(swipe)
        #endif
    }

    /// Derecha = siguiente, izquierda = anterior; en vertical, arriba = siguiente, abajo = anterior.
    private var swipe: some Gesture {
        DragGesture(minimumDistance: 30).onEnded { drag in
            let horizontal = abs(drag.translation.width) > abs(drag.translation.height)
            let forward = horizontal ? drag.translation.width > 0 : drag.translation.height < 0
            player.transport(forward ? "next" : "prev")
        }
    }
}

#if !os(watchOS)
/// Vídeo sin controles en el iPhone: una UIView cuya capa es un AVPlayerLayer.
private struct PlayerLayerView: UIViewRepresentable {
    let player: AVPlayer
    var fill = false   // pared extendida: el marco ya tiene la proporción de la composición → llenar exacto
    final class LayerView: UIView {
        override class var layerClass: AnyClass { AVPlayerLayer.self }
        var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
    }
    func makeUIView(context: Context) -> LayerView {
        let view = LayerView()
        view.backgroundColor = .black
        view.playerLayer.videoGravity = fill ? .resize : .resizeAspect
        view.playerLayer.player = player
        return view
    }
    func updateUIView(_ view: LayerView, context: Context) {
        if view.playerLayer.player !== player { view.playerLayer.player = player }
        view.playerLayer.videoGravity = fill ? .resize : .resizeAspect
    }
}
#endif

/// Un AVPlayer que sigue al programa: misma pieza → misma posición (resincroniza si se desvía más de 1 s, ya en marcha), pausa y reanuda
/// con el transporte, y cuenta la duración real para que el turno la aprenda. Si el reloj no puede decodificar el vídeo,
/// deja el error a la vista en lugar de una esfera negra (22-nov-2026: «oigo la playlist aunque no la veo»).
@MainActor
final class VideoEngine: ObservableObject {
    let player = AVPlayer()
    @Published var error = ""
    @Published var naturalSize = CGSize.zero   // tamaño de la composición (para el recorte de la pared)
    private var current: Track? = nil
    private var status: NSKeyValueObservation? = nil
    private var lastSeekAt = Date.distantPast
    private var ended: NSObjectProtocol? = nil   // fin de la pieza: vuelve a la posición que toque y sigue (playlist que se repite)
    private var wantedPosition = 0.0   // última posición del programa: a ella se salta cuando el vídeo queda listo
    private var wantedPaused = false
    private static let seekTolerance = CMTime(seconds: 0.3, preferredTimescale: 600)

    init() {
        player.automaticallyWaitsToMinimizeStalling = true
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
    }

    func sync(_ air: OnAir, paused: Bool, learn: @escaping (Double, Track) -> Void) {
        let wanted = air.track?.isVideo == true ? air.track : nil
        let position = Double(air.positionMs) / 1000
        wantedPosition = position; wantedPaused = paused
        if wanted != current {
            current = wanted; error = ""; naturalSize = .zero
            status?.invalidate(); status = nil
            player.replaceCurrentItem(with: nil)
            guard let track = wanted else { return }
            // Pseudostreaming: desde el fichero local si ya está bajado; si no, desde la red esta vez (ya se está bajando).
            let source = MediaCache.shared.localURL(track) ?? track.url
            NSLog("[AdmiraWatch] reproduzco %@ desde %@", track.id, source.isFileURL ? "disco" : "red")
            let item = AVPlayerItem(url: source)
            status = item.observe(\.status, options: [.new]) { [weak self] item, _ in
                Task { @MainActor in
                    guard let self, self.current == track else { return }
                    switch item.status {
                    case .failed:
                        self.error = String(localized: "Vídeo no reproducible") + ": " + (item.error?.localizedDescription ?? "?")
                        NSLog("[AdmiraWatch] vídeo %@ falla: %@", track.id, String(describing: item.error))
                    case .readyToPlay:
                        self.naturalSize = item.presentationSize
                        let seconds = item.duration.seconds
                        if seconds.isFinite, seconds > 0 { learn(seconds, track) }
                        // Al quedar listo se salta a la posición que toca AHORA (no a la de cuando se creó la pieza, ya
                        // pasada) y sólo entonces arranca: así no hay un arranque en 0 y otro tras resincronizar.
                        self.lastSeekAt = Date()
                        let start = CMTime(seconds: self.wantedPosition, preferredTimescale: 600)
                        self.player.seek(to: start, toleranceBefore: Self.seekTolerance, toleranceAfter: Self.seekTolerance) { [weak self] _ in
                            guard let self, self.current == track, !self.wantedPaused else { return }
                            self.player.play()
                        }
                    default: break
                    }
                }
            }
            if let ended { NotificationCenter.default.removeObserver(ended) }
            ended = NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main) { [weak self] _ in
                // La pieza acabó antes que su turno (o la playlist es ella sola y se repite): el programa dice dónde toca
                // seguir; sin esto el iPhone se quedaba en el último fotograma (Carlos, 22-nov-2026: «se ha quedado parado»).
                guard let self, self.current == track, !self.wantedPaused else { return }
                self.lastSeekAt = Date()
                self.player.seek(to: CMTime(seconds: self.wantedPosition, preferredTimescale: 600), toleranceBefore: Self.seekTolerance, toleranceAfter: Self.seekTolerance) { [weak self] _ in
                    guard let self, self.current == track, !self.wantedPaused else { return }
                    self.player.play()
                }
            }
            player.replaceCurrentItem(with: item) // arranca al quedar listo (readyToPlay), ya en la posición que toque
            lastSeekAt = Date()
            return
        }
        guard let item = player.currentItem else { return }
        if paused {
            if player.rate != 0 { player.pause() }
            return
        }
        if player.rate == 0, item.status == .readyToPlay, Date().timeIntervalSince(lastSeekAt) > 2 { player.play() }
        // Resincronizar sólo cuando el vídeo ya reproduce de verdad (no mientras carga o rellena el búfer), con 1 s de
        // margen y como mucho un salto cada 4 s: antes se saltaba cada medio segundo desde el arranque y la pieza
        // parecía «arrancar dos o tres veces» (Carlos, 22-nov-2026).
        guard player.timeControlStatus == .playing, Date().timeIntervalSince(lastSeekAt) > 4 else { return }
        let shown = player.currentTime().seconds
        if shown.isFinite, abs(shown - position) > 1.0 {
            NSLog("[AdmiraWatch] resincronizo %@: va %.2f s y toca %.2f s", current?.id ?? "-", shown, position)
            lastSeekAt = Date()
            player.seek(to: CMTime(seconds: position, preferredTimescale: 600), toleranceBefore: Self.seekTolerance, toleranceAfter: Self.seekTolerance)
        }
    }
}
