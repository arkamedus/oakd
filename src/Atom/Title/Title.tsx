import React from "react";
import { IconSizeContext } from "../../Icon/IconSizeContext";
import { TitleProps } from "./Title.types";
import "./Title.css";

const Title: React.FC<TitleProps> = ({
	id,
	children,
	style,
	size = "default",
	className,
	...rest
}) => {
	let classNames = [
		"oakd",
		"standardized-reset",
		"standardized-text",
		"title",
		`title-${size}`,
	];

	if (className) classNames.push(className);

	return (
		<h1
			{...rest}
			id={id}
			data-testid={"Title"}
			style={style}
			className={classNames.join(" ")}
		>
			<IconSizeContext.Provider value={size === "small" ? "default" : "large"}>
				{children}
			</IconSizeContext.Provider>
		</h1>
	);
};

export default Title;
