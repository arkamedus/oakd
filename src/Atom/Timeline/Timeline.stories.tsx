import React, { useCallback, useEffect, useState } from "react";
import { Meta, StoryObj } from "@storybook/react";
import { useArgs } from "@storybook/preview-api";
import { expect, fn, userEvent } from "@storybook/test";
import Icon from "../../Icon/Icon";
import Col from "../../Layout/Column/Column";
import Row from "../../Layout/Row/Row";
import ContentRail from "../../Layout/ContentRail/ContentRail";
import Page from "../../Layout/Page/Page";
import ActionList, { ActionListItem } from "../ActionList/ActionList";
import Button, { ButtonGroup } from "../Button/Button";
import ColorField from "../ColorField/ColorField";
import { ColorValue } from "../ColorField/ColorField.types";
import VectorField from "../VectorField/VectorField";
import { VectorValue } from "../VectorField/VectorField.types";
import Input from "../Input/Input";
import Paragraph from "../Paragraph/Paragraph";
import Space from "../Space/Space";
import Timeline from "./Timeline";
import {
	TimelineKeyframe,
	TimelineMenuAction,
	TimelineProps,
	TimelineTrack,
} from "./Timeline.types";

function mapTracks(
	rows: TimelineProps["tracks"],
	change: (track: TimelineTrack) => TimelineTrack,
): TimelineProps["tracks"] {
	return rows.map((row) =>
		"tracks" in row
			? { ...row, tracks: mapTracks(row.tracks, change) }
			: change(row),
	);
}

function leafTracks(row: TimelineProps["tracks"][number]): TimelineTrack[] {
	return "tracks" in row ? row.tracks.flatMap(leafTracks) : [row];
}

type KeyValue = ColorValue | VectorValue;
type StoryKeyframe = TimelineKeyframe & { value?: KeyValue };

function keyframeFor(trackId: string, id: string, time: number): StoryKeyframe {
	const key = { id, time };
	switch (trackId) {
		case "pan":
			return { ...key, value: { x: time - 4, y: 2, z: 6 } };
		case "light-position":
			return { ...key, value: { x: 3, y: 5, z: time - 4 } };
		case "spin":
		case "tilt": {
			const angle = (time * Math.PI) / 8;
			const sine = Number(Math.sin(angle).toFixed(3));
			return {
				...key,
				value: {
					x: trackId === "tilt" ? sine : 0,
					y: trackId === "spin" ? sine : 0,
					z: 0,
					w: Number(Math.cos(angle).toFixed(3)),
				},
			};
		}
		case "size": {
			const scale = 1 + Math.max(0, Math.min(time, 8 - time)) / 10;
			return { ...key, value: { x: scale, y: scale, z: scale } };
		}
		case "finish":
			return {
				...key,
				value: { r: Math.min(1, time / 8), g: 0.5, b: 0.9, a: 1 },
			};
		case "light-color":
			return { ...key, value: { r: 1, g: 0.9, b: 0.7, a: 1 } };
		default:
			return key;
	}
}

function ValueField({
	track,
	keyframe,
	onChange,
}: {
	track: TimelineTrack;
	keyframe: StoryKeyframe;
	onChange: (value: KeyValue) => void;
}) {
	const { value } = keyframe;
	if (!value) return null;
	return (
		<Space direction="vertical" gap wide role="group" aria-label={track.label}>
			<Paragraph>
				<strong>{track.label}</strong>
			</Paragraph>
			{"r" in value ? (
				<ColorField
					alpha
					showHex={false}
					value={value}
					onChange={onChange}
					aria-label={track.label}
				/>
			) : (
				<VectorField
					wide
					dimensions={value.w === undefined ? 3 : 4}
					layout="toolbar"
					showActions={false}
					value={value}
					onChange={onChange}
				/>
			)}
		</Space>
	);
}

function track(
	id: string,
	label: string,
	icon: TimelineTrack["icon"],
	times: number[],
): TimelineTrack {
	return {
		id,
		label,
		icon,
		keyframes: times.map((time, index) => keyframeFor(id, String(index), time)),
	};
}

