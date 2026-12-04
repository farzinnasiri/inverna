import CoreHaptics
import ExpoModulesCore

/// Continuous Core Haptics instruments used exclusively for Inverna's welcome arc:
/// a soft heartbeat, a rough-to-smooth live texture under the thumb, a slowing
/// 72→54 BPM heartbeat, a thermal swell, and a long breath let out.
public final class InvernaCoreHapticsModule: Module {
  private var engine: CHHapticEngine?
  private var engineRunning = false
  private var gritPlayer: CHHapticAdvancedPatternPlayer?
  private var activePlayer: CHHapticPatternPlayer?

  public func definition() -> ModuleDefinition {
    Name("InvernaCoreHaptics")

    Function("isSupported") { () -> Bool in
      CHHapticEngine.capabilitiesForHardware().supportsHaptics
    }

    Function("playHeartbeat") { (intensity: Double, sharpness: Double) in
      DispatchQueue.main.async { [weak self] in
        self?.triggerHeartbeat(intensity: Float(intensity), sharpness: Float(sharpness))
      }
    }

    Function("startGrit") {
      DispatchQueue.main.async { [weak self] in
        self?.beginGrit()
      }
    }

    Function("updateGrit") { (roughness: Double) in
      DispatchQueue.main.async { [weak self] in
        self?.setGrit(roughness: Float(roughness))
      }
    }

    Function("stopGrit") {
      DispatchQueue.main.async { [weak self] in
        self?.endGrit()
      }
    }

    Function("playSlowingHeartbeat") { (startBpm: Double, endBpm: Double, beats: Int) in
      DispatchQueue.main.async { [weak self] in
        self?.triggerSlowingHeartbeat(startBpm: startBpm, endBpm: endBpm, beats: beats)
      }
    }

    Function("playWarmSwell") { (durationSec: Double) in
      DispatchQueue.main.async { [weak self] in
        self?.triggerWarmSwell(durationSec: durationSec)
      }
    }

    Function("playExhale") { (durationSec: Double) in
      DispatchQueue.main.async { [weak self] in
        self?.triggerExhale(durationSec: durationSec)
      }
    }

    Function("stopAll") {
      DispatchQueue.main.async { [weak self] in
        self?.stopEverything()
      }
    }

    OnDestroy {
      DispatchQueue.main.async { [weak self] in
        self?.stopEverything()
        self?.engine?.stop(completionHandler: nil)
        self?.engine = nil
        self?.engineRunning = false
      }
    }
  }

  private func ensureEngine() -> CHHapticEngine? {
    guard CHHapticEngine.capabilitiesForHardware().supportsHaptics else { return nil }
    if engine == nil {
      do {
        let created = try CHHapticEngine()
        created.playsHapticsOnly = true
        created.isAutoShutdownEnabled = true
        // Core Haptics calls these on its own queue; everything else here runs
        // on the main queue, so the state is only touched there.
        created.stoppedHandler = { [weak self] _ in
          DispatchQueue.main.async {
            self?.engineRunning = false
          }
        }
        created.resetHandler = { [weak self] in
          DispatchQueue.main.async {
            self?.engineRunning = false
            self?.gritPlayer = nil
            self?.activePlayer = nil
          }
        }
        engine = created
      } catch {
        return nil
      }
    }
    if !engineRunning, let eng = engine {
      do {
        try eng.start()
        engineRunning = true
      } catch {
        return nil
      }
    }
    return engine
  }

  private func stopActivePattern() {
    if let player = activePlayer {
      try? player.stop(atTime: CHHapticTimeImmediate)
      activePlayer = nil
    }
  }

  private func stopEverything() {
    endGrit()
    stopActivePattern()
  }

