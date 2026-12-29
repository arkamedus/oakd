import React, { useLayoutEffect, useRef, useState } from "react";
import Content from "../../Layout/Content/Content";
import type { ScrollAreaHandle } from "../../Layout/ScrollArea/ScrollArea.types";

type Axis = "horizontal" | "vertical";

function Scrollbar({
	viewport,
	axis,
}: {
	viewport: HTMLDivElement;
	axis: Axis;
}) {
	const grab = useRef(0);
	const horizontal = axis === "horizontal";
	const size = horizontal ? viewport.clientWidth : viewport.clientHeight;
	const extent = horizontal ? viewport.scrollWidth : viewport.scrollHeight;
	const offset = horizontal ? "scrollLeft" : "scrollTop";
	const max = extent - size;
	if (max <= 0 || !size) return null;
	const value = viewport[offset];
	const length = Math.min(size, Math.max(18, (size * size) / extent));
	const travel = size - length;
	const position = (travel * value) / max;
	const coordinate = (event: React.PointerEvent<HTMLDivElement>) => {
		const rect = event.currentTarget.getBoundingClientRect();
		return horizontal ? event.clientX - rect.left : event.clientY - rect.top;
	};
	const move = (event: React.PointerEvent<HTMLDivElement>) => {
		if (travel > 0 && event.currentTarget.hasPointerCapture(event.pointerId))
			viewport[offset] = ((coordinate(event) - grab.current) * max) / travel;
	};
	return (
		<Content
			className="oakd-timeline__scrollbar"
			role="scrollbar"
			tabIndex={0}
			aria-orientation={axis}
			aria-label={`Timeline ${axis} scroll`}
			aria-controls={viewport.id}
			aria-valuemin={0}
			aria-valuemax={max}
			aria-valuenow={value}
			onPointerDown={(event) => {
				if (event.button !== 0) return;
				grab.current =
					event.target === event.currentTarget
						? length / 2
						: coordinate(event) - position;
				event.currentTarget.setPointerCapture(event.pointerId);
				move(event);
			}}
			onPointerMove={move}
			onKeyDown={(event) => {
				const targets: Record<string, number> = {
					Home: 0,
					End: max,
					PageDown: value + size,
					PageUp: value - size,
					[horizontal ? "ArrowLeft" : "ArrowUp"]: value - 40,
					[horizontal ? "ArrowRight" : "ArrowDown"]: value + 40,
				};
				if (targets[event.key] === undefined) return;
				event.preventDefault();
				viewport[offset] = Math.max(0, Math.min(max, targets[event.key]));
			}}
		>
			<Content
				className="oakd-timeline__thumb"
				style={
					horizontal
						? { width: length, left: position }
						: { height: length, top: position }
				}
			/>
		</Content>
	);
}

// The viewport owns scrolling, including touch, keyboard and two-axis wheel input.
// Only these controls need to render again as the tracks scroll.
function TimelineScrollbars({
	area,
}: {
	area: React.RefObject<ScrollAreaHandle>;
}) {
	const [, refresh] = useState(0);
	useLayoutEffect(() => {
		const viewport = area.current!.element!;
		const measure = () => refresh((n) => n + 1);
		measure();
		viewport.addEventListener("scroll", measure);
		const observer =
			typeof ResizeObserver !== "undefined"
				? new ResizeObserver(measure)
				: undefined;
		observer?.observe(viewport);
		observer?.observe(viewport.firstElementChild!);
		return () => {
			viewport.removeEventListener("scroll", measure);
			observer?.disconnect();
		};
	}, [area]);
	const viewport = area.current?.element;
	if (!viewport) return null;
	return (
		<>
			<Scrollbar viewport={viewport} axis="horizontal" />
			<Scrollbar viewport={viewport} axis="vertical" />
		</>
	);
}

export default React.memo(TimelineScrollbars);