const tracks: TimelineProps["tracks"] = [
	{
		id: "camera",
		label: "Camera",
		icon: "VideoCamera",
		tracks: [
			track("pan", "Position", "Move", [0, 1.5, 4, 6, 8]),
			track("tilt", "Rotation", "Rotate", [0, 2.5, 4, 8]),
		],
	},
	{
		id: "model",
		label: "Product",
		icon: "Cube",
		active: true,
		tracks: [
			track("spin", "Rotation", "Rotate", [0, 1, 2, 3, 4, 5, 6, 7, 8]),
			track("size", "Scale", "Resize", [0, 1, 3.5, 5, 7.5, 8]),
			track("finish", "Color", "PaintPalette", [1, 3.5, 7.5]),
		],
	},
	{
		id: "light",
		label: "Key light",
		icon: "Sun",
		tracks: [
			track("light-position", "Position", "Move", [0, 2, 5.5, 8]),
			track("light-color", "Color", "PaintPalette", []),
		],
	},
];

const meta: Meta<typeof Timeline> = {
	title: "Design System/Atomic/Timeline",
	component: Timeline,
	args: {
		tracks,
		duration: 8,
		time: 2.5,
		zoom: 1,
		wide: true,
		fill: false,
		grow: false,
		pad: false,
	},
	argTypes: {
		duration: { control: { type: "number", min: 0.001, step: 0.5 } },
		time: { control: { type: "number", min: 0, step: 0.1 } },
		zoom: { control: { type: "range", min: 1, max: 4, step: 0.25 } },
		tracks: { control: "object" },
	},
	parameters: {
		controls: {
			include: [
				"duration",
				"playbackEnd",
				"showAddButton",
				"showMenuButton",
				"time",
				"zoom",
				"tracks",
				"wide",
				"fill",
				"grow",
				"pad",
			],
		},
	},
};
export default meta;
type Story = StoryObj<typeof Timeline>;