  /// Soft single lub-dub heartbeat.
  private func triggerHeartbeat(intensity: Float, sharpness: Float) {
    guard let eng = ensureEngine() else { return }
    stopActivePattern()
    let clampedI = max(0.05, min(1.0, intensity))
    let clampedS = max(0.05, min(1.0, sharpness))
    let lub = CHHapticEvent(
      eventType: .hapticTransient,
      parameters: [
        CHHapticEventParameter(parameterID: .hapticIntensity, value: clampedI),
        CHHapticEventParameter(parameterID: .hapticSharpness, value: clampedS),
      ],
      relativeTime: 0
    )
    let dub = CHHapticEvent(
      eventType: .hapticTransient,
      parameters: [
        CHHapticEventParameter(parameterID: .hapticIntensity, value: clampedI * 0.72),
        CHHapticEventParameter(parameterID: .hapticSharpness, value: clampedS * 0.75),
      ],
      relativeTime: 0.175
    )
    do {
      let pattern = try CHHapticPattern(events: [lub, dub], parameters: [])
      let player = try eng.makePlayer(with: pattern)
      activePlayer = player
      try player.start(atTime: CHHapticTimeImmediate)
    } catch {
      // Hardware busy or interrupted; ignore cleanly.
    }
  }

  /// Continuous live texture under the thumb whose roughness smooths out via dynamic parameters.
  private func beginGrit() {
    guard let eng = ensureEngine() else { return }
    endGrit()
    let continuous = CHHapticEvent(
      eventType: .hapticContinuous,
      parameters: [
        CHHapticEventParameter(parameterID: .hapticIntensity, value: 0.52),
        CHHapticEventParameter(parameterID: .hapticSharpness, value: 0.85),
      ],
      relativeTime: 0,
      duration: 12.0
    )
    do {
      let pattern = try CHHapticPattern(events: [continuous], parameters: [])
      let player = try eng.makeAdvancedPlayer(with: pattern)
      player.loopEnabled = true
      gritPlayer = player
      try player.start(atTime: CHHapticTimeImmediate)
    } catch {
      gritPlayer = nil
    }
  }

  private func setGrit(roughness: Float) {
    guard let player = gritPlayer else { return }
    let r = max(0.0, min(1.0, roughness))
    // Dynamic controls multiply/offset the base continuous event:
    // rough (1.0) = crisp tactile grit; smooth (0.0) = velvety soft hum fading out.
    let intensityScale = 0.22 + 0.78 * r
    let sharpnessOffset = -0.78 * (1.0 - r)
    let params = [
      CHHapticDynamicParameter(parameterID: .hapticIntensityControl, value: intensityScale, relativeTime: 0),
      CHHapticDynamicParameter(parameterID: .hapticSharpnessControl, value: sharpnessOffset, relativeTime: 0),
    ]
    try? player.sendParameters(params, atTime: CHHapticTimeImmediate)
  }

  private func endGrit() {
    if let player = gritPlayer {
      try? player.stop(atTime: CHHapticTimeImmediate)
      gritPlayer = nil
    }
  }

