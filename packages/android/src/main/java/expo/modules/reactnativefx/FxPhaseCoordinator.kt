package expo.modules.reactnativefx

import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

data class FxPhaseEntry(
  @Field val phase: String = "",
  @Field val spec: FxMotionPhaseSpec? = null,
) : Record

data class FxPhaseSequence(
  @Field val trigger: Int = 0,
  @Field val repeats: Boolean = false,
  @Field val phases: List<FxPhaseEntry> = emptyList(),
) : Record

data class FxPhaseChangeEvent(
  @Field val phase: String,
  @Field val index: Int,
  @Field val finished: Boolean,
  @Field val interrupted: Boolean,
  @Field val sequenceFinished: Boolean,
) : Record

/**
 * Advances one snapshotted phase run from native spring completions.
 *
 * Trigger supersession, lifecycle suspension, and natural completion stay distinct so only a
 * changed trigger emits interruption. Successor starts are posted to the UI queue because the
 * driver can complete synchronously or from inside its shared end-listener mutation.
 */
internal class FxPhaseCoordinator(private val view: FxPhaseView) {
  private var activePhases: List<FxPhaseEntry> = emptyList()
  private var activeVectors: List<FxAnimationVector> = emptyList()
  private var repeats = false
  private var lastTrigger: Int? = null
  private var targetIndex: Int? = null
  private var nextIndex: Int? = null
  private var generation = 0
  private var isRunActive = false
  private var isPresentationActive = false
  private var hasPresentedRun = false
  private var shouldEmitSeatedFirstPhase = false

  // MARK: - Descriptor updates

  fun update(sequence: FxPhaseSequence?) {
    if (sequence == null || !isValid(sequence) || sequence.trigger == lastTrigger) return

    generation += 1
    targetIndex?.let {
      emit(it, finished = false, interrupted = true, sequenceFinished = false)
    }

    lastTrigger = sequence.trigger
    activePhases = sequence.phases
    activeVectors = sequence.phases.map { resolve(it.spec) }
    repeats = sequence.repeats
    targetIndex = null
    nextIndex = null
    isRunActive = true
    shouldEmitSeatedFirstPhase = false

    if (!isPresentationActive || !hasPresentedRun) {
      seatFirstPhaseForResume()
      return
    }

    beginRunByRetargetingFirstPhase()
  }

  // MARK: - Driver completion

  fun handleDriverCompletion() {
    val settledIndex = targetIndex ?: return
    if (!isRunActive) return

    targetIndex = null
    val isFinalOneShot = !repeats && settledIndex == activePhases.lastIndex
    emit(
      settledIndex,
      finished = true,
      interrupted = false,
      sequenceFinished = isFinalOneShot
    )

    if (isFinalOneShot) {
      isRunActive = false
      nextIndex = null
      return
    }

    nextIndex = (settledIndex + 1) % activePhases.size
    scheduleNextPhase()
  }

  // MARK: - Presentation lifecycle

  fun pause() {
    if (!isPresentationActive) return
    isPresentationActive = false
    generation += 1
    if (targetIndex != null) {
      view.cancelContentAnimation()
    }
  }

  fun resume() {
    if (isPresentationActive) return
    isPresentationActive = true
    generation += 1
    if (!isRunActive) return

    if (view.shouldSuppressMotion()) {
      settleSuppressedRun()
      return
    }
    if (repeats && allVectorsAreEqual()) {
      parkRepeatingRun()
      return
    }
    if (shouldEmitSeatedFirstPhase) {
      shouldEmitSeatedFirstPhase = false
      emit(0, finished = true, interrupted = false, sequenceFinished = false)
    }
    targetIndex?.let {
      view.animateContent(activeVectors[it])
    } ?: scheduleNextPhase()
  }

  // MARK: - Run progression

  private fun seatFirstPhaseForResume() {
    hasPresentedRun = true
    view.snapContent(activeVectors[0])
    nextIndex = 1
    shouldEmitSeatedFirstPhase = true

    if (!isPresentationActive) return
    if (view.shouldSuppressMotion()) {
      settleSuppressedRun()
      return
    }
    if (repeats && allVectorsAreEqual()) {
      parkRepeatingRun()
      return
    }
    shouldEmitSeatedFirstPhase = false
    emit(0, finished = true, interrupted = false, sequenceFinished = false)
    scheduleNextPhase()
  }

  private fun beginRunByRetargetingFirstPhase() {
    hasPresentedRun = true
    if (view.shouldSuppressMotion()) {
      settleSuppressedRun()
      return
    }
    if (repeats && allVectorsAreEqual()) {
      parkRepeatingRun()
      return
    }
    startPhase(0)
  }

  private fun scheduleNextPhase() {
    val expectedIndex = nextIndex ?: return
    val expectedGeneration = generation
    view.post {
      if (
        generation != expectedGeneration ||
        !isPresentationActive ||
        !isRunActive ||
        targetIndex != null ||
        nextIndex != expectedIndex
      ) {
        return@post
      }
      if (view.shouldSuppressMotion()) {
        settleSuppressedRun()
        return@post
      }
      startPhase(expectedIndex)
    }
  }

  private fun startPhase(index: Int) {
    nextIndex = null
    targetIndex = index
    view.animateContent(activeVectors[index])
  }

  private fun settleSuppressedRun() {
    targetIndex = null
    nextIndex = null
    shouldEmitSeatedFirstPhase = false
    isRunActive = false
    val index = if (repeats) 0 else activePhases.lastIndex
    view.snapContent(activeVectors[index])
    emit(index, finished = true, interrupted = false, sequenceFinished = !repeats)
  }

  private fun parkRepeatingRun() {
    targetIndex = null
    nextIndex = null
    shouldEmitSeatedFirstPhase = false
    isRunActive = false
    view.snapContent(activeVectors[0])
    emit(0, finished = true, interrupted = false, sequenceFinished = false)
  }

  private fun allVectorsAreEqual(): Boolean {
    val first = activeVectors.firstOrNull() ?: return true
    return activeVectors.drop(1).all { it == first }
  }

  // MARK: - Descriptor resolution

  private fun isValid(sequence: FxPhaseSequence): Boolean {
    if (sequence.phases.size < 2) return false
    val names = sequence.phases.map { it.phase }
    val usesSupportedMotion = sequence.phases.all {
      it.spec?.origin == null &&
        it.spec?.translateX?.measureEdge == null &&
        it.spec?.translateY?.measureEdge == null
    }
    return names.all { it.isNotEmpty() } && names.toSet().size == names.size && usesSupportedMotion
  }

  private val density: Float
    get() = view.resources.displayMetrics.density

  private fun resolve(spec: FxMotionPhaseSpec?): FxAnimationVector {
    if (spec == null) return FxAnimationVector()
    return FxAnimationVector(
      opacity = spec.opacity?.toFloat() ?: 1f,
      scale = spec.scale?.toFloat() ?: 1f,
      translationX = spec.translateX?.value?.toFloat()?.times(density) ?: 0f,
      translationY = spec.translateY?.value?.toFloat()?.times(density) ?: 0f,
      rotation = spec.rotate?.toFloat() ?: 0f,
    )
  }

  // MARK: - Events

  private fun emit(
    index: Int,
    finished: Boolean,
    interrupted: Boolean,
    sequenceFinished: Boolean,
  ) {
    if (index !in activePhases.indices) return
    view.dispatchPhaseChange(
      phase = activePhases[index].phase,
      index = index,
      finished = finished,
      interrupted = interrupted,
      sequenceFinished = sequenceFinished,
    )
  }
}
