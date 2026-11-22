import Foundation
import CoreGraphics

/// Pared de aparatos (reloj + iPhone + Fold): misma geometría que assets/wall.mjs. En «sync» los tres emiten la playlist
/// compartida; en «extended», además, cada uno pinta su trozo de la composición como si las tres pantallas fueran una.
struct WallRect { let x: Double, y: Double, w: Double, h: Double }
enum Wall {
    static let group = "trio"
    static let screen = "trio"
    static let devices: [String: WallRect] = [
        "apple-watch-ultra": WallRect(x: 0, y: 109, w: 35, h: 43),
        "iphone-pro-max": WallRect(x: 55, y: 0, w: 70, h: 152),
        "samsung-fold": WallRect(x: 145, y: 0, w: 143, h: 152),
    ]
    static var box: (w: Double, h: Double) {
        (devices.values.map { $0.x + $0.w }.max() ?? 0, devices.values.map { $0.y + $0.h }.max() ?? 0)
    }
    static func isMember(_ screen: String) -> Bool { devices[screen] != nil }

    /// Trozo (fracciones 0..1 de la composición) que pinta `screen` en extendido: la composición cubre la caja, centrada.
    static func slice(for screen: String, sourceW: Double, sourceH: Double) -> WallRect? {
        guard let rect = devices[screen], sourceW > 0, sourceH > 0, box.w > 0, box.h > 0 else { return nil }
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
