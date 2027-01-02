import {
	TimelineGroup,
	TimelineKeyframe,
	TimelineProps,
	TimelineSelection,
	TimelineTrack,
} from "./Timeline.types";

export function blockDuration({ time, duration = 0 }: TimelineKeyframe) {
	return duration > 0 && Number.isFinite(time + duration) ? duration : 0;
}

export function buildTimeline(tracks: TimelineProps["tracks"]) {
	let end = 0;
	let count = 0;
	function markers(
		row: TimelineSelection["row"],
		children: readonly TimelineTrack[],
	) {
		const byTime = new Map<number, TimelineSelection>();
		const blocks: TimelineSelection[] = [];
		for (const track of children) {
			for (const keyframe of track.keyframes) {
				const { time } = keyframe;
				if (!Number.isFinite(time) || time < 0) continue;
				const duration = blockDuration(keyframe);
				end = Math.max(end, time + duration);
				// Keep a cue snapped to a protected block independently draggable.
				// Group rows still summarize everything at the same instant.
				if (duration && row === track && track.allowBlockOverlap === false) {
					blocks.push({ row, time, entries: [{ track, keyframe }] });
					continue;
				}
				const marker: TimelineSelection = byTime.get(time) ?? {
					row,
					time,
					entries: [],
				};
				marker.entries.push({ track, keyframe });
				byTime.set(time, marker);
			}
		}
		return blocks
			.concat(Array.from(byTime.values()))
			.sort((a, b) => a.time - b.time);
	}
	const rows: {
		row: TimelineTrack | TimelineGroup;
		ancestors: TimelineGroup[];
		markers: TimelineSelection[];
	}[] = [];
	function visit(
		row: TimelineTrack | TimelineGroup,
		ancestors: TimelineGroup[],
	): TimelineTrack[] {
		const entry = { row, ancestors, markers: [] as TimelineSelection[] };
		rows.push(entry);
		if ("tracks" in row) {
			const path = [...ancestors, row];
			const leaves = row.tracks.flatMap((child) => visit(child, path));
			entry.markers = markers(row, leaves);
			return leaves;
		}
		count++;
		entry.markers = markers(row, [row]);
		return [row];
	}
	for (const row of tracks) visit(row, []);
	return { rows, count, end };
}

// Keep ruler divisions at readable 1, 2, or 5 multiples as the lane resizes.
export function rulerTicks(duration: number, width: number) {
	const target = duration / Math.max(1, width / 100);
	const unit = 10 ** Math.floor(Math.log10(target));
	const step = ([1, 2, 5].find((n) => n * unit >= target) ?? 10) * unit;
	const ticks = [0];
	for (let i = 1; i * step < duration; i++) {
		if ((1 - (i * step) / duration) * width < 100) break;
		ticks.push(i * step);
	}
	return [...ticks, duration];
}