function Editor({
	args,
	update,
}: {
	args: Omit<TimelineProps, "ref">;
	update: (patch: Partial<TimelineProps>) => void;
}) {
	const [playback, setPlayback] = useState<number | null>(null);
	const playing = playback !== null;
	useEffect(() => {
		if (!playing) return;
		let previous = performance.now();
		let frame: number;
		const advance = (now: number) => {
			const delta = (now - previous) / 1000;
			previous = now;
			setPlayback((t) =>
				t === null ? null : (t + delta) % Math.max(0.001, args.duration),
			);
			frame = requestAnimationFrame(advance);
		};
		frame = requestAnimationFrame(advance);
		return () => cancelAnimationFrame(frame);
	}, [playing, args.duration]);

	const seek = useCallback(
		(time: number) => {
			args.onTimeChange?.(time);
			setPlayback(null);
			update({ time });
		},
		[args.onTimeChange, update],
	);
	const edit = (
		change: (track: TimelineTrack) => TimelineTrack,
		time?: number,
	) => {
		setPlayback(null);
		update({
			time: time ?? playback ?? args.time,
			tracks: mapTracks(args.tracks, change),
		});
	};
	const changeValue = (
		track: TimelineTrack,
		keyframe: TimelineKeyframe,
		value: KeyValue,
	) => {
		edit((item) => {
			if (item !== track) return item;
			return {
				...item,
				keyframes: item.keyframes.map((key) =>
					key === keyframe ? { ...key, value } : key,
				),
			};
		});
	};
	const add = (target: TimelineTrack, time: number) => {
		const key = keyframeFor(
			target.id,
			crypto.randomUUID(),
			Number(time.toFixed(3)),
		);
		edit(
			(item) =>
				item.id !== target.id || item.keyframes.some((k) => k.time === key.time)
					? item
					: {
							...item,
							keyframes: [...item.keyframes, key].sort(
								(a, b) => a.time - b.time,
							),
						},
			key.time,
		);
	};
	return (
		<Timeline
			{...args}
			time={playback ?? args.time}
			onTimeChange={seek}
			onZoomChange={(zoom) => {
				args.onZoomChange?.(zoom);
				update({ zoom });
			}}
			onRowClick={(context, event) => {
				args.onRowClick?.(context, event);
				const activate = (
					row: TimelineProps["tracks"][number],
				): TimelineProps["tracks"][number] => ({
					...row,
					active: row.id === context.row.id,
					...("tracks" in row ? { tracks: row.tracks.map(activate) } : {}),
				});
				update({ tracks: args.tracks.map(activate) });
			}}
			actions={
				<ButtonGroup>
					<Button
						size="small"
						icon={playing ? "Pause" : "Play"}
						aria-label={playing ? "Pause" : "Play"}
						onClick={() =>
							playback === null ? setPlayback(args.time ?? 0) : seek(playback)
						}
					/>
					<Button
						size="small"
						icon={<Icon name="ArrowAngle" size="small" rotation={180} />}
						aria-label="Restart"
						onClick={() => seek(0)}
					/>
				</ButtonGroup>
			}
			onAddKeyframe={(track, time) => {
				args.onAddKeyframe?.(track, time);
				add(track, time);
			}}
			renderTrackMenu={(row, time) => {
				const children = leafTracks(row);
				return (
					<ActionList role="menu" divided={false}>
						{"keyframes" in row && (
							<ActionListItem
								role="menuitem"
								title={
									<Paragraph>Add keyframe at {time.toFixed(3)}s</Paragraph>
								}
								leading={<Icon name="Plus" size="small" />}
								onClick={() => add(row, time)}
							/>
						)}
						<ActionListItem
							role="menuitem"
							title={<Paragraph>Clear all keyframes</Paragraph>}
							leading={<Icon name="Trash" size="small" />}
							disabled={!children.some((item) => item.keyframes.length)}
							onClick={() =>
								edit((item) =>
									children.includes(item) ? { ...item, keyframes: [] } : item,
								)
							}
						/>
					</ActionList>
				);
			}}
			renderKeyframeEditor={({ entries, time }) => {
				const changeTime = (next: number | null) => {
					if (next !== null && (!Number.isFinite(next) || next < 0)) return;
					edit(
						(item) => ({
							...item,
							keyframes: item.keyframes
								.flatMap((keyframe) => {
									if (
										!entries.some(
											(entry) =>
												entry.track === item && entry.keyframe === keyframe,
										)
									)
										return [keyframe];
									return next === null ? [] : [{ ...keyframe, time: next }];
								})
								.sort((a, b) => a.time - b.time),
						}),
						next ?? time,
					);
				};
				return (
					<ContentRail size="small" gutter={false} pad>
						<Space direction="vertical" gap wide>
							<Space gap wide align="center" noWrap>
								<Paragraph>Time (s)</Paragraph>
								<Input
									grow
									aria-label="Keyframe time"
									type="number"
									min={0}
									step={0.001}
									size="small"
									value={time}
									onChange={(event) => changeTime(event.target.valueAsNumber)}
								/>
								<Button
									size="small"
									variant="danger"
									icon="Trash"
									aria-label="Delete selected keyframes"
									onClick={() => changeTime(null)}
								/>
							</Space>
							{entries.map(({ track, keyframe }) => (
								<ValueField
									key={JSON.stringify([track.id, keyframe.id])}
									track={track}
									keyframe={keyframe}
									onChange={(value) => changeValue(track, keyframe, value)}
								/>
							))}
						</Space>
					</ContentRail>
				);
			}}
		/>
	);
}

export const Default: Story = {
	args: {
		onRowClick: fn(),
		onGroupToggle: fn(),
		onSelectionChange: fn(),
		onTimeChange: fn(),
		onZoomChange: fn(),
		showAddButton: true,
		showMenuButton: true,
		onAddKeyframe: fn(),
	},
	render: function Render(args) {
		const [, update] = useArgs<TimelineProps>();
		return <Editor args={args} update={update} />;
	},
};

