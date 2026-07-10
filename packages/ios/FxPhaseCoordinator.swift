import CoreGraphics
import ExpoModulesCore

internal struct FxPhaseEntry: Record {
  @Field internal var phase: String = ""
  @Field internal var spec: FxMotionPhaseSpec?
}

internal struct FxPhaseSequence: Record {
  @Field internal var trigger: Int = 0
  @Field internal var repeats: Bool = false
  @Field internal var phases: [FxPhaseEntry] = []
}

/// Advances one snapshotted phase run from native spring completions.
///
/// Trigger supersession, lifecycle suspension, and natural completion stay distinct so only a
/// changed trigger emits interruption. Successor starts are posted to the main queue because the
/// driver's completion may run synchronously or inside its shared end-listener mutation.
internal final class FxPhaseCoordinator {
  private unowned let view: FxPhaseView

  private var activePhases: [FxPhaseEntry] = []
  private var activeVectors: [FxAnimationVector] = []
  private var repeats = false
  private var lastTrigger: Int?
  private var targetIndex: Int?
  private var nextIndex: Int?
  private var generation = 0
  private var isRunActive = false
  private var isPresentationActive = false
  private var hasPresentedRun = false
  private var shouldEmitSeatedFirstPhase = false

  internal init(view: FxPhaseView) {
    self.view = view
  }

  // MARK: - Descriptor updates

  internal func update(sequence: FxPhaseSequence?) {
    guard let sequence, isValid(sequence) else {
      return
    }
    guard sequence.trigger != lastTrigger else {
      return
    }

    generation += 1
    if let targetIndex {
      emit(index: targetIndex, finished: false, interrupted: true, sequenceFinished: false)
    }

    lastTrigger = sequence.trigger
    activePhases = sequence.phases
    activeVectors = sequence.phases.map { resolve($0.spec) }
    repeats = sequence.repeats
    targetIndex = nil
    nextIndex = nil
    isRunActive = true
    shouldEmitSeatedFirstPhase = false

    if !isPresentationActive || !hasPresentedRun {
      seatFirstPhaseForResume()
      return
    }

    beginRunByRetargetingFirstPhase()
  }

  // MARK: - Driver completion

  internal func handleDriverCompletion() {
    guard isRunActive, let settledIndex = targetIndex else {
      return
    }

    targetIndex = nil
    let isFinalOneShot = !repeats && settledIndex == activePhases.count - 1
    emit(
      index: settledIndex,
      finished: true,
      interrupted: false,
      sequenceFinished: isFinalOneShot)

    if isFinalOneShot {
      isRunActive = false
      nextIndex = nil
      return
    }

    nextIndex = (settledIndex + 1) % activePhases.count
    scheduleNextPhase()
  }

  // MARK: - Presentation lifecycle

  internal func pause() {
    guard isPresentationActive else {
      return
    }
    isPresentationActive = false
    generation += 1
    if targetIndex != nil {
      view.cancelContentAnimation()
    }
  }

  internal func resume() {
    guard !isPresentationActive else {
      return
    }
    isPresentationActive = true
    generation += 1
    guard isRunActive else {
      return
    }

    if view.shouldSuppressMotion() {
      settleSuppressedRun()
      return
    }
    if repeats && allVectorsAreEqual {
      parkRepeatingRun()
      return
    }
    if shouldEmitSeatedFirstPhase {
      shouldEmitSeatedFirstPhase = false
      emit(index: 0, finished: true, interrupted: false, sequenceFinished: false)
    }
    if let targetIndex {
      view.animateContent(to: activeVectors[targetIndex])
    } else {
      scheduleNextPhase()
    }
  }

  // MARK: - Run progression

