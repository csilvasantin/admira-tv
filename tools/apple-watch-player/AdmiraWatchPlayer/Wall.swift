import Foundation
import CoreGraphics

/// Paredes de aparatos: misma geometría y resolución que assets/wall.mjs.
/// «trio» (reloj + iPhone + Fold) es el mural. «iphone-galleon» es el espejo (misma playlist del iPhone, reloj de
/// servidor, no recorte). El iPhone sigue en «trio» para no mover el trozo del Fold; si el espejo está en «sync», manda.
struct WallRect { let x: Double, y: Double, w: Double, h: Double }
struct WallDef { let screen: String; let devices: [String: WallRect] }
enum Wall {
    static let groups: [String: WallDef] = [
        "trio": WallDef(screen: "trio", devices: [
            "apple-watch-ultra": WallRect(x: 0, y: 109, w: 35, h: 43),
            "iphone-pro-max": WallRect(x: 55, y: 0, w: 70, h: 152),
            "samsung-fold": WallRect(x: 145, y: 0, w: 143, h: 152),
        ]),
        "iphone-galleon": WallDef(screen: "iphone-pro-max", devices: [
            "iphone-pro-max": WallRect(x: 0, y: 0, w: 70, h: 152),
            "corsair-galleon-100": WallRect(x: 80, y: 0, w: 1, h: 1),
        ]),
    ]
    static func isMember(_ screen: String) -> Bool { groups.values.contains { $0.devices[screen] != nil } }
    static func box(of group: String) -> (w: Double, h: Double) {
        let devices: [WallRect] = groups[group].map { Array($0.devices.values) } ?? []
        return (devices.map { $0.x + $0.w }.max() ?? 0, devices.map { $0.y + $0.h }.max() ?? 0)
    }

    /// Trozo (fracciones 0..1 de la composición) que pinta `screen` en extendido: la composición cubre la caja, centrada.
    static func slice(group: String, for screen: String, sourceW: Double, sourceH: Double) -> WallRect? {
        guard let rect = groups[group]?.devices[screen], sourceW > 0, sourceH > 0 else { return nil }
        let box = box(of: group)
        guard box.w > 0, box.h > 0 else { return nil }
        let scale = max(box.w / sourceW, box.h / sourceH)
        let drawnW = sourceW * scale, drawnH = sourceH * scale
        let offsetX = (box.w - drawnW) / 2, offsetY = (box.h - drawnH) / 2
        return WallRect(x: (rect.x - offsetX) / drawnW, y: (rect.y - offsetY) / drawnH, w: rect.w / drawnW, h: rect.h / drawnH)
    }

    /// Dónde pintar la composición ENTERA (en puntos de la vista) para que la vista enseñe su trozo.
    static func layerFrame(_ slice: WallRect?, viewW: Double, viewH: Double) -> CGRect {
        guard let slice, slice.w > 0, slice.h > 0 else { return CGRect(x: 0, y: 0, width: viewW, height: viewH) }
        let w = viewW / slice.w, h = viewH / slice.h
        return CGRect(x: -slice.x * w, y: -slice.y * h, width: w, height: h)
    }
}

/// Respuesta de /api/wall.
struct WallState: Decodable, Equatable {
    let group: String?
    let mode: String?
    let screen: String?
}
