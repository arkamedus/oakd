import React from "react";
import { CoreContentProps } from "../../Core/Core.types";
import { CoreIconNameType } from "../../Icon/Icons.bin";

export interface TimelineKeyframe {
	/** Stable within the track, including when the keyframe moves. */
	id: string;
	time: number;
}

interface TimelineRow {
	/** Unique across groups and tracks. */
	id: string;
	label: string;
	icon?: CoreIconNameType;
	active?: boolean;
	/** Overrides shared actions for this row. An empty array opts out. */
	contextMenuActions?: readonly TimelineMenuAction[];
	actions?: React.ReactNode;
}

export interface TimelineTrack extends TimelineRow {
	keyframes: readonly TimelineKeyframe[];
}

export interface TimelineGroup extends TimelineRow {
	tracks: readonly TimelineTrack[];
}

export interface TimelineSelection {
	row: TimelineTrack | TimelineGroup;
	time: number;
	/** A group marker includes every child keyframe at the same time. */
	entries: { track: TimelineTrack; keyframe: TimelineKeyframe }[];
}

export interface TimelineRowContext {
	row: TimelineTrack | TimelineGroup;
	parent?: TimelineGroup;
	target: "label" | "lane";
	/** Playhead time for labels, pointer time for lanes. */
	time: number;
}

export interface TimelineMenuContext extends Omit<
	TimelineRowContext,
	"target"
> {
	target: TimelineRowContext["target"] | "keyframe";
	/** For keyframes, time is the exact time of this marker, independent of the playhead. */
	selection?: TimelineSelection;
}

export interface TimelineMenuAction {
	id: string;
	label: string;
	icon?: CoreIconNameType;
	disabled?: boolean | ((context: TimelineMenuContext) => boolean);
	onSelect: (context: TimelineMenuContext) => void;
}

export interface TimelineProps extends Omit<
	CoreContentProps<HTMLDivElement>,
	"children"
> {
	tracks: readonly (TimelineTrack | TimelineGroup)[];
	/** Seconds. Later keyframes extend the visible range. */
	duration: number;
	time?: number;
	onTimeChange?: (time: number) => void;
	/** Lane magnification, from 1 to 4. */
	zoom?: number;
	onZoomChange?: (zoom: number) => void;
	/** Activate a group or track via its label, empty lane, Enter or Space. */
	onRowClick?: (
		context: TimelineRowContext,
		event:
			| React.MouseEvent<HTMLDivElement>
			| React.KeyboardEvent<HTMLDivElement>,
	) => void;
	onGroupToggle?: (group: TimelineGroup, expanded: boolean) => void;
	onSelectionChange?: (selection: TimelineSelection | null) => void;
	onAddKeyframe?: (track: TimelineTrack, time: number) => void;
	renderKeyframeEditor?: (selection: TimelineSelection) => React.ReactNode;
	/** Shared right-click and overflow actions for groups and tracks. Row actions override this list. */
	contextMenuActions?: readonly TimelineMenuAction[];
	/** Receives the pointer time for a lane context menu, or the playhead time. */
	renderTrackMenu?: (
		row: TimelineTrack | TimelineGroup,
		time: number,
	) => React.ReactNode;
	actions?: React.ReactNode;
}
