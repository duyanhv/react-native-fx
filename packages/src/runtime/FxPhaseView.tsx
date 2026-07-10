import { requireNativeView } from 'expo';
import type { ComponentType, ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

import type { PhaseSequenceWire } from '../motion/builders';

/** The payload that arrives on the native `onFxPhaseChange` event. */
export type FxPhaseChangeEvent = {
  nativeEvent: {
    phase: string;
    index: number;
    finished: boolean;
    interrupted: boolean;
    sequenceFinished: boolean;
  };
};

/** Props the private native phase-sequence host accepts. */
export type NativeFxPhaseProps = {
  phaseSequence?: PhaseSequenceWire;
  onFxPhaseChange?: (event: FxPhaseChangeEvent) => void;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

export const NativeFxPhaseView = requireNativeView<NativeFxPhaseProps>(
  'ReactNativeFx',
  'FxPhaseView'
) as ComponentType<NativeFxPhaseProps>;
