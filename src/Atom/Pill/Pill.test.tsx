import React from "react";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import Pill from "./Pill";
import Paragraph from "../Paragraph/Paragraph";
import { readFileSync } from "fs";
import { join } from "path";
import postcss from "postcss";

it.each([undefined, "Check"] as const)("stays inline inside a Paragraph with icon %s", (icon) => {
  const { container } = render(<Paragraph>Before <Pill size="small" icon={icon}>Ready</Pill> after</Paragraph>);
  const pill = screen.getByText("Ready");
  expect(pill.tagName).toBe("SPAN");
  expect(pill).toHaveClass("size-small");
  expect(pill.querySelector("div,p")).toBeNull();
  expect(container.querySelectorAll("p")).toHaveLength(1);
  expect(pill.parentElement).toHaveTextContent("Before Ready after");
  if (icon) expect(pill.querySelector(".icon")).toHaveClass("icon-small");
});

const styles = postcss.parse(
  readFileSync(join(__dirname, "../../index.css"), "utf8") +
  readFileSync(join(__dirname, "Pill.css"), "utf8"),
);

it.each([
  "default", "primary", "active", "success", "warning", "danger", "ghost", "disabled",
] as const)("applies matching %s surface tokens to nested Paragraphs", (variant) => {
  render(<Pill variant={variant}><Paragraph>Status</Paragraph></Pill>);
  const paragraph = screen.getByText("Status");
  const pill = paragraph.closest(".oakd-pill")!;
  const colors: string[] = [];
  const backgrounds: string[] = [];
  styles.walkRules(rule => {
    if (rule.parent?.type !== "root") return;
    if (paragraph.matches(rule.selector)) {
      rule.walkDecls("color", decl => { colors.push(decl.value); });
    }
    if (pill.matches(rule.selector)) {
      rule.walkDecls(/^background(?:-color)?$/, decl => { backgrounds.push(decl.value); });
    }
  });
  expect(colors[colors.length - 1]).toBe(`var(--oakd-card-${variant}-text)`);
  expect(backgrounds[backgrounds.length - 1]).toBe(`var(--oakd-card-${variant}-color)`);
});

it("renders as a static OakD surface rather than a button", () => {
  render(
    <Pill size="large" variant="success" wide>
      Status
    </Pill>,
  );
  const pill = screen.getByText("Status").closest(".oakd-pill");
  expect(pill?.tagName).toBe("SPAN");
  expect(pill).toHaveClass("oakd-pill--large", "type-success", "wide");
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});
