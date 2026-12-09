import AVFoundation
import ExpoModulesCore
import MediaPlayer
import UIKit

/// The iPhone's own volume, for onboarding: what it is now, every change to it
/// (the side buttons, Control Center), and a way to set it from a slider.
///
/// Reading is AVAudioSession's `outputVolume`. Setting goes through an
/// `MPVolumeView`, Apple's volume control: iOS has no other way for an app to
/// move the volume. It's kept off screen and only while the slider is up
/// (`release` takes it away); while it's there, iOS leaves out its own volume
/// pop-up, as it does for any app showing a volume control.
public final class InvernaVolumeModule: Module {
  private var observation: NSKeyValueObservation?
  private var volumeView: MPVolumeView?

  public func definition() -> ModuleDefinition {
    Name("InvernaVolume")

    Events("onVolume")

    /// 0..1. Follows the room's real volume only while the audio session is active (Inverna's sound is playing).
    Function("get") { () -> Double in
      Double(AVAudioSession.sharedInstance().outputVolume)
    }

    AsyncFunction("set") { (value: Double) in
      let v = Float(min(1, max(0, value)))
      guard let slider = self.slider() else { return }
      slider.value = v
    }.runOnQueue(.main)

    /// Takes the hidden volume control away again, so iOS's own volume pop-up comes back.
    AsyncFunction("release") {
      self.volumeView?.removeFromSuperview()
      self.volumeView = nil
    }.runOnQueue(.main)

    OnStartObserving {
      self.observation = AVAudioSession.sharedInstance().observe(\.outputVolume, options: [.new]) { [weak self] session, _ in
        self?.sendEvent("onVolume", ["volume": Double(session.outputVolume)])
      }
    }

    OnStopObserving {
      self.observation?.invalidate()
      self.observation = nil
    }
  }

  /// The slider inside an off-screen MPVolumeView, made the first time it's needed.
  private func slider() -> UISlider? {
    if volumeView == nil {
      let view = MPVolumeView(frame: CGRect(x: -1000, y: -1000, width: 100, height: 40))
      view.alpha = 0.01
      view.isUserInteractionEnabled = false
      let window = UIApplication.shared.connectedScenes
        .compactMap { $0 as? UIWindowScene }
        .flatMap { $0.windows }
        .first { $0.isKeyWindow }
      guard let window else { return nil }
      window.addSubview(view)
      volumeView = view
    }
    return volumeView?.subviews.compactMap { $0 as? UISlider }.first
  }
}
