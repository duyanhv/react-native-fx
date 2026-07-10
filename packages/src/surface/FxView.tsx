import { type ReactElement, type ReactNode, useCallback, useEffect } from 'react';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import type { EffectId } from '../effects/effects';
import type { EffectStack } from '../effects/stack';
import {
  phaseSequenceValidationError,
  toPhaseSequenceWire,
  toStateMotionWire,
} from '../motion/builders';
import type { MotionSpec } from '../motion/types';
import { type FxPhaseChangeEvent, NativeFxPhaseView } from '../runtime/FxPhaseView';
import { type FxStateChangeEvent, NativeFxStateView } from '../runtime/FxStateView';
import { Fx } from './Fx';

/** The V1 state preset vocabulary — behavior-named, not UI-named. */
export type FxStatePreset = 'lift';

/** The completion back-channel payload. The native event prefix never leaks past JS. */
export type FxStateChange = {
  state: string;
  finished: boolean;
  interrupted: boolean;
};

/** One named target in an ordered native phase sequence. */
export type FxPhase = {
  phase: string;
  motion: MotionSpec;
};

/** A declarative phase clock restarted whenever `trigger` changes. */
export type FxPhaseSequence = {
  trigger: number;
  phases: readonly [FxPhase, FxPhase, ...FxPhase[]];
  repeats?: boolean;
};

/** A semantic phase boundary emitted after settle or supersession. */
export type FxPhaseChange = {
  phase: string;
  index: number;
  finished: boolean;
  interrupted: boolean;
  sequenceFinished: boolean;
};

type FxViewSharedProps = {
  /** Expert timing. V1 honors the platform-default spring. */
  transition?: { spring?: 'native' };
  /** An effect decoration rendered behind the content, moving with its presentation wrapper. */
  effect?: EffectId | EffectStack;
  /** Wrapper/placement style — the app owns placement, not fx. */
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

type FxViewStateProps = {
  /** The discrete mounted target. Native eases the content wrapper to its vector. */
  state: string;
  /** A platform-idiomatic state behavior bundle; fx resolves the whole shape + timing per OS. */
  preset?: FxStatePreset;
  /** An explicit per-state shape override — keyed by the same strings as `state`. */
  motion?: Record<string, MotionSpec>;
  /** Fires once when the transition settles or is cut short. */
  onStateChange?: (event: FxStateChange) => void;
  phase?: never;
  onPhaseChange?: never;
};

type FxViewPhaseProps = {
  /** An ordered native-owned phase clock. A changed trigger starts a new snapshotted run. */
  phase: FxPhaseSequence;
  /** Fires at settled and interrupted phase boundaries, never per frame. */
  onPhaseChange?: (event: FxPhaseChange) => void;
  state?: never;
  preset?: never;
  motion?: never;
  onStateChange?: never;
};

export type FxViewProps = FxViewSharedProps & (FxViewStateProps | FxViewPhaseProps);

/**
 * Wraps always-mounted content in one native-owned presentation layer. State mode retargets a
 * named mounted state; phase mode advances an ordered snapshot from native spring completions.
 * Both modes keep all frames native and return semantic boundaries only.
 */
export function FxView(props: FxViewProps): ReactElement {
  // `transition` is accepted for API stability; V1 honors the platform-default spring, and
  // richer spring/timing authoring lands with the device-tuned motion catalog.

  const stateChange = 'onStateChange' in props ? props.onStateChange : undefined;
  const phaseChange = 'onPhaseChange' in props ? props.onPhaseChange : undefined;
  const phase = 'phase' in props ? props.phase : undefined;
  const validationError = phase ? phaseSequenceValidationError(phase) : undefined;
  const phaseSequence = phase ? toPhaseSequenceWire(phase) : undefined;

  const handleStateChange = useCallback(
    (event: FxStateChangeEvent) => {
      stateChange?.(event.nativeEvent);
    },
    [stateChange]
  );

  const handlePhaseChange = useCallback(
    (event: FxPhaseChangeEvent) => {
      phaseChange?.(event.nativeEvent);
    },
    [phaseChange]
  );

  useEffect(() => {
    if (__DEV__ && validationError) {
      console.warn(`[react-native-fx] FxView phase rejected: ${validationError}.`);
    }
  }, [validationError]);

  const content = (
    <>
      {/* The wrapper makes decoration touch-transparent while first-child order keeps it behind content. */}
      {props.effect != null && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Fx effect={props.effect} style={StyleSheet.absoluteFill} />
        </View>
      )}
      {props.children}
    </>
  );

  if (phase) {
    return (
      <NativeFxPhaseView
        phaseSequence={phaseSequence}
        onFxPhaseChange={handlePhaseChange}
        style={props.style}
      >
        {content}
      </NativeFxPhaseView>
    );
  }

  const stateProps = props as FxViewSharedProps & FxViewStateProps;
  const { state, preset = 'lift', motion } = stateProps;

  return (
    <NativeFxStateView
      state={state}
      preset={preset}
      stateMotion={toStateMotionWire(motion)}
      onFxStateChange={handleStateChange}
      style={props.style}
    >
      {content}
    </NativeFxStateView>
  );
}