  /// Paired lub-dub heartbeats slowing smoothly from startBpm (72) to endBpm (54).
  private func triggerSlowingHeartbeat(startBpm: Double, endBpm: Double, beats: Int) {
    guard let eng = ensureEngine() else { return }
    stopActivePattern()
    let count = max(1, min(12, beats))
    var events: [CHHapticEvent] = []
    var cursor: TimeInterval = 0

    for i in 0..<count {
      let progress = count == 1 ? 1.0 : Double(i) / Double(count - 1)
      let bpm = startBpm + (endBpm - startBpm) * progress
      let interval = 60.0 / max(30.0, bpm)
      let intensity = Float(0.56 - 0.16 * progress)
      let sharpness = Float(0.28 - 0.14 * progress)

      events.append(
        CHHapticEvent(
          eventType: .hapticTransient,
          parameters: [
            CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
            CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness),
          ],
          relativeTime: cursor
        )
      )
      events.append(
        CHHapticEvent(
          eventType: .hapticTransient,
          parameters: [
            CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity * 0.68),
            CHHapticEventParameter(parameterID: .hapticSharpness, value: max(0.05, sharpness * 0.75)),
          ],
          relativeTime: cursor + 0.175
        )
      )
      cursor += interval
    }

    do {
      let pattern = try CHHapticPattern(events: events, parameters: [])
      let player = try eng.makePlayer(with: pattern)
      activePlayer = player
      try player.start(atTime: CHHapticTimeImmediate)
    } catch {
      // Ignore cleanly.
    }
  }

  /// Gentle continuous swell as the phone warms.
  private func triggerWarmSwell(durationSec: Double) {
    guard let eng = ensureEngine() else { return }
    stopActivePattern()
    let dur = max(0.4, min(6.0, durationSec))
    let event = CHHapticEvent(
      eventType: .hapticContinuous,
      parameters: [
        CHHapticEventParameter(parameterID: .hapticIntensity, value: 0.55),
        CHHapticEventParameter(parameterID: .hapticSharpness, value: 0.14),
      ],
      relativeTime: 0,
      duration: dur
    )
    let curve = CHHapticParameterCurve(
      parameterID: .hapticIntensityControl,
      controlPoints: [
        CHHapticParameterCurve.ControlPoint(relativeTime: 0, value: 0.05),
        CHHapticParameterCurve.ControlPoint(relativeTime: dur * 0.55, value: 0.85),
        CHHapticParameterCurve.ControlPoint(relativeTime: dur * 0.82, value: 0.35),
        CHHapticParameterCurve.ControlPoint(relativeTime: dur, value: 0.0),
      ],
      relativeTime: 0
    )
    do {
      let pattern = try CHHapticPattern(events: [event], parameterCurves: [curve])
      let player = try eng.makePlayer(with: pattern)
      activePlayer = player
      try player.start(atTime: CHHapticTimeImmediate)
    } catch {
      // Ignore cleanly.
    }
  }

  /// A long, deep breath let out: soft onset peak tapering smoothly into stillness.
  private func triggerExhale(durationSec: Double) {
    guard let eng = ensureEngine() else { return }
    stopActivePattern()
    let dur = max(0.5, min(5.0, durationSec))
    let onset = CHHapticEvent(
      eventType: .hapticTransient,
      parameters: [
        CHHapticEventParameter(parameterID: .hapticIntensity, value: 0.62),
        CHHapticEventParameter(parameterID: .hapticSharpness, value: 0.26),
      ],
      relativeTime: 0
    )
    let tail = CHHapticEvent(
      eventType: .hapticContinuous,
      parameters: [
        CHHapticEventParameter(parameterID: .hapticIntensity, value: 0.54),
        CHHapticEventParameter(parameterID: .hapticSharpness, value: 0.18),
      ],
      relativeTime: 0.03,
      duration: dur
    )
    let intensityCurve = CHHapticParameterCurve(
      parameterID: .hapticIntensityControl,
      controlPoints: [
        CHHapticParameterCurve.ControlPoint(relativeTime: 0, value: 0.95),
        CHHapticParameterCurve.ControlPoint(relativeTime: dur * 0.30, value: 0.55),
        CHHapticParameterCurve.ControlPoint(relativeTime: dur * 0.65, value: 0.22),
        CHHapticParameterCurve.ControlPoint(relativeTime: dur, value: 0.0),
      ],
      relativeTime: 0.03
    )
    let sharpnessCurve = CHHapticParameterCurve(
      parameterID: .hapticSharpnessControl,
      controlPoints: [
        CHHapticParameterCurve.ControlPoint(relativeTime: 0, value: 0.1),
        CHHapticParameterCurve.ControlPoint(relativeTime: dur, value: -0.15),
      ],
      relativeTime: 0.03
    )
    do {
      let pattern = try CHHapticPattern(events: [onset, tail], parameterCurves: [intensityCurve, sharpnessCurve])
      let player = try eng.makePlayer(with: pattern)
      activePlayer = player
      try player.start(atTime: CHHapticTimeImmediate)
    } catch {
      // Ignore cleanly.
    }
  }
}