  private func seatFirstPhaseForResume() {
    hasPresentedRun = true
    view.snapContent(to: activeVectors[0])
    nextIndex = 1
    shouldEmitSeatedFirstPhase = true

    guard isPresentationActive else {
      return
    }
    if view.shouldSuppressMotion() {
      settleSuppressedRun()
      return
    }
    if repeats && allVectorsAreEqual {
      parkRepeatingRun()
      return
    }
    shouldEmitSeatedFirstPhase = false
    emit(index: 0, finished: true, interrupted: false, sequenceFinished: false)
    scheduleNextPhase()
  }

  private func beginRunByRetargetingFirstPhase() {
    hasPresentedRun = true
    if view.shouldSuppressMotion() {
      settleSuppressedRun()
      return
    }
    if repeats && allVectorsAreEqual {
      parkRepeatingRun()
      return
    }
    startPhase(at: 0)
  }

  private func scheduleNextPhase() {
    guard let expectedIndex = nextIndex else {
      return
    }
    let expectedGeneration = generation
    DispatchQueue.main.async { [weak self] in
      guard let self,
        self.generation == expectedGeneration,
        self.isPresentationActive,
        self.isRunActive,
        self.targetIndex == nil,
        self.nextIndex == expectedIndex
      else {
        return
      }
      if self.view.shouldSuppressMotion() {
        self.settleSuppressedRun()
        return
      }
      self.startPhase(at: expectedIndex)
    }
  }

  private func startPhase(at index: Int) {
    nextIndex = nil
    targetIndex = index
    view.animateContent(to: activeVectors[index])
  }

  private func settleSuppressedRun() {
    targetIndex = nil
    nextIndex = nil
    shouldEmitSeatedFirstPhase = false
    isRunActive = false
    let index = repeats ? 0 : activePhases.count - 1
    view.snapContent(to: activeVectors[index])
    emit(
      index: index,
      finished: true,
      interrupted: false,
      sequenceFinished: !repeats)
  }

  private func parkRepeatingRun() {
    targetIndex = nil
    nextIndex = nil
    shouldEmitSeatedFirstPhase = false
    isRunActive = false
    view.snapContent(to: activeVectors[0])
    emit(index: 0, finished: true, interrupted: false, sequenceFinished: false)
  }

  private var allVectorsAreEqual: Bool {
    guard let first = activeVectors.first else {
      return true
    }
    return activeVectors.dropFirst().allSatisfy { $0 == first }
  }

  // MARK: - Descriptor resolution

  private func isValid(_ sequence: FxPhaseSequence) -> Bool {
    guard sequence.phases.count >= 2 else {
      return false
    }
    let names = sequence.phases.map(\.phase)
    let usesSupportedMotion = sequence.phases.allSatisfy { entry in
      entry.spec?.origin == nil
        && entry.spec?.translateX?.measureEdge == nil
        && entry.spec?.translateY?.measureEdge == nil
    }
    return names.allSatisfy { !$0.isEmpty } && Set(names).count == names.count && usesSupportedMotion
  }

  private func resolve(_ spec: FxMotionPhaseSpec?) -> FxAnimationVector {
    guard let spec else {
      return .identity
    }
    var vector = FxAnimationVector.identity
    if let opacity = spec.opacity {
      vector.opacity = CGFloat(opacity)
    }
    if let scale = spec.scale {
      vector.scale = CGFloat(scale)
    }
    if let translateX = spec.translateX?.value {
      vector.translationX = CGFloat(translateX)
    }
    if let translateY = spec.translateY?.value {
      vector.translationY = CGFloat(translateY)
    }
    if let rotate = spec.rotate {
      vector.rotation = CGFloat(rotate) * .pi / 180
    }
    return vector
  }

  // MARK: - Events

  private func emit(index: Int, finished: Bool, interrupted: Bool, sequenceFinished: Bool) {
    guard activePhases.indices.contains(index) else {
      return
    }
    view.dispatchPhaseChange(
      phase: activePhases[index].phase,
      index: index,
      finished: finished,
      interrupted: interrupted,
      sequenceFinished: sequenceFinished)
  }
}
