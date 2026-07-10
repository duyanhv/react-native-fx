package expo.modules.reactnativefx

import android.content.Context
import android.view.View
import android.widget.FrameLayout
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher

/** Hosts one RN content wrapper while a native clock sequences named motion targets. */
internal class FxPhaseView(
  context: Context,
  appContext: AppContext,
) : FxNativeView(context, appContext) {
  override val shouldUseAndroidLayout: Boolean = true

  val onFxPhaseChange by EventDispatcher<FxPhaseChangeEvent>()

  private val intermediateContainer = FrameLayout(context).apply {
    layoutParams = FrameLayout.LayoutParams(
      FrameLayout.LayoutParams.MATCH_PARENT,
      FrameLayout.LayoutParams.MATCH_PARENT
    )
    clipChildren = false
    clipToPadding = false
  }

  private val animationDriver = FxAnimationDriver(intermediateContainer) {
    phaseCoordinator.handleDriverCompletion()
  }

  private val phaseCoordinator = FxPhaseCoordinator(this)
  private var pendingSequence: FxPhaseSequence? = null

  init {
    clipChildren = false
    clipToPadding = false
    super.addView(
      intermediateContainer,
      LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)
    )
  }

  // MARK: - Presentation lifecycle

  override fun pausePresentationLoop() {
    phaseCoordinator.pause()
    animationDriver.pause()
  }

  override fun resumePresentationLoop() {
    if (!hasWindowFocus()) return
    animationDriver.resume()
    phaseCoordinator.resume()
  }

  override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
    super.onWindowFocusChanged(hasWindowFocus)
    if (hasWindowFocus) {
      resumePresentationLoop()
    } else {
      pausePresentationLoop()
    }
  }

  // MARK: - Prop lifecycle

  fun setPhaseSequence(sequence: FxPhaseSequence?) {
    pendingSequence = sequence
  }

  override fun applyResolvedConfig() {
    super.applyResolvedConfig()
    phaseCoordinator.update(pendingSequence)
    if (!hasWindowFocus()) {
      pausePresentationLoop()
    }
  }

  // MARK: - Child routing

  override fun addView(child: View?) {
    if (child === intermediateContainer) {
      super.addView(child)
      return
    }
    intermediateContainer.addView(child)
  }

  override fun addView(child: View?, index: Int) {
    if (child === intermediateContainer) {
      super.addView(child, index)
      return
    }
    intermediateContainer.addView(child, index)
  }

  override fun addView(child: View?, params: android.view.ViewGroup.LayoutParams?) {
    if (child === intermediateContainer) {
      super.addView(child, params)
      return
    }
    intermediateContainer.addView(child, params)
  }

  override fun addView(child: View?, index: Int, params: android.view.ViewGroup.LayoutParams?) {
    if (child === intermediateContainer) {
      super.addView(child, index, params)
      return
    }
    intermediateContainer.addView(child, index, params)
  }

  override fun removeView(view: View?) {
    if (view === intermediateContainer) {
      super.removeView(view)
      return
    }
    intermediateContainer.removeView(view)
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    val width = View.MeasureSpec.getSize(widthMeasureSpec)
    val height = View.MeasureSpec.getSize(heightMeasureSpec)
    setMeasuredDimension(width, height)
    intermediateContainer.measure(
      View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
      View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY)
    )
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    intermediateContainer.layout(0, 0, right - left, bottom - top)
  }

  // MARK: - Coordinator interface

  fun animateContent(target: FxAnimationVector) {
    animationDriver.animateTo(target)
  }

  fun snapContent(target: FxAnimationVector) {
    animationDriver.snap(target)
  }

  fun cancelContentAnimation() {
    animationDriver.cancel()
  }

  fun shouldSuppressMotion(): Boolean = animationDriver.shouldSuppressMotion()

  fun dispatchPhaseChange(
    phase: String,
    index: Int,
    finished: Boolean,
    interrupted: Boolean,
    sequenceFinished: Boolean,
  ) {
    onFxPhaseChange(
      FxPhaseChangeEvent(
        phase = phase,
        index = index,
        finished = finished,
        interrupted = interrupted,
        sequenceFinished = sequenceFinished,
      )
    )
  }
}
