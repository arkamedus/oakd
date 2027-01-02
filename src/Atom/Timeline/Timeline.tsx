import React, {
	forwardRef,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import Icon from "../../Icon/Icon";
import Content from "../../Layout/Content/Content";
import ScrollArea from "../../Layout/ScrollArea/ScrollArea";
import type { ScrollAreaHandle } from "../../Layout/ScrollArea/ScrollArea.types";
import TimelineScrollbars from "./TimelineScrollbars";
import TimelineEditor from "./TimelineEditor";
import ActionList, { ActionListItem } from "../ActionList/ActionList";
import Button from "../Button/Button";
import Card from "../Card/Card";
import ContextMenu from "../ContextMenu/ContextMenu";
import Dropdown from "../Dropdown/Dropdown";
import Paragraph from "../Paragraph/Paragraph";
import Pill from "../Pill/Pill";
import RangeInput from "../RangeInput/RangeInput";
import Space from "../Space/Space";
import {
	TimelineGroup,
	TimelineMenuContext,
	TimelineProps,
	TimelineRowContext,
	TimelineSelection,
} from "./Timeline.types";
import { blockDuration, buildTimeline, rulerTicks } from "./timelineModel";
import useMarkerDrag, { previewsMarker } from "./useMarkerDrag";
import "./Timeline.css";

const percent = (time: number, span: number) => `${(time / span) * 100}%`;

const clamp = (value: number, min: number, max: number) =>
	Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;

function markerId({ row, entries }: TimelineSelection) {
	const { track, keyframe } = entries[0];
	return JSON.stringify([row.id, track.id, keyframe.id]);
}

function pointerTime(lane: Element, clientX: number, duration: number) {
	const bounds = lane
		.querySelector(".oakd-timeline__inset")!
		.getBoundingClientRect();
	return clamp((clientX - bounds.left) / bounds.width, 0, 1) * duration;
}

// A clock update only needs to move the playhead, even on dense tracks.
const Markers = React.memo(function Markers({
	name,
	markers,
	selection,
	onSelect,
	anchor,
	editable,
	renderBlock,
	gridLines,
	drag,
	span,
	empty,
}: {
	name: string;
	markers: TimelineSelection[];
	selection: TimelineSelection | null;
	onSelect: (marker: TimelineSelection | null) => void;
	anchor: React.RefObject<HTMLButtonElement>;
	editable: boolean;
	renderBlock: TimelineProps["renderBlock"];
	gridLines: React.ReactNode;
	drag: ReturnType<typeof useMarkerDrag>;
	span: number;
	empty: boolean;
}) {
	return (
		<Content className="oakd-timeline__inset">
			{gridLines}
			{markers.map((marker, index) => {
				const open = selection === marker;
				const gesture = drag.handlers?.(marker);
				const preview =
					drag.preview && previewsMarker(drag.preview, marker)
						? drag.preview
						: undefined;
				const time = preview?.time ?? marker.time;
				const left = percent(time, span);
				const duration =
					"tracks" in marker.row
						? 0
						: (preview?.duration ??
							marker.entries.reduce(
								(max, { keyframe }) => Math.max(max, blockDuration(keyframe)),
								0,
							));
				const text = duration
					? marker.entries
							.map(({ keyframe }) => keyframe.label)
							.filter(Boolean)
							.join(", ")
					: "";
				const content = duration ? renderBlock?.(marker) : undefined;
				const start = time.toFixed(3);
				const resize =
					gesture &&
					duration > 0 &&
					marker.entries.length === 1 &&
					marker.entries[0].keyframe.resizable;
				return (
					<Button
						key={markerId(marker)}
						{...gesture}
						data-timeline-draggable={gesture ? true : undefined}
						data-timeline-dragging={preview ? true : undefined}
						style={{
							left,
							width: duration ? percent(duration, span) : undefined,
						}}
						className={duration ? "oakd-timeline__block" : "oakd-timeline__key"}
						size={duration ? "small" : "default"}
						variant={duration && open ? "active" : "default"}
						title={text || undefined}
						data-timeline-marker={index}
						aria-label={
							duration
								? `${name}, ${text || "block"}, ${start} to ${(time + duration).toFixed(3)} seconds`
								: `${name}, key at ${start} seconds`
						}
						aria-pressed={open}
						ref={open ? anchor : undefined}
						aria-haspopup={editable ? "dialog" : undefined}
						aria-expanded={editable ? open : undefined}
						onClick={() => onSelect(open ? null : marker)}
					>
						{content != null ? (
							<Space
								wide
								fill
								align="center"
								className="oakd-timeline__block-content"
							>
								{content}
							</Space>
						) : (
							text && (
								<Paragraph>
									<small>{text}</small>
								</Paragraph>
							)
						)}
						{resize && (
							<>
								<span aria-hidden data-timeline-edge="start" />
								<span aria-hidden data-timeline-edge="end" />
							</>
						)}
					</Button>
				);
			})}
			{empty && (
				<Paragraph className="oakd-timeline__empty">
					<small>No keys</small>
				</Paragraph>
			)}
		</Content>
	);
});

// ContextMenu already supplies the menu role. Dropdown only supplies a surface.
function TrackMenu({
	actions,
	render,
	context,
	dropdown,
}: {
	actions: TimelineProps["contextMenuActions"];
	render: TimelineProps["renderTrackMenu"];
	context: TimelineMenuContext;
	dropdown?: boolean;
}) {
	return (
		<>
			{render?.(context.row, context.time, context)}
			{!!actions?.length && (
				<ActionList role={dropdown ? "menu" : "presentation"} divided={false}>
					{actions.map((action) => (
						<ActionListItem
							key={action.id}
							role="menuitem"
							title={<Paragraph>{action.label}</Paragraph>}
							leading={action.icon && <Icon name={action.icon} size="small" />}
							disabled={
								typeof action.disabled === "function"
									? action.disabled(context)
									: action.disabled
							}
							onClick={(event) => {
								// Both menu surfaces dismiss on click, including keyboard activation.
								if (event.type === "keydown") event.currentTarget.click();
								else action.onSelect(context);
							}}
						/>
					))}
				</ActionList>
			)}
		</>
	);
}

const Timeline = forwardRef<HTMLDivElement, TimelineProps>(function Timeline(
	{
		tracks,
		duration,
		playbackEnd,
		time,
		onTimeChange,
		zoom,
		onZoomChange,
		onRowClick,
		onGroupToggle,
		selectedMarker,
		onSelectionChange,
		onKeyframeChange,
		onKeyframePreview,
		onAddKeyframe,
		showAddButton = false,
		showMenuButton = false,
		renderBlock,
		renderKeyframeEditor,
		renderTrackMenu,
		contextMenuActions,
		actions,
		className,
		wide = true,
		fill,
		grow,
		...rest
	},
	ref,
) {
	const [position, setPosition] = useState(0);
	const [scale, setScale] = useState(1);
	const [collapsed, setCollapsed] = useState(new Set<string>());
	const [selected, setSelected] = useState<string | null>(null);
	const [menu, setMenu] = useState<string | null>(null);
	const [menuContext, setMenuContext] = useState<TimelineMenuContext>();
	const anchor = useRef<HTMLButtonElement>(null);
	const viewport = useRef<ScrollAreaHandle>(null);
	const viewportId = React.useId();
	const ruler = useRef<HTMLDivElement>(null);
	const scrubStart = useRef(0);
	const dragged = useRef(false);
	const [width, setWidth] = useState(400);
	useLayoutEffect(() => {
		const element = ruler.current!;
		const measure = () => setWidth(element.clientWidth);
		measure();
		if (typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, []);

	const { rows, count, end } = useMemo(() => buildTimeline(tracks), [tracks]);
	const extent = Math.max(0.001, Number.isFinite(duration) ? duration : 0, end);
	const drag = useMarkerDrag(
		extent,
		time ?? position,
		onKeyframeChange,
		onKeyframePreview,
	);
	const span = Math.max(extent, drag.preview?.end ?? 0);
	const current = clamp(time ?? position, 0, span);
	const magnification = clamp(zoom ?? scale, 1, 4);
	const ticks = useMemo(() => rulerTicks(span, width), [span, width]);
	const tail = useMemo(
		() =>
			playbackEnd !== undefined &&
			playbackEnd >= 0 &&
			playbackEnd < span && (
				<span
					className="oakd-timeline__tail"
					aria-hidden
					style={{ left: percent(playbackEnd, span) }}
				/>
			),
		[playbackEnd, span],
	);

	const gridLines = useMemo(
		() => (
			<>
				{ticks.map((tick) => (
					<Content
						key={tick}
						aria-hidden
						className="oakd-timeline__line"
						style={{ left: percent(tick, span) }}
					/>
				))}
				{tail}
			</>
		),
		[ticks, span, tail],
	);

	const controlledSelection = selectedMarker !== undefined;
	const selection = useMemo(() => {
		if (selectedMarker !== undefined) {
			if (!selectedMarker) return null;
			const { rowId, trackId, keyframeId } = selectedMarker;
			const row = rows.find(({ row }) => row.id === rowId);
			return (
				row?.markers.find(({ entries }) =>
					entries.some(
						({ track, keyframe }) =>
							track.id === trackId && keyframe.id === keyframeId,
					),
				) ?? null
			);
		}
		if (!selected) return null;
		for (const { markers } of rows) {
			const match = markers.find((marker) => markerId(marker) === selected);
			if (match) return match;
		}
		return null;
	}, [rows, selected, selectedMarker]);
	useEffect(() => {
		if (!controlledSelection && selected && !selection) {
			setSelected(null);
			onSelectionChange?.(null);
		}
	}, [controlledSelection, selected, selection, onSelectionChange]);

	const controlled = time !== undefined;
	const seek = useCallback(
		(t: number) => {
			const next = clamp(t, 0, span);
			if (!controlled) setPosition(next);
			onTimeChange?.(next);
		},
		[controlled, onTimeChange, span],
	);
	const changeZoom = (next: number) => {
		if (zoom === undefined) setScale(next);
		onZoomChange?.(next);
	};
	const select = useCallback(
		(marker: TimelineSelection | null) => {
			if (!controlledSelection) setSelected(marker && markerId(marker));
			if (marker) seek(marker.time);
			onSelectionChange?.(marker);
		},
		[controlledSelection, onSelectionChange, seek],
	);
	// Zoomed tracks accept native touch scrolling. Only a tap delivers
	// pointerup, while the ruler remains available for touch scrubbing.
	const touchPan = (event: React.PointerEvent<HTMLDivElement>) =>
		event.pointerType === "touch" &&
		magnification > 1 &&
		event.currentTarget !== ruler.current?.parentElement;
	const seekLane = (event: React.PointerEvent<HTMLDivElement>) => {
		if (selection && !renderKeyframeEditor) select(null);
		seek(pointerTime(event.currentTarget, event.clientX, span));
	};
	const scrub = {
		onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
			const lane = event.currentTarget;
			if (
				event.button !== 0 ||
				!lane.contains(event.target as Node) ||
				(event.target as Element).closest("button")
			)
				return;
			dragged.current = false;
			if (touchPan(event)) return;
			lane.setPointerCapture(event.pointerId);
			scrubStart.current = event.clientX;
			seekLane(event);
		},
		onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
			if (touchPan(event) && !(event.target as Element).closest("button"))
				seekLane(event);
		},
		onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
			if (
				touchPan(event) ||
				!event.currentTarget.hasPointerCapture(event.pointerId)
			)
				return;
			if (Math.abs(event.clientX - scrubStart.current) > 4)
				dragged.current = true;
			seek(pointerTime(event.currentTarget, event.clientX, span));
		},
	};
	const toggle = (group: TimelineGroup) => {
		const { id } = group;
		if (
			selection &&
			rows.some(
				({ ancestors, row }) =>
					row === selection.row && ancestors.includes(group),
			)
		)
			select(null);
		const next = new Set(collapsed);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		setCollapsed(next);
		onGroupToggle?.(group, !next.has(id));
	};
	return (
		<Content
			{...rest}
			ref={ref}
			wide={wide}
			fill={fill}
			grow={grow}
			className={["oakd-timeline", className].filter(Boolean).join(" ")}
		>
			<Content wide grow className="oakd-timeline__surface">
				<Card wide grow className="oakd-timeline__frame">
					<ScrollArea
						ref={viewport}
						id={viewportId}
						scrollbar="hidden"
						orientation="both"
						role="region"
						aria-label="Timeline tracks"
						tabIndex={0}
						wide
						className="oakd-timeline__viewport"
					>
						<Content
							className="oakd-timeline__grid"
							data-nested={
								rows.some(
									({ row, ancestors }) => ancestors.length && "tracks" in row,
								) || undefined
							}
							data-zoomed={magnification > 1 || undefined}
							style={
								{
									"--oakd-timeline-zoom": magnification,
									"--oakd-timeline-position": percent(current, span),
								} as React.CSSProperties
							}
						>
							<Content className="oakd-timeline__row oakd-timeline__ruler">
								<Space
									noWrap
									align="center"
									justify="between"
									className="oakd-timeline__label"
								>
									<Paragraph>
										<small>Tracks</small>
									</Paragraph>
									{actions}
								</Space>
								<Content
									className="oakd-timeline__lane"
									role="slider"
									tabIndex={0}
									aria-label="Timeline position"
									aria-valuemin={0}
									aria-valuemax={span}
									aria-valuenow={current}
									aria-valuetext={`${current.toFixed(3)} seconds`}
									onKeyDown={(event) => {
										const step = span / (event.shiftKey ? 10 : 100);
										switch (event.key) {
											case "Home":
												seek(0);
												break;
											case "End":
												seek(span);
												break;
											case "ArrowLeft":
											case "ArrowDown":
												seek(current - step);
												break;
											case "ArrowRight":
											case "ArrowUp":
												seek(current + step);
												break;
											default:
												return;
										}
										event.preventDefault();
									}}
									{...scrub}
								>
									<Content ref={ruler} className="oakd-timeline__inset">
										{ticks.map((tick) => (
											<Content
												key={tick}
												className="oakd-timeline__tick"
												style={{ left: percent(tick, span) }}
											>
												<Pill size="small">
													{tick.toFixed(span < 1 ? 3 : 2)}s
												</Pill>
											</Content>
										))}
										{tail}
									</Content>
								</Content>
							</Content>
							{rows.map(({ row, ancestors, markers }) => {
								if (ancestors.some((group) => collapsed.has(group.id)))
									return null;
								const parent = ancestors[ancestors.length - 1];
								const name = [...ancestors, row]
									.map((item) => item.label)
									.join(" · ");
								const closed = collapsed.has(row.id);
								const rowClass = [
									"oakd-timeline__row",
									onRowClick && "is-clickable",
									(row.active || ancestors.some((group) => group.active)) &&
										"is-active",
								]
									.filter(Boolean)
									.join(" ");
								const items = row.contextMenuActions ?? contextMenuActions;
								const hasMenu = !!(items?.length || renderTrackMenu);
								const labelContext: TimelineRowContext = {
									row,
									parent,
									target: "label",
									time: current,
								};
								const laneContext = (
									lane: Element,
									clientX: number,
								): TimelineRowContext => ({
									row,
									parent,
									target: "lane",
									time: pointerTime(lane, clientX, span),
								});
								const captureMenu = (target: Element, clientX?: number) => {
									const key = target.closest<HTMLElement>(
										"[data-timeline-marker]",
									);
									const marker =
										key && markers[Number(key.dataset.timelineMarker)];
									const lane = target.closest(".oakd-timeline__lane");
									setMenu(null);
									if (marker) {
										setMenuContext({
											row,
											parent,
											target: "keyframe",
											selection: marker,
											time:
												lane &&
												clientX !== undefined &&
												key.classList.contains("oakd-timeline__block")
													? pointerTime(lane, clientX, span)
													: marker.time,
										});
									} else if (lane && clientX !== undefined) {
										setMenuContext(laneContext(lane, clientX));
									} else {
										setMenuContext(labelContext);
									}
								};
								const rowProps = {
									className: rowClass,
									role: onRowClick ? "group" : undefined,
									tabIndex: onRowClick ? 0 : undefined,
									"aria-label": onRowClick ? name : undefined,
									onClick: (event: React.MouseEvent<HTMLDivElement>) => {
										const target = event.target as Element;
										if (
											!onRowClick ||
											!event.currentTarget.contains(target) ||
											target.closest("button, .oakd-timeline__actions")
										)
											return;
										const lane = target.closest(".oakd-timeline__lane");
										// Pointer capture also produces a click after dragging.
										if (lane && dragged.current) return;
										onRowClick(
											lane ? laneContext(lane, event.clientX) : labelContext,
											event,
										);
									},
									onKeyDownCapture: (
										event: React.KeyboardEvent<HTMLDivElement>,
									) => {
										if (
											hasMenu &&
											(event.key === "ContextMenu" ||
												(event.shiftKey && event.key === "F10"))
										)
											captureMenu(event.target as Element);
										if (
											onRowClick &&
											event.target === event.currentTarget &&
											(event.key === "Enter" || event.key === " ")
										) {
											event.preventDefault();
											if (!event.repeat) onRowClick(labelContext, event);
										}
									},
								};
								const cells = (
									<>
										<Space
											noWrap
											align="center"
											className="oakd-timeline__label"
										>
											{parent && (
												<Content
													aria-hidden
													className="oakd-timeline__branch"
													style={
														{
															"--oakd-timeline-depth": ancestors.length,
														} as React.CSSProperties
													}
												/>
											)}
											{"tracks" in row && (
												<Button
													size="small"
													icon={
														<Icon
															name="Angle"
															size="small"
															rotation={closed ? 0 : 90}
														/>
													}
													aria-label={`${closed ? "Expand" : "Collapse"} ${name}`}
													aria-expanded={!closed}
													onClick={() => toggle(row)}
												/>
											)}
											{row.icon && <Icon size="small" name={row.icon} />}
											<Paragraph
												className="oakd-timeline__name"
												style={{ flexShrink: 1 }}
												title={name}
											>
												{"tracks" in row ? (
													<strong>{row.label}</strong>
												) : (
													row.label
												)}
											</Paragraph>
											{row.actions && (
												<Content className="oakd-timeline__actions">
													{row.actions}
												</Content>
											)}
											{"keyframes" in row &&
												(row.showAddButton ?? showAddButton) &&
												onAddKeyframe && (
													<Button
														icon="Plus"
														size="small"
														aria-label={`Add key: ${name}`}
														onClick={() => onAddKeyframe(row, current)}
													/>
												)}
											{hasMenu && (row.showMenuButton ?? showMenuButton) && (
												<Dropdown
													className="oakd-timeline__menu"
													fixed
													size="small"
													closeOnSelect
													open={menu === row.id}
													onOpenChange={(open) => {
														if (open) setMenu(row.id);
														else if (menu === row.id) setMenu(null);
													}}
													label={<Icon name="Dots" size="small" />}
													triggerProps={{
														"aria-label": `Track actions: ${name}`,
													}}
												>
													{menu === row.id && (
														<TrackMenu
															dropdown
															actions={items}
															render={renderTrackMenu}
															context={labelContext}
														/>
													)}
												</Dropdown>
											)}
										</Space>
										<Content className="oakd-timeline__lane" {...scrub}>
											<Markers
												name={name}
												drag={drag}
												markers={markers}
												selection={selection?.row === row ? selection : null}
												onSelect={select}
												anchor={anchor}
												editable={!!renderKeyframeEditor}
												renderBlock={renderBlock}
												gridLines={gridLines}
												span={span}
												empty={!markers.length && "keyframes" in row}
											/>
										</Content>
									</>
								);
								return hasMenu ? (
									<ContextMenu
										key={row.id}
										{...rowProps}
										onContextMenuCapture={(event) =>
											captureMenu(event.target as Element, event.clientX)
										}
										content={
											<TrackMenu
												actions={items}
												render={renderTrackMenu}
												context={
													menuContext?.row.id === row.id
														? menuContext
														: labelContext
												}
											/>
										}
									>
										{cells}
									</ContextMenu>
								) : (
									<Content key={row.id} {...rowProps}>
										{cells}
									</Content>
								);
							})}
							{rows.length ? (
								<Content
									className="oakd-timeline__row oakd-timeline__remainder"
									aria-hidden
								>
									<Content className="oakd-timeline__label" />
									<Content className="oakd-timeline__lane" {...scrub}>
										<Content className="oakd-timeline__inset">
											{gridLines}
										</Content>
									</Content>
								</Content>
							) : (
								<Content pad>
									<Paragraph>No tracks</Paragraph>
								</Content>
							)}
						</Content>
					</ScrollArea>
				</Card>
				<TimelineScrollbars area={viewport} />
			</Content>
			{selection && renderKeyframeEditor && (
				<TimelineEditor
					anchor={anchor}
					label={`Edit ${selection.row.label} keyframes`}
					onClose={() => select(null)}
				>
					{renderKeyframeEditor(selection)}
				</TimelineEditor>
			)}
			<Space
				gap
				align="center"
				justify="between"
				wide
				className="oakd-timeline__footer"
			>
				<Paragraph>
					<small>
						{current.toFixed(3)}s ·{" "}
						{selection
							? `${selection.entries.length} ${selection.entries.length === 1 ? "key" : "keys"} selected`
							: `${count} ${count === 1 ? "track" : "tracks"}`}
					</small>
				</Paragraph>
				<Space gap align="center" noWrap>
					<Paragraph>
						<small>Zoom {magnification.toFixed(2)}×</small>
					</Paragraph>
					<RangeInput
						aria-label="Timeline zoom"
						min={1}
						max={4}
						step={0.25}
						value={magnification}
						onChange={changeZoom}
					/>
					<Button size="small" onClick={() => changeZoom(1)}>
						<Paragraph>Fit</Paragraph>
					</Button>
				</Space>
			</Space>
		</Content>
	);
});
export default Timeline;
