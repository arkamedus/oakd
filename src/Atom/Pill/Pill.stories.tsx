import React from "react";
import { Meta, StoryObj } from "@storybook/react";
import Space from "../Space/Space";
import Paragraph from "../Paragraph/Paragraph";
import Pill from "./Pill";
const meta: Meta<typeof Pill> = {
  title: "Design System/Atomic/Pill",
  component: Pill,
};
export default meta;
type Story = StoryObj<typeof Pill>;
export const Variations: Story = {
  render: () => (
    <Space direction="vertical" gap wide>
      <Paragraph>
        Inline <Pill size="small">text</Pill> and <Pill size="small" icon="Check">icon</Pill> pills.
      </Paragraph>
      <Space gap>
        {(["small", "default", "large"] as const).map((size) => (
          <Pill key={size} size={size} icon="Plus">
            <Paragraph>{size}</Paragraph>
          </Pill>
        ))}
      </Space>
      <Space gap>
        {(
          [
            "default",
            "primary",
            "active",
            "success",
            "warning",
            "danger",
            "ghost",
            "disabled",
          ] as const
        ).map((variant) => (
          <Pill key={variant} variant={variant} icon="Plus">
            <Paragraph>{variant}</Paragraph>
          </Pill>
        ))}
      </Space>
      <Pill wide>
        <Paragraph>Wide pill</Paragraph>
      </Pill>
    </Space>
  ),
};
