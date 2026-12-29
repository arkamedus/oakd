import {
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
	const rows = tracks.flatMap((row) => {
		const group = "tracks" in row ? row : undefined;
		const children = "tracks" in row ? row.tracks : [row];
		count += children.length;
		return [
			{ row, parent: undefined, markers: markers(row, children) },
			...(group
				? children.map((track) => ({
						row: track,
						parent: group,
						markers: markers(track, [track]),
					}))
				: []),
		];
	});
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
