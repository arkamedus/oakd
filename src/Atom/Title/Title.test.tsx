import React from "react";
import { render, screen } from "@testing-library/react";
import Title from "./Title";
import Icon from "../../Icon/Icon";
import { IconFolder } from "../../Icon/Icons.bin";

describe("Title Component", () => {
  it.each(["small", "default", "large", "huge"] as const)("owns icon sizes for %s titles", (size) => {
    const NestedIcon = () => <Icon name="Check" size="small" spin />;
    const { container } = render(<>
      <Title size={size}>
        <Icon name="Note" />
        <strong><IconFolder /></strong>
        <NestedIcon />
      </Title>
      <Icon name="Check" size="small" />
    </>);
    const headingIcons = screen.getByRole("heading").querySelectorAll(".icon");
    expect(headingIcons).toHaveLength(3);
    headingIcons.forEach(icon => expect(icon).toHaveClass(size === "small" ? "icon-default" : "icon-large"));
    expect(container.querySelectorAll(".icon")[3]).toHaveClass("icon-small");
    expect(container.querySelector(".spin")).toBeInTheDocument();
  });

  it("renders heading content as an h1", () => {
    render(<Title>Project Overview</Title>);
    const heading = screen.getByRole("heading", { name: "Project Overview" });

    expect(heading.tagName).toBe("H1");
    expect(heading).toHaveClass("title-default");
  });

  it("applies size classes and forwards DOM attributes", () => {
    render(
      <Title size="large" id="project-title" aria-live="polite">
        Build Status
      </Title>,
    );

    const heading = screen.getByRole("heading", { name: "Build Status" });
    expect(heading).toHaveClass("title-large");
    expect(heading).toHaveAttribute("id", "project-title");
    expect(heading).toHaveAttribute("aria-live", "polite");
  });
});
