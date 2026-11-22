// Lo que cambia entre el reloj (WatchKit) y el iPhone (UIKit): háptica, batería e identidad del aparato para el latido.
// El resto del player es el mismo código en los dos targets (project.yml).
import Foundation
#if os(watchOS)
import WatchKit
#else
import UIKit
#endif

enum Device {
    #if os(watchOS)
    static let isWatch = true
    static let screen = "apple-watch-ultra"   // pantalla de la flota y ranura de /api/device-state
    static let role = "apple-watch"
    static let producer = "apple-watch-native"
    static let os = "watchOS"
    static let model = "Apple Watch Ultra"
    static let machine = "AppleWatch"
    static let output = "watch"
    static let display = (width: 410, height: 502, scale: 2)
    static var systemVersion: String { WKInterfaceDevice.current().systemVersion }
    static var platform: String { WKInterfaceDevice.current().model }
    static var name: String { WKInterfaceDevice.current().name }
    static func haptic(fromTwin: Bool) { WKInterfaceDevice.current().play(fromTwin ? .notification : .click) }
    static var battery: (level: Double, state: Int) {
        let device = WKInterfaceDevice.current()
        device.isBatteryMonitoringEnabled = true
        return (max(0, Double(device.batteryLevel)), device.batteryState.rawValue)
    }
    #else
    static let isWatch = false
    static let screen = "iphone-pro-max"
    static let role = "iphone"
    static let producer = "iphone-native"
    static let os = "iOS"
    static let model = "iPhone Pro Max"
    static let machine = "iPhone"
    static let output = "phone"
    @MainActor static var display: (width: Int, height: Int, scale: Int) {
        let screen = UIScreen.main
        return (Int(screen.bounds.width), Int(screen.bounds.height), Int(screen.scale))
    }
    @MainActor static var systemVersion: String { UIDevice.current.systemVersion }
    @MainActor static var platform: String { UIDevice.current.model }
    @MainActor static var name: String { UIDevice.current.name }
    @MainActor static func haptic(fromTwin: Bool) {
        if fromTwin { UINotificationFeedbackGenerator().notificationOccurred(.success) } else { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
    }
    @MainActor static var battery: (level: Double, state: Int) {
        let device = UIDevice.current
        device.isBatteryMonitoringEnabled = true
        return (max(0, Double(device.batteryLevel)), device.batteryState.rawValue)
    }
    #endif
}
