import ExpoModulesCore
import Foundation

/// What the phone is asking of apps right now, as Apple's energy guidance
/// describes it: Low Power Mode on (dial back animation), and the thermal
/// state (at serious or critical, cut screen updates and animation). Plus the
/// hardware model, so the app can tell an iPhone X from an iPhone 16.
/// Sends "onChange" whenever either state changes.
public final class InvernaDeviceStateModule: Module {
  private var observers: [NSObjectProtocol] = []

  public func definition() -> ModuleDefinition {
    Name("InvernaDeviceState")

    Events("onChange")

    Function("read") { () -> [String: Any] in
      Self.snapshot()
    }

    OnStartObserving {
      let center = NotificationCenter.default
      let send: (Notification) -> Void = { [weak self] _ in
        self?.sendEvent("onChange", Self.snapshot())
      }
      self.observers = [
        center.addObserver(forName: ProcessInfo.thermalStateDidChangeNotification, object: nil, queue: .main, using: send),
        center.addObserver(forName: Notification.Name.NSProcessInfoPowerStateDidChange, object: nil, queue: .main, using: send),
      ]
    }

    OnStopObserving {
      self.observers.forEach { NotificationCenter.default.removeObserver($0) }
      self.observers = []
    }
  }

  private static func snapshot() -> [String: Any] {
    let info = ProcessInfo.processInfo
    let thermal: String
    switch info.thermalState {
    case .nominal: thermal = "nominal"
    case .fair: thermal = "fair"
    case .serious: thermal = "serious"
    case .critical: thermal = "critical"
    @unknown default: thermal = "nominal"
    }
    return ["lowPower": info.isLowPowerModeEnabled, "thermal": thermal, "model": modelIdentifier()]
  }

  /// "iPhone17,3" on a device; the simulated model on a simulator.
  private static func modelIdentifier() -> String {
    if let simulated = ProcessInfo.processInfo.environment["SIMULATOR_MODEL_IDENTIFIER"] { return simulated }
    var system = utsname()
    uname(&system)
    let mirror = Mirror(reflecting: system.machine)
    return mirror.children.reduce(into: "") { id, element in
      if let value = element.value as? Int8, value != 0 { id.append(Character(UnicodeScalar(UInt8(value)))) }
    }
  }
}
