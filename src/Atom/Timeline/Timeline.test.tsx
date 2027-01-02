import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import Page from "../../Layout/Page/Page";
import Row from "../../Layout/Row/Row";
import Col from "../../Layout/Column/Column";
import Timeline from "./Timeline";
import {
	TimelineGroup,
	TimelineSelection,
	TimelineTrack,
} from "./Timeline.types";
import { rulerTicks } from "./timelineModel";
import Button from "../Button/Button";
import Paragraph from "../Paragraph/Paragraph";
import Dropdown from "../Dropdown/Dropdown";

const pan: TimelineTrack = {
	id: "pan",
	label: "Position",
	keyframes: [
		{ id: "start", time: 0 },
		{ id: "middle", time: 2 },
	],
};
const tilt: TimelineTrack = {
	id: "tilt",
	label: "Rotation",
	keyframes: [
		{ id: "middle", time: 2 },
		{ id: "end", time: 5 },
	],
};
const camera: TimelineGroup = {
	id: "camera",
	label: "Camera",
	icon: "Camera",
	active: true,
	tracks: [pan, tilt],
};
const ruler = () => screen.getByRole("slider", { name: "Timeline position" });
const button = (name: string) => screen.getByRole("button", { name });

describe("Timeline", () => {
	it("forwards sizing, ref and DOM attributes while keeping the viewport inside the card", () => {
		const ref = React.createRef<HTMLDivElement>();
		render(
			<Timeline
				ref={ref}
				tracks={[]}
				duration={0}
				id="clip"
				className="clip"
				grow
				fill
			/>,
		);
		expect(ref.current).toHaveClass(
			"oakd-timeline",
			"clip",
			"grow",
			"wide",
			"fill",
		);
		expect(ref.current).toHaveAttribute("id", "clip");
		expect(
			screen.getByText("No tracks").closest(".oakd-scroll-area--both"),
		).toBeInTheDocument();
		expect(ruler()).toHaveAttribute("aria-valuemax", "0.001");
		expect(screen.getByText(/0 tracks/)).toBeInTheDocument();
	});
	it("takes client-defined subtracks and Oakd icons at both levels", () => {
		render(
			<Timeline
				duration={4}
				tracks={[
					{
						id: "voice",
						label: "Voiceover",
						icon: "Microphone",
						tracks: [
							{
								id: "level",
								label: "Gain",
								icon: "Sound",
								keyframes: [{ id: "a", time: 1 }],
							},
							{ id: "pan", label: "Pan", icon: "Sliders", keyframes: [] },
						],
					},
				]}
			/>,
		);
		for (const label of ["Voiceover", "Gain", "Pan"]) {
			expect(
				screen
					.getByText(label)
					.closest(".oakd-timeline__label")
					?.querySelector(":scope > .oakd.icon"),
			).toBeInTheDocument();
		}
		expect(
			button("Voiceover · Gain, key at 1.000 seconds"),
		).toBeInTheDocument();
		expect(screen.getByText(/2 tracks/)).toBeInTheDocument();
	});
	it("summarizes nested tracks and preserves child disclosure when a parent reopens", () => {
		const onSelectionChange = jest.fn();
		render(
			<Timeline
				tracks={[{ id: "scene", label: "Scene", tracks: [camera] }]}
				duration={5}
				onSelectionChange={onSelectionChange}
			/>,
		);
		fireEvent.click(button("Scene, key at 2.000 seconds"));
		expect(
			onSelectionChange.mock.calls[0][0].entries.map(
				({ track }: { track: TimelineTrack }) => track.id,
			),
		).toEqual(["pan", "tilt"]);
		fireEvent.click(button("Scene · Camera · Position, key at 2.000 seconds"));
		fireEvent.click(button("Collapse Scene"));
		expect(onSelectionChange).toHaveBeenLastCalledWith(null);
		expect(screen.queryByText("Position")).toBeNull();
		fireEvent.click(button("Expand Scene"));
		fireEvent.click(button("Collapse Scene · Camera"));
		fireEvent.click(button("Collapse Scene"));
		fireEvent.click(button("Expand Scene"));
		expect(button("Expand Scene · Camera")).toBeVisible();
		expect(screen.queryByText("Position")).toBeNull();
		expect(screen.getByText(/2 tracks/)).toBeInTheDocument();
	});
	it("fills a column or grows directly in a page with scrolling confined to the track viewport", () => {
		const ref = React.createRef<HTMLDivElement>();
		const props = { tracks: [camera], duration: 5, ref };
		const { rerender } = render(
			<Page fixed>
				<Row fill>
					<Col>
						<Timeline {...props} wide fill pad />
					</Col>
				</Row>
			</Page>,
		);
		expect(ref.current).toHaveClass("wide", "fill", "pad");
		expect(ref.current).not.toHaveClass("grow");
		expect(ref.current?.parentElement).toHaveClass("column");
		rerender(
			<Page fixed>
				<Timeline {...props} wide={false} grow />
			</Page>,
		);
		expect(ref.current).toHaveClass("grow");
		for (const name of ["wide", "fill", "pad"])
			expect(ref.current).not.toHaveClass(name);
		const viewport = ruler().closest(".oakd-scroll-area--both");
		expect(viewport).toHaveClass("oakd-scroll-area--scrollbar-hidden");
		expect(viewport).toHaveAttribute("tabindex", "0");
		expect(screen.queryByLabelText("Timeline horizontal scroll")).toBeNull();
		expect(screen.getByLabelText("Timeline zoom")).toBeInTheDocument();
		expect(viewport).toContainElement(screen.getByText("Position"));
		expect(viewport).not.toContainElement(button("Fit"));
	});
	it("shows only overflowing axes and keeps both thumbs synchronized with the viewport", () => {
		render(<Timeline tracks={[camera]} duration={5} zoom={2} />);
		const viewport = screen.getByRole("region", { name: "Timeline tracks" });
		expect(screen.queryByRole("scrollbar")).toBeNull();
		Object.defineProperties(viewport, {
			clientHeight: { value: 100 },
			clientWidth: { value: 300 },
			scrollHeight: { value: 400, configurable: true },
			scrollWidth: { value: 600 },
		});
		viewport.scrollTop = 75;
		viewport.scrollLeft = 150;
		fireEvent.scroll(viewport);
		const horizontal = screen.getByRole("scrollbar", {
			name: "Timeline horizontal scroll",
		});
		const vertical = screen.getByRole("scrollbar", {
			name: "Timeline vertical scroll",
		});
		expect(horizontal).toHaveAttribute("aria-controls", viewport.id);
		expect(horizontal).toHaveAttribute("aria-valuenow", "150");
		expect(vertical).toHaveAttribute("aria-valuenow", "75");
		expect(vertical).toHaveAttribute("aria-valuemax", "300");
		horizontal.setPointerCapture = jest.fn();
		horizontal.hasPointerCapture = () => true;
		const thumb = horizontal.firstElementChild!;
		fireEvent(
			thumb,
			new MouseEvent("pointerdown", { bubbles: true, clientX: 125 }),
		);
		fireEvent(
			horizontal,
			new MouseEvent("pointermove", { bubbles: true, clientX: 175 }),
		);
		expect(viewport.scrollLeft).toBe(250);
		expect(viewport.scrollTop).toBe(75);
		fireEvent.keyDown(vertical, { key: "End" });
		expect(viewport.scrollTop).toBe(300);
		expect(viewport.scrollLeft).toBe(250);
		fireEvent.keyDown(horizontal, { key: "Home" });
		expect(viewport.scrollLeft).toBe(0);
		Object.defineProperty(viewport, "scrollHeight", { value: 100 });
		fireEvent.scroll(viewport);
		expect(screen.getAllByRole("scrollbar")).toEqual([horizontal]);
	});
	it("keeps summary markers available when collapsed and reports all coincident keys", () => {
		const change = jest.fn();
		render(
			<Timeline duration={4} tracks={[camera]} onSelectionChange={change} />,
		);
		expect(
			screen.getByText("Position").closest(".oakd-timeline__row"),
		).toHaveClass("is-active");
		fireEvent.click(button("Collapse Camera"));
		expect(screen.queryByText("Position")).not.toBeInTheDocument();
		const marker = button("Camera, key at 2.000 seconds");
		fireEvent.click(marker);
		expect(ruler()).toHaveAttribute("aria-valuenow", "2");
		expect(change).toHaveBeenCalledWith({
			row: camera,
			time: 2,
			entries: [
				{ track: pan, keyframe: pan.keyframes[1] },
				{ track: tilt, keyframe: tilt.keyframes[0] },
			],
		});
		expect(marker).toHaveAttribute("aria-pressed", "true");
		expect(screen.getByText(/2 keys selected/)).toBeInTheDocument();
		fireEvent.click(marker);
		expect(change).toHaveBeenLastCalledWith(null);
		fireEvent.click(button("Expand Camera"));
		expect(button("Collapse Camera")).toHaveAttribute("aria-expanded", "true");
		fireEvent.click(button("Camera · Position, key at 2.000 seconds"));
		expect(screen.getByText(/1 key selected/)).toBeInTheDocument();
	});
	it("reports label and lane clicks with the original row, parent, time and modifiers", () => {
		const click = jest.fn();
		render(
			<Timeline tracks={[camera]} duration={8} time={1} onRowClick={click} />,
		);
		fireEvent.click(screen.getByText("Camera"), { shiftKey: true });
		expect(click).toHaveBeenCalledWith(
			{ row: camera, target: "label", time: 1 },
			expect.objectContaining({ shiftKey: true }),
		);
		const lane = button("Camera · Position, key at 2.000 seconds").closest(
			".oakd-timeline__inset",
		)!;
		jest
			.spyOn(lane, "getBoundingClientRect")
			.mockReturnValue({ left: -100, width: 400 } as DOMRect);
		fireEvent.click(lane, { clientX: 200 });
		expect(click).toHaveBeenLastCalledWith(
			{ row: pan, parent: camera, target: "lane", time: 6 },
			expect.objectContaining({ type: "click" }),
		);
		expect(click).toHaveBeenCalledTimes(2);
	});
	it("activates focused rows with Enter and Space and keeps nested actions separate", () => {
		const click = jest.fn(),
			toggle = jest.fn(),
			action = jest.fn();
		const track = {
			...pan,
			actions: <Paragraph onClick={action}>Mute</Paragraph>,
		};
		const group = { ...camera, tracks: [track] };
		render(
			<Timeline
				tracks={[group]}
				duration={8}
				onRowClick={click}
				onGroupToggle={toggle}
				showAddButton
				showMenuButton
				onAddKeyframe={action}
				contextMenuActions={[{ id: "copy", label: "Copy", onSelect: action }]}
			/>,
		);
		const row = screen.getByLabelText("Camera · Position");
		expect(row).toHaveAttribute("tabindex", "0");
		for (const key of ["Enter", " "]) {
			fireEvent.keyDown(row, { key });
			expect(click).toHaveBeenLastCalledWith(
				{ row: track, parent: group, target: "label", time: 0 },
				expect.objectContaining({ key }),
			);
		}
		fireEvent.keyDown(button("Add key: Camera · Position"), { key: "Enter" });
		fireEvent.click(button("Add key: Camera · Position"));
		fireEvent.click(screen.getByText("Mute"));
		fireEvent.click(button("Camera · Position, key at 2.000 seconds"));
		fireEvent.click(button("Track actions: Camera · Position"));
		fireEvent.click(screen.getByText("Copy"));
		fireEvent.contextMenu(row);
		fireEvent.click(screen.getByText("Copy"));
		fireEvent.click(button("Collapse Camera"));
		fireEvent.click(button("Expand Camera"));
		expect(toggle.mock.calls).toEqual([
			[group, false],
			[group, true],
		]);
		expect(action).toHaveBeenCalledTimes(4);
		expect(click).toHaveBeenCalledTimes(2);
	});
	it("keeps the ruler and playhead in range and includes late keys", () => {
		render(<Timeline duration={2} tracks={[camera]} />);
		const slider = ruler();
		expect(slider).toHaveAttribute("aria-valuemax", "5");
		fireEvent.keyDown(slider, { key: "End" });
		fireEvent.keyDown(slider, { key: "ArrowRight" });
		expect(slider).toHaveAttribute("aria-valuenow", "5");
		fireEvent.keyDown(slider, { key: "ArrowLeft", shiftKey: true });
		expect(slider).toHaveAttribute("aria-valuenow", "4.5");
		fireEvent.keyDown(slider, { key: "Home" });
		fireEvent.keyDown(slider, { key: "ArrowRight" });
		expect(slider).toHaveAttribute("aria-valuenow", "0.05");
	});
	it("scrubs against the scrolled lane and clamps captured drags at either end", () => {
		const seek = jest.fn();
		const click = jest.fn();
		render(
			<Timeline
				tracks={[pan]}
				duration={8}
				onTimeChange={seek}
				onRowClick={click}
			/>,
		);
		const lane = screen.getByText("Position").parentElement!
			.nextElementSibling as HTMLElement;
		jest
			.spyOn(lane.firstElementChild!, "getBoundingClientRect")
			.mockReturnValue({ left: -50, width: 400 } as DOMRect);
		lane.setPointerCapture = jest.fn();
		lane.hasPointerCapture = jest.fn(() => true);
		const pointer = (type: string, clientX: number, target: Element = lane) =>
			fireEvent(target, new MouseEvent(type, { bubbles: true, clientX }));
		pointer("pointerdown", 20, button("Position, key at 0.000 seconds"));
		expect(seek).not.toHaveBeenCalled();
		pointer("pointerdown", 50);
		pointer("pointermove", 400);
		pointer("pointermove", -100);
		expect(seek.mock.calls).toEqual([[2], [8], [0]]);
		fireEvent.click(lane);
		expect(click).not.toHaveBeenCalled();
		pointer("pointerdown", 50);
		fireEvent.click(lane, { clientX: 50 });
		expect(click).toHaveBeenCalledTimes(1);
	});
	it("lets touch pan a zoomed track without seeking and seeks on a tap", () => {
		const seek = jest.fn();
		render(
			<Timeline tracks={[pan]} duration={8} zoom={2} onTimeChange={seek} />,
		);
		const lane = screen.getByText("Position").parentElement!
			.nextElementSibling as HTMLElement;
		jest
			.spyOn(lane.firstElementChild!, "getBoundingClientRect")
			.mockReturnValue({ left: -50, width: 400 } as DOMRect);
		lane.setPointerCapture = jest.fn();
		lane.hasPointerCapture = () => true;
		const touch = (type: string, clientX: number) =>
			fireEvent(
				lane,
				Object.assign(new MouseEvent(type, { bubbles: true, clientX }), {
					pointerType: "touch",
				}),
			);
		touch("pointerdown", 180);
		touch("pointermove", 120);
		touch("pointercancel", 120);
		expect(seek).not.toHaveBeenCalled();
		touch("pointerdown", 150);
		touch("pointerup", 150);
		expect(seek.mock.calls).toEqual([[4]]);
	});
	it("honors controlled time and zoom and requests Fit without overriding props", () => {
		const seek = jest.fn(),
			zoom = jest.fn();
		const { rerender } = render(
			<Timeline
				tracks={[pan]}
				duration={4}
				time={1}
				zoom={2}
				onTimeChange={seek}
				onZoomChange={zoom}
			/>,
		);
		fireEvent.click(button("Position, key at 2.000 seconds"));
		expect(seek).toHaveBeenCalledWith(2);
		expect(ruler()).toHaveAttribute("aria-valuenow", "1");
		fireEvent.click(button("Fit"));
		expect(zoom).toHaveBeenCalledWith(1);
		expect(screen.getByLabelText("Timeline zoom")).toHaveValue("2");
		rerender(<Timeline tracks={[pan]} duration={4} time={2} zoom={1} />);
		expect(ruler()).toHaveAttribute("aria-valuenow", "2");
		expect(screen.getByLabelText("Timeline zoom")).toHaveValue("1");
	});
	it("supports local zoom and keeps tick labels distinct across scales", () => {
		render(<Timeline duration={8} tracks={[pan]} />);
		fireEvent.change(screen.getByLabelText("Timeline zoom"), {
			target: { value: "3.5" },
		});
		expect(screen.getByText("Zoom 3.50×")).toBeInTheDocument();
		fireEvent.click(button("Fit"));
		expect(screen.getByLabelText("Timeline zoom")).toHaveValue("1");
		expect(rulerTicks(8, 400)).toEqual([0, 2, 4, 6, 8]);
		expect(rulerTicks(8, 800)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
		expect(rulerTicks(0.04, 175)).toEqual([0, 0.04]);
	});
	it("opts into each row button independently of right-click actions", () => {
		const props = {
			duration: 8,
			tracks: [pan, { ...tilt, showAddButton: true, showMenuButton: false }],
			onAddKeyframe: jest.fn(),
			contextMenuActions: [{ id: "copy", label: "Copy", onSelect: jest.fn() }],
		};
		const view = render(<Timeline {...props} />);
		expect(screen.queryByLabelText("Add key: Position")).toBeNull();
		expect(screen.queryByLabelText("Track actions: Position")).toBeNull();
		expect(button("Add key: Rotation")).toBeInTheDocument();
		view.rerender(<Timeline {...props} showMenuButton />);
		expect(button("Track actions: Position")).toBeInTheDocument();
		expect(screen.queryByLabelText("Track actions: Rotation")).toBeNull();
		fireEvent.contextMenu(screen.getByText("Rotation"));
		expect(screen.getByRole("menuitem", { name: "Copy" })).toBeInTheDocument();
	});
	it("passes playhead and pointer time to the right track actions", () => {
		const add = jest.fn();
		const empty = { ...pan, keyframes: [] };
		render(
			<Timeline
				tracks={[empty]}
				duration={4}
				time={1}
				showAddButton
				showMenuButton
				onAddKeyframe={add}
				actions={<Button>Play</Button>}
				renderTrackMenu={(track, time) => (
					<Button onClick={() => add(track, time)}>Insert</Button>
				)}
			/>,
		);
		expect(button("Play")).toBeInTheDocument();
		fireEvent.click(button("Add key: Position"));
		expect(add).toHaveBeenCalledWith(empty, 1);
		const lane = screen.getByText("No keys").closest(".oakd-timeline__inset")!;
		jest
			.spyOn(lane, "getBoundingClientRect")
			.mockReturnValue({ left: 10, width: 80 } as DOMRect);
		fireEvent.contextMenu(lane, { clientX: 70 });
		fireEvent.click(button("Insert"));
		expect(add).toHaveBeenLastCalledWith(empty, 3);
		fireEvent.click(button("Track actions: Position"));
		fireEvent.click(button("Insert"));
		expect(add).toHaveBeenLastCalledWith(empty, 1);
	});
	it("supports per-row overrides, opt-out, and keyboard access to shared actions", () => {
		const shared = jest.fn(),
			local = jest.fn();
		const custom = {
			...pan,
			contextMenuActions: [{ id: "copy", label: "Copy", onSelect: local }],
		};
		const plain = { ...tilt, contextMenuActions: [] };
		const group = { ...camera, tracks: [custom, plain] };
		render(
			<Timeline
				duration={8}
				tracks={[group]}
				showMenuButton
				time={3}
				contextMenuActions={[
					{ id: "focus", label: "Focus", icon: "Eye", onSelect: shared },
				]}
			/>,
		);
		fireEvent.click(button("Track actions: Camera · Position"));
		expect(screen.queryByText("Focus")).not.toBeInTheDocument();
		fireEvent.click(screen.getByRole("menuitem", { name: "Copy" }));
		expect(local).toHaveBeenCalledWith({
			row: custom,
			parent: group,
			target: "label",
			time: 3,
		});
		expect(
			screen.queryByLabelText("Track actions: Camera · Rotation"),
		).not.toBeInTheDocument();
		expect(fireEvent.contextMenu(screen.getByText("Rotation"))).toBe(true);
		fireEvent.keyDown(screen.getByText("Camera"), {
			key: "F10",
			shiftKey: true,
		});
		const action = screen.getByRole("menuitem", { name: "Focus" });
		expect(action).toHaveFocus();
		fireEvent.keyDown(action, { key: "Enter" });
		expect(shared).toHaveBeenCalledTimes(1);
		expect(shared).toHaveBeenCalledWith(
			expect.objectContaining({ target: "label", row: group, time: 3 }),
		);
		expect(screen.queryByRole("menu")).not.toBeInTheDocument();
	});
	it("uses pointer time inside a duration block but keeps its exact selection and keyboard time", () => {
		const insert = jest.fn();
		const renderMenu = jest.fn(() => null);
		const track = {
			...pan,
			contextMenuActions: [{ id: "insert", label: "Insert", onSelect: insert }],
			keyframes: [{ id: "clip", time: 1, duration: 5, label: "Clip" }],
		};
		render(
			<Timeline
				tracks={[track]}
				duration={8}
				zoom={2}
				renderTrackMenu={renderMenu}
			/>,
		);
		const block = screen.getByText("Clip");
		jest
			.spyOn(block.closest(".oakd-timeline__inset")!, "getBoundingClientRect")
			.mockReturnValue({ left: -50, width: 400 } as DOMRect);
		const context = {
			row: track,
			target: "keyframe",
			selection: {
				row: track,
				time: 1,
				entries: [{ track, keyframe: track.keyframes[0] }],
			},
		};
		fireEvent.contextMenu(block, { clientX: 150 });
		expect(renderMenu).toHaveBeenLastCalledWith(track, 4, {
			...context,
			time: 4,
		});
		fireEvent.click(screen.getByText("Insert"));
		expect(insert).toHaveBeenCalledWith({ ...context, time: 4 });
		fireEvent.keyDown(block.closest("button")!, { key: "F10", shiftKey: true });
		fireEvent.click(screen.getByText("Insert"));
		expect(insert).toHaveBeenLastCalledWith({ ...context, time: 1 });
	});
	it("targets the clicked lane or exact group marker without changing the selection", () => {
		const renderMenu = jest.fn(() => null);
		const seek = jest.fn(),
			remove = jest.fn(),
			select = jest.fn();
		render(
			<Timeline
				duration={8}
				tracks={[camera]}
				time={1}
				onSelectionChange={select}
				renderTrackMenu={renderMenu}
				contextMenuActions={[
					{ id: "seek", label: "Move here", onSelect: seek },
					{
						id: "remove",
						label: "Remove keys",
						disabled: ({ selection }) => !selection,
						onSelect: remove,
					},
				]}
			/>,
		);
		const marker = button("Camera · Position, key at 2.000 seconds");
		const lane = marker.closest(".oakd-timeline__inset")!;
		jest
			.spyOn(lane, "getBoundingClientRect")
			.mockReturnValue({ left: -100, width: 400 } as DOMRect);
		fireEvent.contextMenu(lane, { clientX: 200 });
		expect(
			screen.getByRole("menuitem", { name: "Remove keys" }),
		).toHaveAttribute("aria-disabled", "true");
		fireEvent.click(screen.getByRole("menuitem", { name: "Move here" }));
		expect(seek).toHaveBeenCalledWith({
			target: "lane",
			row: pan,
			parent: camera,
			time: 6,
		});
		expect(renderMenu).toHaveBeenLastCalledWith(pan, 6, seek.mock.calls[0][0]);
		fireEvent.contextMenu(button("Camera, key at 2.000 seconds"), {
			clientX: 202,
		});
		fireEvent.click(screen.getByRole("menuitem", { name: "Remove keys" }));
		expect(remove).toHaveBeenCalledWith(
			expect.objectContaining({
				target: "keyframe",
				row: camera,
				time: 2,
				selection: {
					row: camera,
					time: 2,
					entries: [
						{ track: pan, keyframe: pan.keyframes[1] },
						{ track: tilt, keyframe: tilt.keyframes[0] },
					],
				},
			}),
		);
		expect(renderMenu).toHaveBeenLastCalledWith(
			camera,
			2,
			remove.mock.calls[0][0],
		);
		fireEvent.keyDown(marker, { key: "ContextMenu" });
		fireEvent.click(screen.getByRole("menuitem", { name: "Move here" }));
		expect(seek).toHaveBeenLastCalledWith(
			expect.objectContaining({
				target: "keyframe",
				row: pan,
				parent: camera,
				time: 2,
			}),
		);
		expect(select).not.toHaveBeenCalled();
		expect(ruler()).toHaveAttribute("aria-valuenow", "1");
	});
	it("keeps the keyframe editor open while using a nested popup", () => {
		render(
			<Timeline
				tracks={[pan]}
				duration={4}
				renderKeyframeEditor={() => (
					<Dropdown fixed label="Options">
						<Button>Apply</Button>
					</Dropdown>
				)}
			/>,
		);
		fireEvent.click(button("Position, key at 2.000 seconds"));
		fireEvent.click(button("Options"));
		const popupButton = button("Apply");
		expect(screen.getByRole("dialog")).not.toContainElement(popupButton);
		fireEvent.pointerDown(popupButton);
		expect(screen.getByRole("dialog")).toBeInTheDocument();
		fireEvent.keyDown(popupButton, { key: "Escape" });
		expect(button("Options")).toHaveAttribute("aria-expanded", "false");
		fireEvent.pointerDown(document.body);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});
	it("lets a parent select any entry of a shared marker, retime it or clear it without seeking", () => {
		const change = jest.fn();
		const seek = jest.fn();
		const props = {
			duration: 8,
			time: 5,
			onSelectionChange: change,
			onTimeChange: seek,
		};
		const selectedMarker = {
			rowId: "camera",
			trackId: "tilt",
			keyframeId: "middle",
		};
		const { rerender } = render(
			<Timeline {...props} tracks={[camera]} selectedMarker={selectedMarker} />,
		);
		const summary = button("Camera, key at 2.000 seconds");
		const child = button("Camera · Rotation, key at 2.000 seconds");
		expect(summary).toHaveAttribute("aria-pressed", "true");
		expect(child).toHaveAttribute("aria-pressed", "false");
		expect(seek).not.toHaveBeenCalled();
		fireEvent.click(child);
		expect(change).toHaveBeenLastCalledWith(
			expect.objectContaining({ row: tilt, time: 2 }),
		);
		expect(child).toHaveAttribute("aria-pressed", "false");
		fireEvent.click(summary);
		expect(change).toHaveBeenLastCalledWith(null);
		expect(summary).toHaveAttribute("aria-pressed", "true");
		change.mockClear();
		seek.mockClear();
		const moved = { ...tilt, keyframes: [{ id: "middle", time: 3 }] };
		const updated = { ...camera, tracks: [pan, moved] };
		rerender(
			<Timeline
				{...props}
				tracks={[updated]}
				selectedMarker={selectedMarker}
			/>,
		);
		expect(button("Camera, key at 3.000 seconds")).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		for (const missing of [
			{ rowId: "missing" },
			{ trackId: "missing" },
			{ keyframeId: "missing" },
		]) {
			rerender(
				<Timeline
					{...props}
					tracks={[updated]}
					selectedMarker={{ ...selectedMarker, ...missing }}
				/>,
			);
			expect(screen.queryByRole("button", { pressed: true })).toBeNull();
		}
		rerender(<Timeline {...props} tracks={[camera]} selectedMarker={null} />);
		fireEvent.click(button("Camera · Rotation, key at 2.000 seconds"));
		expect(change).toHaveBeenCalledTimes(1);
		expect(seek).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole("button", { pressed: true })).toBeNull();
	});

	it("follows edits by stable id, returns focus on Escape and clears a deleted selection", () => {
		const change = jest.fn();
		const props = {
			duration: 8,
			onSelectionChange: change,
			renderKeyframeEditor: ({ time }: { time: number }) => (
				<Button>Move {time}</Button>
			),
		};
		const { rerender } = render(<Timeline {...props} tracks={[pan]} />);
		fireEvent.click(button("Position, key at 2.000 seconds"));
		expect(button("Move 2")).toBeInTheDocument();
		const moved = { ...pan, keyframes: [{ id: "middle", time: 3 }] };
		rerender(<Timeline {...props} tracks={[moved]} />);
		fireEvent.keyDown(button("Move 3"), { key: "Escape" });
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(button("Position, key at 3.000 seconds")).toHaveFocus();
		fireEvent.click(button("Position, key at 3.000 seconds"));
		rerender(<Timeline {...props} tracks={[]} />);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(change).toHaveBeenLastCalledWith(null);
		rerender(<Timeline {...props} tracks={[pan]} />);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});
});

