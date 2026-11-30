import React, { useState } from "react";
import { Meta, StoryObj } from "@storybook/react";
import ThumbnailGrid from "./ThumbnailGrid";
import { ThumbnailGridProps } from "./ThumbnailGrid.types";
import ContentRail from "../../Layout/ContentRail/ContentRail";
import Icon from "../../Icon/Icon";

const meta: Meta<ThumbnailGridProps<string>> = {
	title: "Design System/Atomic/ThumbnailGrid",
	component: ThumbnailGrid,
	args: {
		columns: 3,
		items: [
			{ id: "models", value: "models", title: "Models", preview: <Icon name="Folder" size="large" /> },
			{ id: "materials", value: "materials", title: "Materials", preview: <Icon name="Folder" size="large" /> },
			{ id: "textures", value: "textures", title: "Textures", preview: <Icon name="Folder" size="large" /> },
			{ id: "archive", value: "archive", title: "Archive", preview: <Icon name="Folder" size="large" />, disabled: true },
			{ id: "uploads", value: "uploads", title: "Uploads", loading: true },
		],
	},
};

export default meta;
type Story = StoryObj<ThumbnailGridProps<string>>;

export const Default: Story = {
	render: function Render(args) {
		const [value, setValue] = useState("models");
		return (
			<ContentRail size="small" gutter={false}>
				<ThumbnailGrid
					{...args}
					value={value}
					onChange={(nextValue, item) => {
						setValue(nextValue);
						args.onChange?.(nextValue, item);
					}}
				/>
			</ContentRail>
		);
	},
};
