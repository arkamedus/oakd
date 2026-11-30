import React, { useEffect, useRef } from "react";
import Button from "../Button/Button";
import Card from "../Card/Card";
import Divider from "../Divider/Divider";
import Space from "../Space/Space";
import Content from "../../Layout/Content/Content";
import "./Modal.css";
import { ModalProps } from "./Modal.types";

const Modal = ({
	open,
	title,
	header,
	footer,
	onClose,
	children,
	className,
	style,
	closeButtonLabel = "Close modal",
	showCloseButton = true,
	size = "default",
	dismissible = true,
	bodyScroll = true,
	initialFocusRef,
}: ModalProps) => {
	const dialogRef = useRef<HTMLDivElement>(null);
	const initialFocus = useRef(initialFocusRef);
	useEffect(() => {
		initialFocus.current = initialFocusRef;
	}, [initialFocusRef]);

	useEffect(() => {
		if (!open) return;
		const previousFocus = document.activeElement as HTMLElement | null;
		initialFocus.current?.current?.focus();
		return () => {
			if (previousFocus?.isConnected) previousFocus.focus();
		};
	}, [open]);

	useEffect(() => {
		if (!open) return;
		const dialog = dialogRef.current;
		const selector =
			'button, [href], input, select, textarea, [tabindex]';

		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape" && dismissible) {
				event.preventDefault();
				onClose();
				return;
			}
			if (event.key !== "Tab" || !dialog) return;
			const focusable = Array.from(
				dialog.querySelectorAll<HTMLElement>(selector),
			).filter(element => {
				if (element.tabIndex < 0 || element.matches(":disabled") || element.closest("[hidden], [inert]")) return false;
				for (let node: HTMLElement | null = element; node; node = node.parentElement) {
					const style = getComputedStyle(node);
					if (style.display === "none" || style.visibility === "hidden") return false;
					if (node === dialog) break;
				}
				return true;
			});
			if (!focusable.length) {
				event.preventDefault();
				dialog.focus();
				return;
			}
			const first = focusable[0];
			const last = focusable[focusable.length - 1];
			if (!dialog.contains(document.activeElement) || document.activeElement === dialog || !focusable.includes(document.activeElement as HTMLElement)) {
				event.preventDefault();
				(event.shiftKey ? last : first).focus();
			} else if (event.shiftKey && document.activeElement === first) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && document.activeElement === last) {
				event.preventDefault();
				first.focus();
			}
		};
		document.addEventListener("keydown", handleKeyDown);
		return () => {
			document.removeEventListener("keydown", handleKeyDown);
		};
	}, [dismissible, onClose, open]);

	if (!open) return null;
	const renderedHeader = header ?? title;
	const hasCloseButton = dismissible && showCloseButton;
	const hasHeader = Boolean(renderedHeader) || hasCloseButton;

	return (
		<Content
			className="oakd-modal-backdrop"
			onMouseDown={(event) => {
				if (dismissible && event.target === event.currentTarget) onClose();
			}}
		>
			<Card
				ref={dialogRef}
				role="dialog"
				aria-modal="true"
				aria-label={typeof title === "string" ? title : undefined}
				tabIndex={-1}
				className={["oakd", "oakd-modal", `oakd-modal--${size}`, className]
					.filter(Boolean)
					.join(" ")}
				style={style}
			>
				{hasHeader ? (
					<Content className="oakd-modal__header" wide pad>
						<Space align="center" justify="between" gap wide noWrap>
							<Content className="oakd-modal__heading" grow>
								{renderedHeader}
							</Content>
							{hasCloseButton ? (
								<Button
									size="small"
									icon="X"
									variant="ghost"
									aria-label={closeButtonLabel}
									onClick={onClose}
								/>
							) : null}
						</Space>
					</Content>
				) : null}
				{hasHeader ? <Divider /> : null}
				<Content
					className={[
						"oakd-modal__body",
						bodyScroll && "oakd-modal__body--scroll",
					]
						.filter(Boolean)
						.join(" ")}
					pad
				>
					{children}
				</Content>
				{footer ? <Divider /> : null}
				{footer ? (
					<Content className="oakd-modal__footer" wide pad>
						<Space align="center" justify="end" gap wide>
							{footer}
						</Space>
					</Content>
				) : null}
			</Card>
		</Content>
	);
};

export { Modal };
