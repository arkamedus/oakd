import React, { useContext } from "react";
import { IconSizeContext } from "./IconSizeContext";
import { IconProps } from "./Icon.types";
import "./Icon.css";

const IconBase: React.FC<IconProps> = ({
	name: _name,
	style,
	size: requestedSize = "default",
	className = "",
	spin = false,
	flipH = false,
	flipV = false,
	rotation = 0,
	src,
	preserveColor = false,
	alt,
	role,
	"aria-label": ariaLabel,
	"aria-labelledby": ariaLabelledBy,
	"aria-hidden": ariaHidden,
	...props
}) => {
	const size = useContext(IconSizeContext) ?? requestedSize;
	const resolvedSrc =
		typeof src === "string"
			? src
			: (src as unknown as { default?: string })?.default || String(src || "");
	if (!resolvedSrc?.trim()) return null;
	const shouldRecolor = !preserveColor;
	const imageUrl = `url(${JSON.stringify(resolvedSrc)})`;
	const baseClass =
		`oakd standardized-reset standardized-text icon icon-${size} ${className} ${spin ? "spin" : ""}`.trim();
	const flipStyle: React.CSSProperties = flipH || flipV
		? { scale: `${flipH ? -1 : 1} ${flipV ? -1 : 1}` }
		: {};
	const recolorStyle: React.CSSProperties = {
		...style,
		...flipStyle,
		backgroundColor: style?.color || "currentColor",
		mask: `${imageUrl} no-repeat center/contain`,
		WebkitMask: `${imageUrl} no-repeat center/contain`,
	};
	const preserveColorStyle: React.CSSProperties = {
		...style,
		...flipStyle,
		backgroundColor: "transparent",
		backgroundImage: imageUrl,
		backgroundRepeat: "no-repeat",
		backgroundPosition: "center",
		backgroundSize: "contain",
		mask: undefined,
		WebkitMask: undefined,
	};
	const accessibleName = ariaLabel ?? alt;
	const isNamed = Boolean(accessibleName || ariaLabelledBy);
	const decorative =
		!isNamed && !role && !props.onClick && props.tabIndex === undefined;
	const icon = (
		<span
			data-testid="Icon"
			className={baseClass}
			style={shouldRecolor ? recolorStyle : preserveColorStyle}
			{...props}
			role={role ?? (isNamed ? "img" : undefined)}
			aria-label={accessibleName}
			aria-labelledby={ariaLabelledBy}
			aria-hidden={ariaHidden ?? (decorative ? true : undefined)}
		/>
	);
	return rotation ? (
		<span
			style={{
				display: "inline-flex",
				transform: `rotate(${rotation}deg)`,
				transformOrigin: "center",
			}}
		>
			{icon}
		</span>
	) : (
		icon
	);
};

export default IconBase;
