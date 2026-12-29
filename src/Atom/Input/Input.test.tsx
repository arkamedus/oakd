import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import Input from "./Input";
import { InputProps } from "./Input.types";

describe("Input Component", () => {
  let props: InputProps;

  beforeEach(() => {
    props = {
      type: "text",
      placeholder: "Search knowledge base",
      size: "default",
      className: "custom-input",
      style: { backgroundColor: "white" },
      disabled: false,
      error: false,
    };
  });

  const renderComponent = () => render(<Input {...props} />);

  it("commits once per controlled update without mirroring values into state", () => {
    const commits = jest.fn();
    const frame = (value: number) => (
      <React.Profiler id="input" onRender={commits}>
        <Input type="number" value={value} />
      </React.Profiler>
    );
    const { rerender } = render(frame(0));
    commits.mockClear();
    for (let i = 1; i <= 60; i++) rerender(frame(i / 60));
    expect(screen.getByRole("spinbutton")).toHaveValue(1);
    expect(commits).toHaveBeenCalledTimes(60);
  });

  it("holds a cleared number until blur, a new value, or a new type", () => {
    const { rerender } = render(<Input type="number" value={3} />);
    const input = screen.getByRole("spinbutton");
    const clear = () => fireEvent.change(input, { target: { value: "" } });
    clear();
    rerender(<Input type="number" value={3} />);
    expect(input).toHaveValue(null);
    fireEvent.blur(input);
    expect(input).toHaveValue(3);
    clear();
    rerender(<Input type="number" value={4} />);
    expect(input).toHaveValue(4);
    clear();
    rerender(<Input type="text" value={4} />);
    expect(input).toHaveValue("4");
  });

  it("retains the latest value when control is released and accepts further typing", () => {
    const { rerender } = render(<Input value="first" />);
    const input = screen.getByRole("textbox");
    rerender(<Input value="latest" />);
    rerender(<Input />);
    expect(input).toHaveValue("latest");
    fireEvent.change(input, { target: { value: "typed" } });
    expect(input).toHaveValue("typed");
    rerender(<Input value="controlled" />);
    rerender(<Input />);
    expect(input).toHaveValue("controlled");
  });

  it("supports uncontrolled typing and preserves native attributes", () => {
    props.name = "query";
    props.autoComplete = "off";
    renderComponent();

    const input = screen.getByPlaceholderText(
      "Search knowledge base",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "billing export" } });

    expect(input.value).toBe("billing export");
    expect(input).toHaveAttribute("name", "query");
    expect(input).toHaveAttribute("autocomplete", "off");
  });

  it("forwards input, focus, blur, and keyboard events", () => {
    props.onChange = jest.fn();
    props.onFocus = jest.fn();
    props.onBlur = jest.fn();
    props.onKeyDown = jest.fn();
    props.onKeyUp = jest.fn();
    props.onKeyPress = jest.fn();
    renderComponent();

    const input = screen.getByPlaceholderText("Search knowledge base");
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.keyPress(input, { key: "Enter", charCode: 13 });
    fireEvent.change(input, { target: { value: "renewal" } });
    fireEvent.keyUp(input, { key: "Enter" });
    fireEvent.blur(input);

    expect(props.onFocus).toHaveBeenCalled();
    expect(props.onKeyDown).toHaveBeenCalled();
    expect(props.onKeyPress).toHaveBeenCalled();
    expect(props.onChange).toHaveBeenCalled();
    expect(props.onKeyUp).toHaveBeenCalled();
    expect(props.onBlur).toHaveBeenCalled();
  });

  it("shows error state and clears it after the user edits the field", () => {
    props.error = true;
    renderComponent();

    const input = screen.getByPlaceholderText("Search knowledge base");
    expect(screen.getByTestId("InputContainer")).toHaveClass("input-error");
    expect(screen.getByTestId("InputError")).toHaveClass(
      "icon",
      "input-error-icon",
    );

    fireEvent.change(input, { target: { value: "fixed value" } });

    expect(screen.getByTestId("InputContainer")).not.toHaveClass("input-error");
    expect(screen.queryByTestId("InputError")).not.toBeInTheDocument();
  });

  it("disables editing when disabled", () => {
    props.disabled = true;
    props.onChange = jest.fn();
    const { rerender } = renderComponent();

    const input = screen.getByPlaceholderText("Search knowledge base");
    expect(input).toBeDisabled();
    expect(screen.getByTestId("InputContainer")).toHaveClass("input-disabled");
    expect(screen.getByTestId("InputContainer").className).not.toMatch(/type-/);
    fireEvent.change(input, { target: { value: "ignored" } });
    expect(props.onChange).not.toHaveBeenCalled();

    rerender(<Input {...props} disabled={false} />);
    expect(input).not.toBeDisabled();
    expect(screen.getByTestId("InputContainer")).not.toHaveClass("input-disabled");
  });
});

it("forwards native labeling, validation, autocomplete, and ref to the input", () => {
  const ref = React.createRef<HTMLInputElement>();
  render(<><label htmlFor="email">Email</label><Input ref={ref} id="email" name="email" type="email" required autoComplete="email" aria-describedby="email-help" /></>);
  const input = screen.getByLabelText("Email");
  expect(ref.current).toBe(input);
  expect(input.tagName).toBe("INPUT");
  expect(input).toBeRequired();
  expect(input).toHaveAttribute("autocomplete", "email");
  expect(input).toHaveAttribute("aria-describedby", "email-help");
});
