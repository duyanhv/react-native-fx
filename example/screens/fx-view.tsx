import { useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FxView, fx, type FxPhaseChange, type FxStateChange } from "react-native-fx";
import { useTheme } from "../components/theme";

type LogLine = { id: number; text: string };

/**
 * FxView device harness — state and phase motion, effect decoration, and touch-through.
 *
 * The state rows compare effect decoration against the plain wrapper. The phase row exercises an
 * ordered one-shot, interruption, and native repeat. Separate tap counters prove touch passes
 * through every wrapper.
 *
 * Native change ⇒ REBUILD before running; reload is insufficient for new native views.
 */
export function FxViewScreen() {
	const { palette } = useTheme();
	const insets = useSafeAreaInsets();
	const [selected, setSelected] = useState(false);
	const [tapCountA, setTapCountA] = useState(0);
	const [tapCountB, setTapCountB] = useState(0);
	const [tapCountC, setTapCountC] = useState(0);
	const [phaseTrigger, setPhaseTrigger] = useState(0);
	const [phaseRepeats, setPhaseRepeats] = useState(false);
	const [log, setLog] = useState<LogLine[]>([]);

	const nextLogId = useRef(0);
	const glowEffect = useMemo(() => fx.effect.glow(), []);

	function record(event: FxStateChange) {
		const id = nextLogId.current++;
		const text = `state=${event.state} finished=${event.finished} interrupted=${event.interrupted}`;
		setLog((lines) => [...lines, { id, text }].slice(-10));
	}

	function recordPhase(event: FxPhaseChange) {
		const id = nextLogId.current++;
		const text = `phase=${event.phase}[${event.index}] finished=${event.finished} interrupted=${event.interrupted} sequence=${event.sequenceFinished}`;
		setLog((lines) => [...lines, { id, text }].slice(-10));
	}

	const cardStyle = [styles.card, { backgroundColor: palette.surfaceActive }];
	const labelStyle = { color: palette.textMuted, fontSize: 11 };

	return (
		<ScrollView
			contentInsetAdjustmentBehavior="automatic"
			style={{ flex: 1, backgroundColor: palette.background }}
			contentContainerStyle={[styles.root, { paddingTop: insets.top + 44 }]}
		>
			<Text style={{ color: palette.textMuted, fontSize: 13 }}>
				U12-002 · FxView effect prop — behind-content decoration
			</Text>

			<Pressable
				onPress={() => setSelected((s) => !s)}
				style={[styles.button, { backgroundColor: palette.surfaceActive }]}
			>
				<Text style={{ color: palette.text, fontWeight: "600" }}>
					{selected ? "Deselect" : "Select"}
				</Text>
			</Pressable>

			<Text style={labelStyle}>with effect (glow)</Text>
			<View style={styles.stage}>
				<FxView
					preset="lift"
					state={selected ? "selected" : "idle"}
					onStateChange={record}
					effect={glowEffect}
					style={styles.viewWrapper}
				>
					<Pressable onPress={() => setTapCountA((c) => c + 1)} style={cardStyle}>
						<Text style={{ color: palette.text, fontWeight: "600" }}>
							{selected ? "Selected" : "Idle"}
						</Text>
						<Text style={{ color: palette.textMuted, fontSize: 12 }}>
							taps: {tapCountA}
						</Text>
					</Pressable>
				</FxView>
			</View>

			<Text style={[labelStyle, { marginTop: 8 }]}>
				U12-001 · no effect (regression)
			</Text>
			<View style={styles.stage}>
				<FxView
					preset="lift"
					state={selected ? "selected" : "idle"}
					onStateChange={record}
					style={styles.viewWrapper}
				>
					<Pressable onPress={() => setTapCountB((c) => c + 1)} style={cardStyle}>
						<Text style={{ color: palette.text, fontWeight: "600" }}>
							{selected ? "Selected" : "Idle"}
						</Text>
						<Text style={{ color: palette.textMuted, fontSize: 12 }}>
							taps: {tapCountB}
						</Text>
					</Pressable>
				</FxView>
			</View>

			<Text style={[labelStyle, { marginTop: 8 }]}>DEF-022 · clock.phase native chain</Text>
			<View style={styles.buttonRow}>
				<Pressable
					onPress={() => setPhaseTrigger((value) => value + 1)}
					style={[styles.button, { backgroundColor: palette.surfaceActive }]}
				>
					<Text style={{ color: palette.text, fontWeight: "600" }}>Run / interrupt</Text>
				</Pressable>
				<Pressable
					onPress={() => {
						setPhaseRepeats((value) => !value);
						setPhaseTrigger((value) => value + 1);
					}}
					style={[styles.button, { backgroundColor: palette.surfaceActive }]}
				>
					<Text style={{ color: palette.text, fontWeight: "600" }}>
						{phaseRepeats ? "Stop repeat" : "Start repeat"}
					</Text>
				</Pressable>
			</View>
			<View style={styles.stage}>
				<FxView
					phase={{
						trigger: phaseTrigger,
						repeats: phaseRepeats,
						phases: [
							{ phase: "rest", motion: fx.motion.identity() },
							{ phase: "lift", motion: { scale: 1.05, translateY: -10, rotate: -2 } },
							{ phase: "overshoot", motion: { scale: 0.98, translateY: 2, rotate: 1 } },
							{ phase: "settle", motion: fx.motion.identity() },
						],
					}}
					onPhaseChange={recordPhase}
					style={styles.viewWrapper}
				>
					<Pressable onPress={() => setTapCountC((count) => count + 1)} style={cardStyle}>
						<Text style={{ color: palette.text, fontWeight: "600" }}>Native phase chain</Text>
						<Text style={{ color: palette.textMuted, fontSize: 12 }}>
							taps: {tapCountC} · trigger: {phaseTrigger}
						</Text>
					</Pressable>
				</FxView>
			</View>

			<View style={styles.logBox}>
				<Text style={{ color: palette.textMuted, fontSize: 12 }}>
					onStateChange / onPhaseChange
				</Text>
				{log.map((line) => (
					<Text key={line.id} style={{ color: palette.text, fontSize: 12 }}>
						{line.text}
					</Text>
				))}
			</View>
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	root: { padding: 16, gap: 12 },
	button: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8, alignSelf: "flex-start" },
	buttonRow: { flexDirection: "row", gap: 8 },
	stage: { height: 140, justifyContent: "center", alignItems: "center" },
	viewWrapper: { width: 240 },
	card: {
		height: 120,
		borderRadius: 12,
		alignItems: "center",
		justifyContent: "center",
		gap: 4,
	},
	logBox: { gap: 2, marginTop: 8 },
});