export const ContextMenuActions: Story = {
	args: { showMenuButton: true },
	play: async ({ canvasElement }) => {
		const trigger = canvasElement.querySelector<HTMLElement>(
			'[aria-label^="Track actions:"]',
		);
		if (!trigger) return;
		await userEvent.click(trigger);
		try {
			const menu = document.getElementById(
				trigger.getAttribute("aria-controls")!,
			)!;
			const bounds = menu.getBoundingClientRect();
			await expect(bounds.left).toBeGreaterThanOrEqual(0);
			await expect(bounds.right).toBeLessThanOrEqual(window.innerWidth);
			await expect(menu.scrollWidth).toBe(menu.clientWidth);
		} finally {
			await userEvent.click(trigger);
		}
	},
	render: function Render(args) {
		const [, update] = useArgs<TimelineProps>();
		const [selectedMarker, setSelectedMarker] =
			useState<TimelineProps["selectedMarker"]>(null);
		const seek: TimelineMenuAction = {
			id: "seek",
			label: "Move playhead here",
			icon: "Clock",
			onSelect: ({ time }) => update({ time }),
		};
		const remove: TimelineMenuAction = {
			id: "remove",
			label: "Delete keyframe",
			icon: "Trash",
			disabled: ({ selection }) => !selection,
			onSelect: ({ selection }) => {
				if (!selection) return;
				const removeKeys = (item: TimelineTrack) => ({
					...item,
					keyframes: item.keyframes.filter(
						(key) =>
							!selection.entries.some(
								({ track, keyframe }) =>
									track.id === item.id && keyframe.id === key.id,
							),
					),
				});
				update({
					tracks: mapTracks(args.tracks, removeKeys),
				});
			},
		};
		const rows: TimelineProps["tracks"] = args.tracks.map((row) => {
			if (!("tracks" in row)) return row;
			return {
				...row,
				contextMenuActions: [
					seek,
					{
						id: "highlight",
						label: row.active ? "Remove highlight" : "Highlight group",
						icon: "Eye",
						onSelect: () =>
							update({
								tracks: args.tracks.map((item) =>
									item.id === row.id ? { ...item, active: !item.active } : item,
								),
							}),
					},
					{ ...remove, label: "Delete grouped keyframes" },
				],
			};
		});
		return (
			<Timeline
				{...args}
				tracks={rows}
				selectedMarker={selectedMarker}
				onSelectionChange={(marker) => {
					const entry = marker?.entries[0];
					setSelectedMarker(
						marker && entry
							? {
									rowId: marker.row.id,
									trackId: entry.track.id,
									keyframeId: entry.keyframe.id,
								}
							: null,
					);
				}}
				contextMenuActions={[seek, remove]}
				onTimeChange={(time) => update({ time })}
				onZoomChange={(zoom) => update({ zoom })}
			/>
		);
	},
};

export const Ungrouped: Story = {
	args: {
		tracks: [
			track("intro", "Intro", "Flag", [0, 1]),
			track("titles", "Titles", "Layers", [1, 2.5, 5, 6.5]),
			track("outro", "Outro", "Flag", [7, 8]),
		],
	},
	render: function Render(args) {
		const [, update] = useArgs<TimelineProps>();
		return (
			<Timeline
				{...args}
				onTimeChange={(time) => update({ time })}
				onZoomChange={(zoom) => update({ zoom })}
			/>
		);
	},
};

export const Fill: Story = {
	parameters: { layout: "fullscreen" },
	args: {
		fill: true,
		pad: true,
		tracks: [
			{
				id: "audio",
				label: "Audio",
				tracks: [
					{
						id: "voice",
						label: "Voiceover",
						icon: "Microphone",
						tracks: [
							track("level", "Gain", "Sound", [0, 1, 4, 7, 8]),
							track("balance", "Pan", "Sliders", [0, 4, 8]),
						],
					},
					{
						id: "ambience",
						label: "Ambience",
						icon: "Headphones",
						tracks: [track("fade", "Fade", "Sliders", [0, 2, 6, 8])],
					},
				],
			},
		],
	},
	render: function Render(args) {
		const [, update] = useArgs<TimelineProps>();
		return (
			<Page fixed>
				<Row fill>
					<Col>
						<Timeline
							{...args}
							onTimeChange={(time) => update({ time })}
							onZoomChange={(zoom) => update({ zoom })}
						/>
					</Col>
				</Row>
			</Page>
		);
	},
};

export const Scrollable: Story = {
	parameters: { layout: "fullscreen" },
	play: async ({ canvasElement }) => {
		const viewport = canvasElement.querySelector<HTMLElement>(
			".oakd-timeline__viewport",
		)!;
		const ruler = viewport.querySelector(".oakd-timeline__ruler")!;
		const footer = canvasElement.querySelector(".oakd-timeline__footer")!;
		const top = (element: Element) => element.getBoundingClientRect().top;
		const before = [top(ruler), top(footer), viewport.scrollLeft];
		await expect(viewport).toHaveClass("oakd-scroll-area--scrollbar-hidden");
		await expect(
			canvasElement.querySelectorAll('[role="scrollbar"]'),
		).toHaveLength(
			Number(viewport.scrollWidth > viewport.clientWidth) +
				Number(viewport.scrollHeight > viewport.clientHeight),
		);
		await expect(
			canvasElement.querySelectorAll('input[type="range"]'),
		).toHaveLength(1);
		await expect(getComputedStyle(viewport).overscrollBehaviorY).toBe("none");
		const previous = viewport.scrollTop;
		viewport.scrollTop = viewport.scrollHeight;
		try {
			await expect([top(ruler), top(footer), viewport.scrollLeft]).toEqual(
				before,
			);
		} finally {
			viewport.scrollTop = previous;
		}
	},
	args: {
		grow: true,
		zoom: 2,
		tracks: Array.from({ length: 32 }, (_, i) =>
			track(String(i), `Layer ${i + 1}`, "Layers", [0, (i % 7) + 1, 8]),
		),
	},
	render: function Render(args) {
		const [, update] = useArgs<TimelineProps>();
		return (
			<Page fixed>
				<Timeline
					{...args}
					onTimeChange={(time) => update({ time })}
					onZoomChange={(zoom) => update({ zoom })}
				/>
			</Page>
		);
	},
};

