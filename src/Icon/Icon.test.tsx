import React from "react";
import { render } from "@testing-library/react";
import Icon, { IconStack } from "./Icon";
import { IconProps } from "./Icon.types";
import { CoreIconNameType, IconComment, IconTrash } from "./Icons.bin";

describe("Icon Component", () => {
  let props: IconProps;

  beforeEach(() => {
    props = {
      size: "default",
      name: "Comment",
      className: "custom-icon",
      style: { color: "blue" }
    };
  });

  const renderComponent = (name: CoreIconNameType, extraProps: Partial<IconProps> = {}) =>
    render(<Icon name={name} data-testid="Icon" {...extraProps} />);

  it("should render the Icon component", () => {
    const { getByTestId } = renderComponent("Comment");
    expect(getByTestId("Icon")).toBeInTheDocument();
  });

  it("should apply the correct size class", () => {
    const { getByTestId } = renderComponent("Trash", { size: "large" });
    expect(getByTestId("Icon")).toHaveClass("icon-large");
  });

  it("should apply custom class names", () => {
    const { getByTestId } = renderComponent("Comment", { className: "custom-icon" });
    expect(getByTestId("Icon")).toHaveClass("custom-icon");
  });

  it("should apply inline styles correctly", () => {
    const { getByTestId } = render(<Icon {...props} />);
    expect(getByTestId("Icon")).toHaveStyle("color: blue");
  });

  it("should render specific icon components correctly", () => {
    const { getByTestId } = render(<IconTrash data-testid="IconTrash" />);
    expect(getByTestId("IconTrash")).toBeInTheDocument();
  });

  it("should render different icons correctly", () => {
    const { getByTestId } = render(<IconComment data-testid="IconComment" />);
    expect(getByTestId("IconComment")).toBeInTheDocument();
  });

  it("should set the correct mask URL", () => {
    const { getByTestId } = renderComponent("Comment");
    const component = getByTestId("Icon");
    expect(component.getAttribute("style")).toContain("mask: url");
  });

  it("should log a warning if an invalid icon name is used", () => {
    console.warn = jest.fn();
    // @ts-ignore
    renderComponent("InvalidIcon");
    expect(console.warn).toHaveBeenCalledWith('Icon "InvalidIcon" not found.');
  });

  it("should render null if an invalid icon name is provided", () => {
    // @ts-ignore
    const { container } = renderComponent("InvalidIcon");
    expect(container.firstChild).toBeNull();
  });
});

describe("IconStack Component", () => {
  it("should render children inside IconStack", () => {
    const { getByTestId } = render(
      <IconStack data-testid="IconStack">
        <Icon name="Comment" />
        <Icon name="Trash" />
      </IconStack>
    );
    expect(getByTestId("IconStack")).toBeInTheDocument();
  });

  it("should apply custom class names to IconStack", () => {
    const { getByTestId } = render(
      <IconStack className="custom-stack" data-testid="IconStack" />
    );
    expect(getByTestId("IconStack")).toHaveClass("custom-stack");
  });

  it("should render multiple icons inside IconStack", () => {
    const { container } = render(
      <IconStack>
        <Icon name="Comment" />
        <Icon name="Trash" />
      </IconStack>
    );
    expect(container.querySelectorAll(".oakd.icon").length).toBe(2);
  });
});


it("uses alt text as the accessible name for CSS-rendered icons and hides decorative icons", () => {
  const { getByRole, getByTestId } = render(<><Icon name="Check" alt="Synced" /><Icon name="Angle" data-testid="decorative" /></>);
  expect(getByRole("img", { name: "Synced" })).not.toHaveAttribute("alt");
  expect(getByTestId("decorative")).toHaveAttribute("aria-hidden", "true");
});

describe("icon mirroring", () => {
  it.each([
    [true, false, "-1 1"],
    [false, true, "1 -1"],
    [true, true, "-1 -1"],
    [false, false, ""],
  ] as const)("supports flipH=%s and flipV=%s without leaking DOM props", (flipH, flipV, scale) => {
    const { getByTestId } = render(<Icon name="Comment" flipH={flipH} flipV={flipV} />);
    const icon = getByTestId("Icon");
    expect(icon.style.scale || "").toBe(scale);
    expect(icon).not.toHaveAttribute("flipH");
    expect(icon).not.toHaveAttribute("flipV");
  });

  it("combines named icon flips with rotation and spin", () => {
    const { getByTestId } = render(<IconComment flipH flipV rotation={90} spin />);
    const icon = getByTestId("Icon");
    expect(icon.style.scale).toBe("-1 -1");
    expect(icon).toHaveClass("spin");
    expect(icon.parentElement).toHaveStyle({ transform: "rotate(90deg)" });
  });
});
