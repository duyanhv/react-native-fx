import UIKit

internal enum FxPresentationLoopCadence: String {
  case ambient
  case displayRate = "display-rate"
  case staticCadence = "static"
}

internal enum FxPresentationLoopDecision: Equatable {
  case run
  case throttle
  case idle
}

internal protocol FxPresentationLoopParticipant: AnyObject {
  var presentationLoopCadence: FxPresentationLoopCadence { get }
  var hasActivePresentationLoop: Bool { get }
  var isActivelyInteracting: Bool { get }
  var presentationLoopBoundsInWindow: CGRect? { get }
  func applyPresentationLoopDecision(_ decision: FxPresentationLoopDecision)
}

internal final class FxPresentationLoopCoordinator: NSObject {
  internal static let shared = FxPresentationLoopCoordinator()

  private struct Snapshot {
    let cadence: FxPresentationLoopCadence
    let hasActiveLoop: Bool
    let isActivelyInteracting: Bool
    let boundsInWindow: CGRect?
    let visibleBounds: CGRect?
    let isUnderActiveScroll: Bool
  }

  private final class Entry {
    weak var participant: FxPresentationLoopParticipant?
    weak var scrollView: UIScrollView?
    var contentOffsetObservation: NSKeyValueObservation?
    var boundsObservation: NSKeyValueObservation?
    var lastAppliedDecision: FxPresentationLoopDecision?

    init(participant: FxPresentationLoopParticipant) {
      self.participant = participant
    }
  }

  private let visibilityMargin: CGFloat = 96
  private let scrollActivityDuration: TimeInterval = 0.16
  private var entries: [ObjectIdentifier: Entry] = [:]
  private var activeScrollDeadlines: [ObjectIdentifier: CFTimeInterval] = [:]
  private var isFlushScheduled = false

  private override init() {
    super.init()
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(handleAppVisibilityChanged),
      name: UIApplication.didEnterBackgroundNotification,
      object: nil)
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(handleAppVisibilityChanged),
      name: UIApplication.willEnterForegroundNotification,
      object: nil)
  }

  internal func register(_ participant: FxPresentationLoopParticipant) {
    let key = ObjectIdentifier(participant)
    if entries[key] == nil {
      entries[key] = Entry(participant: participant)
    }
    scheduleFlush()
  }

  internal func unregister(_ participant: FxPresentationLoopParticipant) {
    entries.removeValue(forKey: ObjectIdentifier(participant))
  }

  internal func invalidate(_ participant: FxPresentationLoopParticipant) {
    _ = participant
    scheduleFlush()
  }

  private func scheduleFlush() {
    guard !isFlushScheduled else {
      return
    }
    isFlushScheduled = true
    DispatchQueue.main.async { [weak self] in
      self?.flushParticipantUpdates()
    }
  }

  private func flushParticipantUpdates() {
    isFlushScheduled = false
    let now = CACurrentMediaTime()
    var removedKeys: [ObjectIdentifier] = []

    for (key, entry) in entries {
      guard let participant = entry.participant else {
        removedKeys.append(key)
        continue
      }

      updateScrollObservation(for: entry, participant: participant)
      let snapshot = makeSnapshot(for: participant, entry: entry, now: now)
      let decision = decision(for: snapshot)
      guard entry.lastAppliedDecision != decision else {
        continue
      }
      entry.lastAppliedDecision = decision
      participant.applyPresentationLoopDecision(decision)
    }

    for key in removedKeys {
      entries.removeValue(forKey: key)
    }
  }

  private func makeSnapshot(
    for participant: FxPresentationLoopParticipant,
    entry: Entry,
    now: CFTimeInterval
  ) -> Snapshot {
    let scrollView = entry.scrollView
    let scrollKey = scrollView.map(ObjectIdentifier.init)
    let isScrollViewCurrentlyActive = scrollView.map { $0.isDragging || $0.isTracking || $0.isDecelerating } ?? false
    let isScrollViewRecentlyActive = scrollKey.flatMap { activeScrollDeadlines[$0].map { $0 > now } } ?? false
    let isUnderActiveScroll = isScrollViewCurrentlyActive || isScrollViewRecentlyActive

    let visibleBounds: CGRect?
    if let scrollView, scrollView.window != nil {
      visibleBounds = scrollView.convert(scrollView.bounds.insetBy(dx: 0, dy: -visibilityMargin), to: nil)
    } else {
      visibleBounds = nil
    }

    return Snapshot(
      cadence: participant.presentationLoopCadence,
      hasActiveLoop: participant.hasActivePresentationLoop,
      isActivelyInteracting: participant.isActivelyInteracting,
      boundsInWindow: participant.presentationLoopBoundsInWindow,
      visibleBounds: visibleBounds,
      isUnderActiveScroll: isUnderActiveScroll)
  }

  private func decision(for snapshot: Snapshot) -> FxPresentationLoopDecision {
    guard UIApplication.shared.applicationState != .background,
      snapshot.hasActiveLoop,
      snapshot.cadence != .staticCadence,
      let bounds = snapshot.boundsInWindow,
      !bounds.isEmpty
    else {
      return .idle
    }

    let visibleBounds = snapshot.visibleBounds ?? UIScreen.main.bounds
    guard visibleBounds.intersects(bounds) else {
      return .idle
    }

    if snapshot.isActivelyInteracting {
      return .run
    }

    if snapshot.isUnderActiveScroll, snapshot.cadence == .ambient {
      return .throttle
    }

    return .run
  }

  private func updateScrollObservation(for entry: Entry, participant: FxPresentationLoopParticipant) {
    guard let view = participant as? UIView else {
      clearScrollObservation(for: entry)
      return
    }

    let scrollView = nearestScrollView(ancestorOf: view)
    guard scrollView !== entry.scrollView else {
      return
    }

    clearScrollObservation(for: entry)
    guard let scrollView else {
      return
    }

    entry.scrollView = scrollView
    entry.contentOffsetObservation = scrollView.observe(\.contentOffset, options: [.new]) {
      [weak self, weak scrollView] _, _ in
      guard let self, let scrollView else {
        return
      }
      self.markScrollActive(scrollView)
    }
    entry.boundsObservation = scrollView.observe(\.bounds, options: [.new]) { [weak self] _, _ in
      self?.scheduleFlush()
    }
  }

  private func clearScrollObservation(for entry: Entry) {
    entry.contentOffsetObservation?.invalidate()
    entry.boundsObservation?.invalidate()
    entry.contentOffsetObservation = nil
    entry.boundsObservation = nil
    entry.scrollView = nil
  }

  private func markScrollActive(_ scrollView: UIScrollView) {
    activeScrollDeadlines[ObjectIdentifier(scrollView)] = CACurrentMediaTime() + scrollActivityDuration
    scheduleFlush()
  }

  private func nearestScrollView(ancestorOf view: UIView) -> UIScrollView? {
    var current = view.superview
    while let candidate = current {
      if let scrollView = candidate as? UIScrollView {
        return scrollView
      }
      current = candidate.superview
    }
    return nil
  }

  @objc private func handleAppVisibilityChanged() {
    scheduleFlush()
  }
}
