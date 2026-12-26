import React, { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import Card from "../Card/Card";
import { clampFloatingPosition } from "../Dropdown/dropdownPlacement";

// The editor follows a moving key without remounting its input or stealing focus.
export default function TimelineEditor({
	anchor,
	children,
	onClose,
	label,
}: {
	anchor: React.RefObject<HTMLButtonElement>;
	children: React.ReactNode;
	onClose: () => void;
	label: string;
}) {
	const panel = useRef<HTMLDivElement>(null);
	// React capture includes child controls rendered in portals outside the panel.
	const insidePointer = useRef<PointerEvent | null>(null);
	useLayoutEffect(() => {
		const element = panel.current!;
		const place = () => {
			if (!anchor.current) return;
			const bounds = anchor.current.getBoundingClientRect();
			const { width, height } = element.getBoundingClientRect();
			const below = bounds.bottom + 8;
			const top =
				below + height > window.innerHeight ? bounds.top - height - 8 : below;
			const { x, y } = clampFloatingPosition(bounds.left, top, width, height);
			element.style.left = `${x}px`;
			element.style.top = `${y}px`;
		};
		place();
		window.addEventListener("resize", place);
		window.addEventListener("scroll", place, true);
		return () => {
			window.removeEventListener("resize", place);
			window.removeEventListener("scroll", place, true);
		};
	});
	useLayoutEffect(() => {
		panel.current?.focus({ preventScroll: true });
	}, []);
	useEffect(() => {
		const outside = (event: PointerEvent) => {
			if (
				event !== insidePointer.current &&
				!anchor.current?.contains(event.target as Node)
			)
				onClose();
		};
		document.addEventListener("pointerdown", outside);
		return () => document.removeEventListener("pointerdown", outside);
	}, [anchor, onClose]);
	return createPortal(
		<Card
			ref={panel}
			role="dialog"
			aria-label={label}
			tabIndex={-1}
			className="oakd-timeline__editor"
			onPointerDownCapture={(event) => {
				insidePointer.current = event.nativeEvent;
			}}
			onKeyDown={(event) => {
				const target = event.target as HTMLElement;
				if (
					event.key === "Escape" &&
					!event.defaultPrevented &&
					event.currentTarget.contains(target) &&
					!target.closest('[aria-expanded="true"]')
				) {
					event.stopPropagation();
					onClose();
					anchor.current?.focus();
				}
			}}
		>
			{children}
		</Card>,
		document.body,
	);
}