export const DurationBlocks: Story = {
	play: async ({ canvasElement }) => {
		const blocks = canvasElement.querySelectorAll<HTMLElement>(
			".oakd-timeline__block[title]",
		);
		for (const block of Array.from(blocks)) {
			const label = block.querySelector(".oakd.paragraph")!;
			const minWidth = parseFloat(getComputedStyle(block).fontSize) * 3;
			if (block.clientWidth < minWidth - 1) {
				await expect(label).not.toBeVisible();
				await expect(block.getAttribute("aria-label")).toContain(block.title);
			} else if (block.clientWidth > minWidth + 1) {
				await expect(label).toBeVisible();
			}
		}
	},
	args: {
		// Leave room to Control-drag either edge of Interview to the playhead.
		time: 5.5,
		duration: 12,
		playbackEnd: 6.5,
		tracks: [
			{
				id: "audio",
				label: "Audio",
				tracks: [
					{
						id: "voice",
						label: "Voiceover",
						allowBlockOverlap: false,
						keyframes: [
							{
								id: "intro",
								time: 0,
								duration: 2,
								label: "Intro",
								draggable: false,
							},
							{
								id: "interview",
								time: 3,
								duration: 5,
								label: "Interview",
								resizable: true,
							},
							{ id: "outro", time: 10.5, duration: 1, label: "Outro" },
							{ id: "cue", time: 9 },
						],
					},
					{
						id: "effects",
						label: "Effects",
						keyframes: [
							{
								id: "a",
								time: 2,
								duration: 0.5,
								label: "Transition sound effect",
								resizable: true,
							},
							{ id: "b", time: 6, duration: 1 },
						],
					},
				],
			},
			track("cues", "Cues", "Flag", [0, 2, 3, 8]),
			track("titles", "Titles", "Layers", []),
		],
	},
	render: function Render(args) {
		const [, update] = useArgs<TimelineProps>();
		const [preview, setPreview] =
			useState<Parameters<NonNullable<TimelineProps["onKeyframePreview"]>>[0]>(
				null,
			);
		const [alternate, setAlternate] = useState(false);
		return (
			<Timeline
				{...args}
				renderBlock={({ entries }) => {
					const { keyframe } = entries[0];
					if (keyframe.id !== "interview") return;
					return (
						<Space
							wide
							fill
							align="center"
							onDoubleClick={() => setAlternate((value) => !value)}
						>
							<Paragraph>
								<small>
									{keyframe.label} · Take {alternate ? "B" : "A"}
								</small>
							</Paragraph>
						</Space>
					);
				}}
				actions={
					preview && (
						<Paragraph aria-label="Drag timing">
							<small>
								{preview.time.toFixed(2)}s
								{preview.duration !== undefined &&
									` · ${preview.duration.toFixed(2)}s`}
							</small>
						</Paragraph>
					)
				}
				onKeyframePreview={setPreview}
				onKeyframeChange={({ entries }, time, duration) => {
					const edit = (track: TimelineTrack) => ({
						...track,
						keyframes: track.keyframes.map((key) =>
							entries.some(
								(entry) =>
									entry.track.id === track.id && entry.keyframe.id === key.id,
							)
								? { ...key, time, duration: duration ?? key.duration }
								: key,
						),
					});
					update({
						tracks: mapTracks(args.tracks, edit),
					});
				}}
				onTimeChange={(time) => update({ time })}
				onZoomChange={(zoom) => update({ zoom })}
			/>
		);
	},
};
