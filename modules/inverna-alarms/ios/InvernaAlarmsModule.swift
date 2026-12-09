import ExpoModulesCore
import Foundation
import SwiftUI
#if canImport(AlarmKit)
import AlarmKit
#endif

/// Inverna's two alarms, through AlarmKit (iOS 26+): the morning wake-up,
/// which repeats on the chosen weekdays, and a nap's, which rings once.
/// AlarmKit alarms ring like the Clock app's, through silent mode and Focus,
/// with the system's own full-screen alert and Stop.
///
/// Each alarm has one fixed id, so scheduling one again replaces it and
/// cancelling needs nothing saved. On iOS 16.4 to 18 every call reports
/// "unsupported" and the app falls back to a notification.
public final class InvernaAlarmsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("InvernaAlarms")

    Function("isSupported") { () -> Bool in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { return true }
      #endif
      return false
    }

    Function("authorization") { () -> String in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { return InvernaAlarmKit.state(AlarmManager.shared.authorizationState) }
      #endif
      return "unsupported"
    }

    AsyncFunction("requestAuthorization") { () async throws -> String in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        let state = try await AlarmManager.shared.requestAuthorization()
        return InvernaAlarmKit.state(state)
      }
      #endif
      return "unsupported"
    }

    /// One alarm at `atMs` (milliseconds since 1970): a nap's.
    AsyncFunction("scheduleAt") { (key: String, atMs: Double, title: String, stop: String) async throws in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        let date = Date(timeIntervalSince1970: atMs / 1000)
        try await InvernaAlarmKit.schedule(key: key, schedule: .fixed(date), title: title, stop: stop)
        return
      }
      #endif
      throw AlarmsUnsupported()
    }

    /// An alarm at hour:minute on each of `weekdays` (0 = Sunday … 6 = Saturday): the morning wake-up.
    AsyncFunction("scheduleWeekly") { (key: String, hour: Int, minute: Int, weekdays: [Int], title: String, stop: String) async throws in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        try await InvernaAlarmKit.schedule(
          key: key,
          schedule: InvernaAlarmKit.weekly(hour: hour, minute: minute, weekdays: weekdays),
          title: title,
          stop: stop
        )
        return
      }
      #endif
      throw AlarmsUnsupported()
    }

    Function("cancel") { (key: String) in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { InvernaAlarmKit.cancel(key: key) }
      #endif
    }
  }
}

struct AlarmsUnsupported: Error, CustomStringConvertible {
  var description: String { "AlarmKit needs iOS 26 or later" }
}

#if canImport(AlarmKit)
/// Nothing to carry: the alert says it all.
@available(iOS 26.0, *)
struct InvernaAlarmMetadata: AlarmMetadata {}

@available(iOS 26.0, *)
enum InvernaAlarmKit {
  /// Brass, the app's accent: the alert's tint.
  static let brass = Color(red: 194 / 255, green: 161 / 255, blue: 95 / 255)

  static func id(for key: String) -> UUID {
    switch key {
    case "wake": return UUID(uuidString: "6B5E0F1A-3C2D-4E8F-9A71-1A2B3C4D0001")!
    case "nap": return UUID(uuidString: "6B5E0F1A-3C2D-4E8F-9A71-1A2B3C4D0002")!
    default: return UUID(uuidString: "6B5E0F1A-3C2D-4E8F-9A71-1A2B3C4D00FF")!
    }
  }

  static func state(_ state: AlarmManager.AuthorizationState) -> String {
    switch state {
    case .authorized: return "authorized"
    case .denied: return "denied"
    case .notDetermined: return "notDetermined"
    @unknown default: return "denied"
    }
  }

  static func weekly(hour: Int, minute: Int, weekdays: [Int]) -> Alarm.Schedule {
    let all: [Locale.Weekday] = [.sunday, .monday, .tuesday, .wednesday, .thursday, .friday, .saturday]
    let days = weekdays.filter { (0...6).contains($0) }.map { all[$0] }
    let time = Alarm.Schedule.Relative.Time(hour: hour, minute: minute)
    return .relative(Alarm.Schedule.Relative(time: time, repeats: days.isEmpty ? .never : .weekly(days)))
  }

  static func schedule(key: String, schedule: Alarm.Schedule, title: String, stop: String) async throws {
    let manager = AlarmManager.shared
    let id = id(for: key)
    // Scheduling again replaces it: the old one goes first.
    try? manager.cancel(id: id)
    // Interpolated, so the words are used as they are (they come already written from the app).
    let titleText: LocalizedStringResource = "\(title)"
    let stopText: LocalizedStringResource = "\(stop)"
    let alert = AlarmPresentation.Alert(
      title: titleText,
      stopButton: AlarmButton(text: stopText, textColor: .white, systemImageName: "stop.circle")
    )
    let attributes = AlarmAttributes<InvernaAlarmMetadata>(
      presentation: AlarmPresentation(alert: alert),
      metadata: InvernaAlarmMetadata(),
      tintColor: brass
    )
    // No countdown, no snooze, no intents: the system's own Stop ends it; the default alarm sound.
    let configuration = AlarmManager.AlarmConfiguration<InvernaAlarmMetadata>(
      schedule: schedule,
      attributes: attributes
    )
    _ = try await manager.schedule(id: id, configuration: configuration)
  }

  static func cancel(key: String) {
    try? AlarmManager.shared.cancel(id: id(for: key))
  }
}
#endif
