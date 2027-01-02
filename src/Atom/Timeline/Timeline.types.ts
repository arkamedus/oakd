import React from "react";
import { CoreContentProps } from "../../Core/Core.types";
import { CoreIconNameType } from "../../Icon/Icons.bin";

export interface TimelineKeyframe {
	/** Stable within the track, including when the keyframe moves. */
	id: string;
	time: number;
	/** Positive seconds render a block starting at time. Group rows retain summary markers. */
	duration?: number;
	/** Set false to pin this keyframe and any coincident summary marker. */
	draggable?: boolean;
	/** Enable edge handles on a single duration block. */
	resizable?: boolean;
	/** Optional text inside a duration block. */
	label?: string;
}

interface TimelineRowButtons {
	/** Opt in to the add button on tracks with an onAddKeyframe handler. A track can override the timeline setting. */
	showAddButton?: boolean;
	/** Opt in to the overflow button on rows with a menu. Independent of right-click access. A row can override the timeline setting. */
	showMenuButton?: boolean;
}

interface TimelineRow extends TimelineRowButtons {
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
	/** Defaults to true. Set false to drag blocks between fitting gaps and stop
	 * resize handles at neighboring blocks. Does not rewrite supplied data. */
	allowBlockOverlap?: boolean;
	keyframes: readonly TimelineKeyframe[];
}

export interface TimelineGroup extends TimelineRow {
	/** Child tracks and groups in display order. Group markers summarize all descendant tracks. */
	tracks: readonly (TimelineTrack | TimelineGroup)[];
}

export interface TimelineSelection {
	row: TimelineTrack | TimelineGroup;
	time: number;
	/** A group marker includes every descendant keyframe at the same time. */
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
	/** Pointer time for blocks and lanes, marker time for keys or keyboard-triggered blocks, playhead time for labels. */
	time: number;
	/** The selected marker, including its original start time. */
	selection?: TimelineSelection;
}

export interface TimelineMenuAction {
	id: string;
	label: string;
	icon?: CoreIconNameType;
	disabled?: boolean | ((context: TimelineMenuContext) => boolean);
	onSelect: (context: TimelineMenuContext) => void;
}

export interface TimelineProps
	extends
		Omit<CoreContentProps<HTMLDivElement>, "children">,
		TimelineRowButtons {
	tracks: readonly (TimelineTrack | TimelineGroup)[];
	/** Seconds. Later keyframes extend the visible range. */
	duration: number;
	/** Optional playback boundary in seconds. Later time remains editable. */
	playbackEnd?: number;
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
	/** Control the selected marker by any of its entries. Pass null for no
	 * selection, or omit this prop to let the timeline manage selection. */
	selectedMarker?: {
		rowId: string;
		trackId: string;
		keyframeId: string;
	} | null;
	onSelectionChange?: (selection: TimelineSelection | null) => void;
	/** Enables horizontal dragging. Hold Control to snap a key or block edge within 10px of the playhead
	 * or another block boundary on the same track.
	 * Called once on release with the original selection,
	 * the new start in seconds, and (only when resizing) the new duration. */
	onKeyframeChange?: (
		selection: TimelineSelection,
		time: number,
		duration?: number,
	) => void;
	/** Transient timing during a drag enabled by onKeyframeChange. The selection
	 * retains its original time. Duration is present only when resizing.
	 * Receives null when the preview ends, including cancellation. */
	onKeyframePreview?: (
		preview: {
			selection: TimelineSelection;
			time: number;
			duration?: number;
		} | null,
	) => void;
	onAddKeyframe?: (track: TimelineTrack, time: number) => void;
	/** Custom content inside a duration block. Return null or undefined for
	 * the default label. Stop pointerdown propagation to handle a custom drag. */
	renderBlock?: (selection: TimelineSelection) => React.ReactNode;
	renderKeyframeEditor?: (selection: TimelineSelection) => React.ReactNode;
	/** Shared right-click and overflow actions for groups and tracks. Row actions override this list. */
	contextMenuActions?: readonly TimelineMenuAction[];
	/** Receives the same time and context as a context menu action. */
	renderTrackMenu?: (
		row: TimelineTrack | TimelineGroup,
		time: number,
		context: TimelineMenuContext,
	) => React.ReactNode;
	actions?: React.ReactNode;
}
