import React from "react";
import { CoreComponentSizeType } from "../../Core/Core.types";

export type ModalSize = Exclude<CoreComponentSizeType, "huge"> | "viewport";

export interface ModalProps {
	open: boolean;
	title?: React.ReactNode;
	header?: React.ReactNode;
	footer?: React.ReactNode;
	children?: React.ReactNode;
	onClose: () => void;
	className?: string;
	style?: React.CSSProperties;
	closeButtonLabel?: string;
	/** Show the header close button when dismissible. Defaults to true. */
	showCloseButton?: boolean;
	size?: ModalSize;
	dismissible?: boolean;
	bodyScroll?: boolean;
	/** Optional element to focus on opening. Otherwise focus remains unchanged until keyboard navigation. */
	initialFocusRef?: React.RefObject<HTMLElement>;
}
