import { ImgHTMLAttributes } from "react";
import { CoreIconNameType } from "./Icons.bin";
import { CoreComponentSizeType } from "../Core/Core.types";

export interface IconProps extends ImgHTMLAttributes<HTMLImageElement> {
	name: CoreIconNameType;
	src?: string;
	size?: CoreComponentSizeType;
	spin?: boolean;
	flipH?: boolean;
	flipV?: boolean;
	rotation?: number;
	preserveColor?: boolean;
}

export interface IconStackProps {
	children?: React.ReactNode;
	className?: string;
	style?: React.CSSProperties;
}
