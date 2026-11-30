import React from "react";
import { Meta } from "@storybook/react";
import Dropdown from "./Dropdown";
import Button from "../Button/Button";
import Paragraph from "../Paragraph/Paragraph";
import Aspect from "../../Layout/Aspect/Aspect";
import Space from "../Space/Space";
import ActionList, { ActionListItem } from "../ActionList/ActionList";
import Content from "../../Layout/Content/Content";
import {
	IconCopy,
	IconLayers,
	IconPencil,
	IconTrash,
} from "../../Icon/Icons.bin";


const DropdownSizes = (props: React.ComponentProps<typeof Dropdown>) => (
  <Space direction="vertical" gap align="start">
    {(["small", "default", "large"] as const).map(size => (
      <Dropdown {...props} key={size} size={size} />
    ))}
  </Space>
);

const meta: Meta<typeof Dropdown> = {
	title: "Design System/Navigation/Dropdown",
	component: Dropdown,
	argTypes: {
		direction: {
			control: { type: "select" },
			options: ["bottom-left", "bottom-right", "top-left", "top-right"],
		},
	},
};
export default meta;

export const Default = () => (
	<DropdownSizes label="Row actions" triggerProps={{ "aria-label": "Row actions", title: "Row actions" }} closeOnSelect>
		<ActionList role="menu" divided={false}>
			<ActionListItem
				role="menuitem"
				leading={<IconPencil size="small" />}
				title={<Paragraph>Rename</Paragraph>}
				onClick={() => undefined}
			/>
			<ActionListItem
				role="menuitem"
				leading={<IconCopy size="small" />}
				title={<Paragraph>Duplicate</Paragraph>}
				onClick={() => undefined}
			/>
			<ActionListItem
				role="menuitem"
				leading={<IconTrash size="small" />}
				title={<Paragraph>Archive</Paragraph>}
				onClick={() => undefined}
			/>
		</ActionList>
	</DropdownSizes>
);

export const WithRichContent = () => (
	<DropdownSizes label="Project details">
		<Content pad>
			<Space direction="vertical" gap>
				<Paragraph>
					<strong>Marketing Site</strong>
				</Paragraph>
				<Paragraph>Owner: Growth team</Paragraph>
				<Paragraph>Last updated 2 hours ago</Paragraph>
			</Space>
		</Content>
	</DropdownSizes>
);
export const Positioned = () => (
	<Aspect ratio={"21x9"}>
		<Space wide fill justify={"end"}>
			<DropdownSizes direction={"bottom-right"} label="Overflow menu" closeOnSelect>
				<ActionList role="menu" divided={false}>
					<ActionListItem
						role="menuitem"
						leading={<IconCopy size="small" />}
						title={<Paragraph>Share</Paragraph>}
						onClick={() => undefined}
					/>
					<ActionListItem
						role="menuitem"
						leading={<IconLayers size="small" />}
						title={<Paragraph>Move</Paragraph>}
						onClick={() => undefined}
					/>
					<ActionListItem
						role="menuitem"
						leading={<IconTrash size="small" />}
						title={<Paragraph>Delete</Paragraph>}
						onClick={() => undefined}
					/>
				</ActionList>
			</DropdownSizes>
		</Space>
	</Aspect>
);

export const AlongsideButtons = () => (
  <Space direction="vertical" gap>
    {(["small", "default", "large"] as const).map(size => (
      <Space key={size} align="center" gap>
        <Button size={size}><Paragraph>Edit</Paragraph></Button>
        <Dropdown size={size} label={<Paragraph>View</Paragraph>}>
          <ActionList role="menu" divided={false}>
            <ActionListItem role="menuitem" title={<Paragraph>Overview</Paragraph>} />
          </ActionList>
        </Dropdown>
        <Button size={size}><Paragraph>Save</Paragraph></Button>
      </Space>
    ))}
  </Space>
);
