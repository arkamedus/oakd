import React, {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { TimelineProps, TimelineSelection } from "./Timeline.types";
import { blockDuration } from "./timelineModel";

const SNAP_PIXELS = 10;

interface Preview {
	selection: TimelineSelection;
	time: number;
	duration?: number;
	end: number;
}

interface Gesture {
	selection: TimelineSelection;
	pointer: number;
	origin: number;
	pixels: number;
	secondsPerPixel: number;
	edge?: string;
	length: number;
	blockEdges: number[];
	ranges: Range[];
	preview?: Preview;
}

export function previewsMarker(preview: Preview, marker: TimelineSelection) {
	return marker.entries.every(({ track, keyframe }) =>
		preview.selection.entries.some(
			(entry) =>
				track.id === entry.track.id && keyframe.id === entry.keyframe.id,
		),
	);
}

interface Range {
	min: number;
	max: number;
}

// Compute once per gesture. For a body drag, each neighbor rules out an
// open interval of start times, leaving its two touching positions legal.
// A group must fit in all of its child tracks at the same time.
function dragLimits(
	selection: TimelineSelection,
	edge: string | undefined,
	length: number,
) {
	const { time, entries } = selection;
	const minimum = Math.min(length, 0.001);
	let min = edge === "end" ? time + minimum : 0;
	let max = edge === "start" ? time + length - minimum : Infinity;
	const blocked: Range[] = [];
	const blockEdges = new Set<number>();
	for (const { track, keyframe } of entries) {
		const moving = blockDuration(keyframe);
		for (const key of track.keyframes) {
			const duration = blockDuration(key);
			if (!duration || key.time < 0 || key.id === keyframe.id) continue;
			if (
				key.time === time &&
				("tracks" in selection.row || track.allowBlockOverlap !== false)
			)
				continue;
			const end = key.time + duration;
			blockEdges.add(key.time);
			blockEdges.add(end);
			if (track.allowBlockOverlap !== false || !moving) continue;
			if (!edge) blocked.push({ min: key.time - moving, max: end });
			else if (edge === "start" && key.time < time) min = Math.max(min, end);
			else if (edge === "end" && key.time > time) max = Math.min(max, key.time);
		}
	}
	const ranges: Range[] = [];
	for (const interval of blocked.sort((a, b) => a.min - b.min)) {
		if (interval.min >= min) ranges.push({ min, max: interval.min });
		min = Math.max(min, interval.max);
	}
	if (min <= max) ranges.push({ min, max });
	return { blockEdges: Array.from(blockEdges), ranges };
}

function dragPreview(start: Gesture, playhead: number, snap: boolean): Preview {
	const { selection, edge, length, secondsPerPixel, ranges } = start;
	const original = selection.time;
	const end = original + length;
	const origin = edge === "end" ? end : original;
	const pointer = origin + start.pixels * secondsPerPixel;
	let position = origin;
	let distance = Infinity;
	for (const { min, max } of ranges) {
		const candidate = Math.max(min, Math.min(max, pointer));
		if (Math.abs(candidate - pointer) < distance) {
			position = candidate;
			distance = Math.abs(candidate - pointer);
		}
	}

	if (snap) {
		const radius = SNAP_PIXELS * secondsPerPixel;
		let best = Infinity;
		const consider = (candidate: number) => {
			const gap = Math.abs(candidate - pointer);
			if (gap > radius || gap >= best) return;
			if (!ranges.some(({ min, max }) => candidate >= min && candidate <= max))
				return;
			position = candidate;
			best = gap;
		};
		// Only a block body can align either edge. Group summaries are points.
		const body = !edge && length && "keyframes" in selection.row;
		for (const target of [playhead, ...start.blockEdges]) {
			consider(target);
			if (body) consider(target - length);
		}
	}

	const time = edge === "end" ? original : position;
	const duration =
		edge === "start"
			? end - position
			: edge === "end"
				? position - original
				: undefined;
	return { selection, time, duration, end: time + (duration ?? length) };
}

export default function useMarkerDrag(
	span: number,
	time: number,
	commit: TimelineProps["onKeyframeChange"],
	onPreview: TimelineProps["onKeyframePreview"],
) {
	const gesture = useRef<Gesture>();
	const playhead = useRef(time);
	playhead.current = Math.max(0, Math.min(span, time));
	const suppressClick = useRef(false);
	const [preview, setPreview] = useState<Preview>();
	const publish = useCallback(
		(value?: Preview) => {
			setPreview(value);
			onPreview?.(
				value
					? {
							selection: value.selection,
							time: value.time,
							duration: value.duration,
						}
					: null,
			);
		},
		[onPreview],
	);

	useEffect(() => {
		if (!commit) return;
		const onKey = (event: KeyboardEvent) => {
			const start = gesture.current;
			if (!start || event.repeat) return;
			if (event.key === "Escape" && event.type === "keydown") {
				event.stopPropagation();
				gesture.current = undefined;
				if (start.preview) publish(undefined);
			} else if (event.key === "Control" && start.preview) {
				start.preview = dragPreview(
					start,
					playhead.current,
					event.type === "keydown",
				);
				publish(start.preview);
			}
		};
		window.addEventListener("keydown", onKey, true);
		window.addEventListener("keyup", onKey, true);
		return () => {
			window.removeEventListener("keydown", onKey, true);
			window.removeEventListener("keyup", onKey, true);
		};
	}, [commit, publish]);

	const handlers = useMemo(() => {
		if (!commit) return;
		return (selection: TimelineSelection) => {
			if (
				selection.entries.some(({ keyframe }) => keyframe.draggable === false)
			)
				return;
			const finish = (event: React.PointerEvent<HTMLButtonElement>) => {
				const start = gesture.current;
				if (!start || start.pointer !== event.pointerId) return;
				gesture.current = undefined;
				if (start.preview) publish(undefined);
				if (event.type !== "pointerup" || !start.preview) return;
				const { time, duration } = start.preview;
				if (duration !== undefined) {
					if (duration !== start.length)
						commit(start.selection, time, duration);
				} else if (time !== start.selection.time) commit(start.selection, time);
			};
			return {
				onPointerDown(event: React.PointerEvent<HTMLButtonElement>) {
					if (event.button !== 0 || gesture.current) return;
					suppressClick.current = false;
					const button = event.currentTarget;
					const width = button.parentElement!.getBoundingClientRect().width;
					if (!width) return;
					const target = event.target as HTMLElement;
					// Capture retargets clicks too. Keep double clicks on the
					// rendered child while its drag events bubble to the button.
					const capture = target.closest(".oakd-timeline__block-content")
						? target
						: button;
					capture.setPointerCapture(event.pointerId);
					const edge = target.dataset.timelineEdge;
					const length = Math.max(
						...selection.entries.map(({ keyframe }) => blockDuration(keyframe)),
					);
					gesture.current = {
						pointer: event.pointerId,
						origin: event.clientX,
						pixels: 0,
						selection,
						edge,
						length,
						...dragLimits(selection, edge, length),
						// Freeze the scale even as the drag extends the ruler.
						secondsPerPixel: span / width,
					};
				},
				onPointerMove(event: React.PointerEvent<HTMLButtonElement>) {
					const start = gesture.current;
					if (!start || start.pointer !== event.pointerId) return;
					event.stopPropagation();
					const pixels = event.clientX - start.origin;
					if (!start.preview && Math.abs(pixels) <= 4) return;
					suppressClick.current = true;
					start.pixels = pixels;
					start.preview = dragPreview(start, playhead.current, event.ctrlKey);
					publish(start.preview);
				},
				onPointerUp: finish,
				onPointerCancel: finish,
				onLostPointerCapture: finish,
				onClickCapture(event: React.MouseEvent<HTMLButtonElement>) {
					if (event.detail && suppressClick.current) event.stopPropagation();
					suppressClick.current = false;
				},
			};
		};
	}, [commit, span, publish]);

	return useMemo(() => ({ handlers, preview }), [handlers, preview]);
}
