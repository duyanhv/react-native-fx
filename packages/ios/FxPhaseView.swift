import ExpoModulesCore
import UIKit

/// Hosts one RN content wrapper while a native clock sequences named motion targets.
internal final class FxPhaseView: FxNativeView {
  internal let onFxPhaseChange = EventDispatcher()

  private let intermediateContainer = UIView()
  private var animationDriver: FxAnimationDriver!
  private var phaseCoordinator: FxPhaseCoordinator!
  private var pendingSequence: FxPhaseSequence?

  internal required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    intermediateContainer.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    intermediateContainer.frame = bounds
    addSubview(intermediateContainer)
    animationDriver = FxAnimationDriver(targetView: intermediateContainer) { [weak self] in
      self?.phaseCoordinator.handleDriverCompletion()
    }
    phaseCoordinator = FxPhaseCoordinator(view: self)
  }

  // MARK: - Presentation lifecycle

  internal override func pausePresentationLoop() {
    phaseCoordinator.pause()
    animationDriver.pause()
  }

  internal override func resumePresentationLoop() {
    guard isAppForegrounded else {
      return
    }
    animationDriver.resume()
    phaseCoordinator.resume()
  }

  // MARK: - Prop lifecycle

  internal func setPhaseSequence(_ sequence: FxPhaseSequence?) {
    pendingSequence = sequence
  }

  internal override func applyResolvedConfig() {
    super.applyResolvedConfig()
    phaseCoordinator.update(sequence: pendingSequence)
  }

  // MARK: - Child mounting

  internal override func mountChildComponentView(_ childComponentView: UIView, index: Int) {
    intermediateContainer.insertSubview(childComponentView, at: index)
  }

  internal override func unmountChildComponentView(_ child: UIView, index: Int) {
    if child.superview == intermediateContainer {
      child.removeFromSuperview()
    }
  }

  // MARK: - Coordinator interface

  internal func animateContent(to target: FxAnimationVector) {
    animationDriver.animate(to: target)
  }

  internal func snapContent(to target: FxAnimationVector) {
    animationDriver.snap(to: target)
  }

  internal func cancelContentAnimation() {
    animationDriver.cancel()
  }

  internal func shouldSuppressMotion() -> Bool {
    return animationDriver.shouldSuppressMotion()
  }

  internal func dispatchPhaseChange(
    phase: String,
    index: Int,
    finished: Bool,
    interrupted: Bool,
    sequenceFinished: Bool
  ) {
    onFxPhaseChange([
      "phase": phase,
      "index": index,
      "finished": finished,
      "interrupted": interrupted,
      "sequenceFinished": sequenceFinished,
    ])
  }
}
