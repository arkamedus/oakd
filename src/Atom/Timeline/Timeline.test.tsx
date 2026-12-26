import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import Page from "../../Layout/Page/Page";
import Row from "../../Layout/Row/Row";
import Col from "../../Layout/Column/Column";
import Timeline from "./Timeline";
import { TimelineGroup, TimelineTrack } from "./Timeline.types";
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
		expect(viewport).toContainElement(screen.getByText("Position"));
		expect(viewport).not.toContainElement(button("Fit"));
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
	it("passes playhead and pointer time to the right track actions", () => {
		const add = jest.fn();
		const empty = { ...pan, keyframes: [] };
		render(
			<Timeline
				tracks={[empty]}
				duration={4}
				time={1}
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
	it("targets the clicked lane or exact group marker without changing the selection", () => {
		const seek = jest.fn(),
			remove = jest.fn(),
			select = jest.fn();
		render(
			<Timeline
				duration={8}
				tracks={[camera]}
				time={1}
				onSelectionChange={select}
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