it("sizes duration blocks through their end time and selects the original key at its start", () => {
	const change = jest.fn();
	const clip = { id: "clip", time: 2, duration: 6, label: "Interview" };
	const track = {
		id: "video",
		label: "Video",
		keyframes: [clip, { id: "cue", time: 1, duration: -1 }],
	};
	render(
		<Timeline
			duration={4}
			tracks={[{ id: "group", label: "Edit", tracks: [track] }]}
			onSelectionChange={change}
		/>,
	);
	expect(ruler()).toHaveAttribute("aria-valuemax", "8");
	const block = button("Edit · Video, Interview, 2.000 to 8.000 seconds");
	expect(block).toHaveStyle({ left: "25%", width: "75%" });
	expect(block).toHaveTextContent("Interview");
	expect(button("Edit, key at 2.000 seconds")).toBeInTheDocument();
	expect(button("Edit · Video, key at 1.000 seconds")).toBeInTheDocument();
	fireEvent.click(block);
	expect(ruler()).toHaveAttribute("aria-valuenow", "2");
	expect(change).toHaveBeenCalledWith({
		row: track,
		time: 2,
		entries: [{ track, keyframe: clip }],
	});
});

describe("timeline marker dragging", () => {
	const voice: TimelineTrack = {
		id: "voice",
		label: "Voice",
		keyframes: [
			{ id: "locked", time: 0, draggable: false },
			{ id: "line", time: 2, duration: 3, resizable: true, label: "Line" },
			{ id: "music", time: 6, duration: 1 },
		],
	};
	const block = () => button("Voice, Line, 2.000 to 5.000 seconds");
	function gesture(marker: HTMLElement, edge?: "start" | "end", width = 400) {
		const inset = marker.closest(".oakd-timeline__inset")!;
		jest.spyOn(inset, "getBoundingClientRect").mockReturnValue({
			left: -80,
			width,
		} as DOMRect);
		marker.setPointerCapture = jest.fn();
		const pointer = (
			type: string,
			clientX: number,
			target: Element = marker,
			ctrlKey = false,
		) =>
			fireEvent(
				target,
				new MouseEvent(type, { bubbles: true, clientX, ctrlKey }),
			);
		const grip = edge && marker.querySelector(`[data-timeline-edge="${edge}"]`);
		pointer("pointerdown", 100, grip || marker);
		return {
			move: (delta: number, ctrl = false) =>
				pointer("pointermove", 100 + delta, marker, ctrl),
			end: (delta: number) => pointer("pointerup", 100 + delta),
		};
	}

	it("renders only blocks and lets custom content handle gestures without taking over resize handles", () => {
		const commit = jest.fn();
		const activate = jest.fn();
		const renderBlock = jest.fn(({ entries }: TimelineSelection) =>
			entries[0].keyframe.id === "line" ? (
				<Paragraph
					onDoubleClick={activate}
					onPointerDown={(e) => e.stopPropagation()}
				>
					Custom content
				</Paragraph>
			) : null,
		);
		render(
			<Timeline
				tracks={[voice]}
				duration={8}
				onKeyframeChange={commit}
				renderBlock={renderBlock}
			/>,
		);
		expect(new Set(renderBlock.mock.calls.map(([item]) => item.time))).toEqual(
			new Set([2, 6]),
		);
		const content = screen.getByText("Custom content");
		const marker = block();
		expect(marker).toContainElement(content);
		expect(marker).toHaveAttribute("title", "Line");
		expect(screen.queryByText("Line")).toBeNull();
		fireEvent.doubleClick(content);
		expect(activate).toHaveBeenCalledTimes(1);
		const lane = marker.closest<HTMLElement>(".oakd-timeline__lane")!;
		lane.hasPointerCapture = () => false;
		const own = gesture(content);
		own.move(50);
		own.end(50);
		expect(commit).not.toHaveBeenCalled();
		const resize = gesture(marker, "end");
		resize.move(50);
		resize.end(50);
		expect(commit).toHaveBeenCalledWith(
			expect.objectContaining({ row: voice }),
			2,
			4,
		);
	});

	it("keeps pointer capture on custom content so double clicks target the renderer", () => {
		const commit = jest.fn();
		render(
			<Timeline
				tracks={[voice]}
				duration={8}
				onKeyframeChange={commit}
				renderBlock={({ entries }) => (
					<Paragraph>{entries[0].keyframe.id}</Paragraph>
				)}
			/>,
		);
		const content = screen.getByText("line");
		block().setPointerCapture = jest.fn();
		const drag = gesture(content);
		expect(content.setPointerCapture).toHaveBeenCalledTimes(1);
		drag.move(50);
		drag.end(50);
		expect(commit).toHaveBeenCalledWith(
			expect.objectContaining({ row: voice }),
			3,
		);
	});

	it.each([null, undefined])(
		"keeps the default block label when the renderer returns %s",
		(value) => {
			render(
				<Timeline tracks={[voice]} duration={8} renderBlock={() => value} />,
			);
			expect(block()).toHaveTextContent("Line");
		},
	);

	it("reports transient move, snap and resize values, clearing on cancel and release", () => {
		const commit = jest.fn();
		const preview = jest.fn();
		render(
			<Timeline
				tracks={[voice]}
				duration={8}
				time={4}
				onKeyframeChange={commit}
				onKeyframePreview={preview}
			/>,
		);
		const marker = block();
		const click = gesture(marker);
		click.move(3);
		click.end(3);
		expect(preview).not.toHaveBeenCalled();
		const move = gesture(marker);
		move.move(-42);
		expect(preview).toHaveBeenLastCalledWith(
			expect.objectContaining({
				selection: expect.objectContaining({ row: voice, time: 2 }),
				time: expect.closeTo(1.16),
			}),
		);
		fireEvent.keyDown(window, { key: "Control", ctrlKey: true });
		expect(preview).toHaveBeenLastCalledWith(
			expect.objectContaining({ time: 1 }),
		);
		fireEvent.keyDown(window, { key: "Escape" });
		expect(preview).toHaveBeenLastCalledWith(null);
		const resize = gesture(marker, "start");
		resize.move(50);
		expect(preview).toHaveBeenLastCalledWith(
			expect.objectContaining({ time: 3, duration: 2 }),
		);
		fireEvent.pointerCancel(marker);
		expect(preview).toHaveBeenLastCalledWith(null);
		expect(commit).not.toHaveBeenCalled();
		const finish = gesture(marker, "end");
		finish.move(50);
		expect(preview).toHaveBeenLastCalledWith(
			expect.objectContaining({ time: 2, duration: 4 }),
		);
		finish.end(50);
		expect(preview).toHaveBeenLastCalledWith(null);
		expect(commit).toHaveBeenCalledTimes(1);
	});

	it("snaps a key to the latest playhead only within ten screen pixels at the current zoom", () => {
		const change = jest.fn();
		const view = (time: number) => (
			<Timeline
				tracks={[pan]}
				duration={8}
				zoom={2}
				time={time}
				onKeyframeChange={change}
			/>
		);
		const { rerender } = render(view(1));
		rerender(view(3));
		const key = button("Position, key at 2.000 seconds");
		const drag = gesture(key, undefined, 800);
		drag.move(91);
		expect(button("Position, key at 2.910 seconds")).toBe(key);
		drag.move(89, true);
		expect(button("Position, key at 2.890 seconds")).toBe(key);
		drag.move(91, true);
		expect(button("Position, key at 3.000 seconds")).toBe(key);
		drag.end(91);
		expect(change.mock.calls.map((args) => args.slice(1))).toEqual([[3]]);
	});

	it.each([
		[3, 42, 3],
		[4, -42, 1],
		[0, -92, 0],
	])(
		"aligns a block with %s seconds without resizing it",
		(time, pixels, start) => {
			const change = jest.fn();
			render(
				<Timeline
					tracks={[voice]}
					duration={8}
					time={time}
					onKeyframeChange={change}
				/>,
			);
			const drag = gesture(block());
			drag.move(pixels, true);
			expect(
				button(
					"Voice, Line, " +
						start.toFixed(3) +
						" to " +
						(start + 3).toFixed(3) +
						" seconds",
				),
			).toBeVisible();
			drag.end(pixels);
			expect(change.mock.calls.map((args) => args.slice(1))).toEqual([[start]]);
		},
	);

	it.each([
		["start", 42, 3, 2],
		["end", -92, 2, 1],
	] as const)(
		"snaps the %s handle while keeping its opposite edge fixed",
		(edge, pixels, at, duration) => {
			const change = jest.fn();
			render(
				<Timeline
					tracks={[voice]}
					time={3}
					duration={8}
					onKeyframeChange={change}
				/>,
			);
			const drag = gesture(block(), edge);
			drag.move(pixels, true);
			drag.end(pixels);
			expect(change.mock.calls.map((args) => args.slice(1))).toEqual([
				[at, duration],
			]);
		},
	);

	it("Control aligns keys, block bodies and handles to nearby block edges on their own track", () => {
		const change = jest.fn();
		const mixed = {
			...voice,
			keyframes: [...voice.keyframes, { id: "cue", time: 1 }],
		};
		render(
			<Timeline
				tracks={[mixed, tilt]}
				duration={8}
				time={4}
				onKeyframeChange={change}
			/>,
		);
		const cue = gesture(button("Voice, key at 1.000 seconds"));
		cue.move(242, true);
		cue.end(242);
		const move = gesture(block());
		move.move(42, true);
		move.end(42);
		const resize = gesture(block(), "end");
		resize.move(92, true);
		resize.end(92);
		expect(change.mock.calls.map((args) => args.slice(1))).toEqual([
			[6],
			[3],
			[2, 5],
		]);
	});

	it("fits a block into the nearest open gap, crossing neighbors but never resizing through them", () => {
		const change = jest.fn();
		const track = {
			...voice,
			allowBlockOverlap: false,
			keyframes: [
				...voice.keyframes,
				{ id: "intro", time: 0.5, duration: 1, draggable: false },
				{ id: "outro", time: 10, duration: 1 },
			],
		};
		render(
			<Timeline tracks={[track]} duration={12} onKeyframeChange={change} />,
		);
		const move = gesture(block(), undefined, 600);
		move.move(-100);
		expect(button("Voice, Line, 1.500 to 4.500 seconds")).toBeVisible();
		move.move(75);
		expect(button("Voice, Line, 3.000 to 6.000 seconds")).toBeVisible();
		move.move(230);
		move.end(230);
		const left = gesture(block(), "start", 600);
		left.move(-100);
		left.end(-100);
		const right = gesture(block(), "end", 600);
		right.move(280);
		right.end(280);
		expect(change.mock.calls.map((args) => args.slice(1))).toEqual([
			[7],
			[1.5, 3.5],
			[2, 4],
		]);
	});

	it("uses the intersection of available times for a group drag", () => {
		const change = jest.fn();
		const track = { ...voice, allowBlockOverlap: false };
		const other = {
			...track,
			id: "other",
			keyframes: [
				{ id: "short", time: 2, duration: 1 },
				{ id: "neighbor", time: 7, duration: 1 },
			],
		};
		render(
			<Timeline
				tracks={[{ ...camera, tracks: [track, other] }]}
				duration={10}
				onKeyframeChange={change}
			/>,
		);
		const group = gesture(
			button("Camera, key at 2.000 seconds"),
			undefined,
			500,
		);
		group.move(230);
		group.end(230);
		expect(change).toHaveBeenCalledWith(
			expect.objectContaining({
				row: expect.objectContaining({ id: "camera" }),
			}),
			8,
		);
	});

	it("uses the closer edge of a short block and ignores hidden ends of group markers", () => {
		const change = jest.fn();
		const track = {
			...voice,
			keyframes: [{ id: "short", time: 2, duration: 0.2 }],
		};
		render(
			<Timeline
				tracks={[{ ...camera, tracks: [track] }]}
				time={3}
				duration={8}
				onKeyframeChange={change}
			/>,
		);
		const drag = gesture(
			button("Camera · Voice, block, 2.000 to 2.200 seconds"),
		);
		drag.move(42, true);
		drag.end(42);
		const group = gesture(button("Camera, key at 2.000 seconds"));
		group.move(38, true);
		group.end(38);
		expect(change.mock.calls.map((args) => args[1])).toEqual([2.8, 2.76]);
	});

	it("toggles snapping mid-drag without another pointer movement and cancels cleanly", () => {
		const change = jest.fn();
		render(
			<Timeline
				tracks={[voice]}
				duration={8}
				time={4}
				onKeyframeChange={change}
			/>,
		);
		const marker = block();
		const drag = gesture(marker);
		drag.move(-42);
		fireEvent.keyDown(window, { key: "Control", ctrlKey: true });
		expect(button("Voice, Line, 1.000 to 4.000 seconds")).toBe(marker);
		fireEvent.keyUp(window, { key: "Control" });
		expect(button("Voice, Line, 1.160 to 4.160 seconds")).toBe(marker);
		fireEvent.keyDown(window, { key: "Escape" });
		drag.end(-42);
		expect(change).not.toHaveBeenCalled();
	});

	it("previews a move against the original lane scale past the end, then commits once without selecting", () => {
		const change = jest.fn();
		const select = jest.fn();
		render(
			<Timeline
				tracks={[voice]}
				duration={8}
				zoom={2}
				onKeyframeChange={change}
				onSelectionChange={select}
			/>,
		);
		const marker = block();
		const drag = gesture(marker);
		drag.move(250);
		drag.move(300);
		expect(button("Voice, Line, 8.000 to 11.000 seconds")).toBe(marker);
		expect(ruler()).toHaveAttribute("aria-valuemax", "11");
		expect(change).not.toHaveBeenCalled();
		drag.end(300);
		fireEvent.click(marker, { detail: 1 });
		expect(select).not.toHaveBeenCalled();
		expect(change.mock.calls).toEqual([
			[expect.objectContaining({ row: voice, time: 2 }), 8],
		]);
		expect(block()).toBe(marker);
	});

	it("resizes only enabled blocks, keeping the other edge stationary", () => {
		const change = jest.fn();
		render(
			<Timeline tracks={[voice]} duration={8} onKeyframeChange={change} />,
		);
		expect(
			button("Voice, block, 6.000 to 7.000 seconds").querySelector(
				"[data-timeline-edge]",
			),
		).toBeNull();
		const left = gesture(block(), "start");
		left.move(-200);
		expect(button("Voice, Line, 0.000 to 5.000 seconds")).toBeVisible();
		left.end(-200);
		const right = gesture(block(), "end");
		right.move(250);
		right.end(250);
		expect(change.mock.calls.map((args) => args.slice(1))).toEqual([
			[0, 5],
			[2, 8],
		]);
	});

	it("moves a collapsed group as one selection and clamps the start", () => {
		const change = jest.fn();
		render(
			<Timeline tracks={[camera]} duration={8} onKeyframeChange={change} />,
		);
		fireEvent.click(button("Collapse Camera"));
		const drag = gesture(button("Camera, key at 2.000 seconds"));
		drag.move(-150);
		drag.end(-150);
		expect(change).toHaveBeenCalledWith(
			expect.objectContaining({
				row: camera,
				time: 2,
				entries: [
					{ track: pan, keyframe: pan.keyframes[1] },
					{ track: tilt, keyframe: tilt.keyframes[0] },
				],
			}),
			0,
		);
	});

	it("respects pinned keys, click tolerance and Escape or pointer cancellation", () => {
		const change = jest.fn();
		const select = jest.fn();
		render(
			<Timeline
				tracks={[voice]}
				duration={8}
				onKeyframeChange={change}
				onSelectionChange={select}
			/>,
		);
		const pinned = button("Voice, key at 0.000 seconds");
		const locked = gesture(pinned);
		expect(pinned.setPointerCapture).not.toHaveBeenCalled();
		locked.end(50);
		const drag = gesture(block());
		drag.move(50);
		fireEvent.keyDown(window, { key: "Escape" });
		expect(block()).toBeVisible();
		drag.end(50);
		const interrupted = gesture(block());
		interrupted.move(50);
		fireEvent.pointerCancel(button("Voice, Line, 3.000 to 6.000 seconds"));
		const click = gesture(block());
		click.move(3);
		click.end(3);
		fireEvent.click(block(), { detail: 1 });
		expect(select).toHaveBeenCalledTimes(1);
		expect(change).not.toHaveBeenCalled();
	});
});

it("marks the playback end on the ruler and lanes without limiting edits to playback", () => {
	const { container, rerender } = render(
		<Timeline duration={4} tracks={[camera]} playbackEnd={3} />,
	);
	const insets = container.querySelectorAll(".oakd-timeline__inset");
	expect(insets.length).toBeGreaterThan(1);
	insets.forEach((lane) =>
		expect(lane.querySelector(".oakd-timeline__tail")).toHaveStyle({
			left: "60%",
		}),
	);
	fireEvent.click(button("Camera · Rotation, key at 5.000 seconds"));
	expect(ruler()).toHaveAttribute("aria-valuenow", "5");
	for (const playbackEnd of [undefined, -1, 5, 9, NaN]) {
		rerender(
			<Timeline duration={4} tracks={[camera]} playbackEnd={playbackEnd} />,
		);
		expect(container.querySelector(".oakd-timeline__tail")).toBeNull();
	}
});
