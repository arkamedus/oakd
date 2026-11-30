import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { Modal } from "./Modal";
import { ModalProps } from "./Modal.types";
import Paragraph from "../Paragraph/Paragraph";
import Button from "../Button/Button";

describe("Modal Component", () => {
	let props: ModalProps;

	beforeEach(() => {
		props = {
			open: false,
			title: <Paragraph>Delete integration</Paragraph>,
			onClose: jest.fn(),
			children: (
				<Paragraph>
					Removing this integration will revoke all active tokens.
				</Paragraph>
			),
		};
	});

	const renderComponent = () => render(<Modal {...props} />);

	it("does not render when hidden", () => {
		const { container } = renderComponent();
		expect(container).toBeEmptyDOMElement();
	});

	it("renders accessible dialog content when visible", () => {
		props.open = true;
		renderComponent();

		expect(screen.getByRole("dialog")).toHaveAttribute("aria-modal", "true");
		expect(screen.getByText("Delete integration")).toBeInTheDocument();
		expect(
			screen.getByText(
				"Removing this integration will revoke all active tokens.",
			),
		).toBeInTheDocument();
	});

	it("closes from the overlay and close button, but not from the dialog body", () => {
		props.open = true;
		const { container } = renderComponent();

		const overlay = container.querySelector(
			".oakd-modal-backdrop",
		) as HTMLElement;
		fireEvent.click(screen.getByRole("dialog"));
		expect(props.onClose).not.toHaveBeenCalled();

		fireEvent.mouseDown(overlay);
		fireEvent.click(screen.getByRole("button", { name: "Close modal" }));

		expect(props.onClose).toHaveBeenCalledTimes(2);
	});
});

 it("uses full-width standard dividers only beside present header and footer slots", () => {
   const { rerender } = render(<Modal open title="Title" footer="Footer" onClose={() => undefined}>Body</Modal>);
   const dialog = screen.getByRole("dialog");
   expect(screen.getAllByRole("separator")).toHaveLength(2);
   for (const divider of screen.getAllByRole("separator")) {
     expect(divider).toHaveClass("oakd", "divider", "horizontal");
     expect(divider.parentElement).toBe(dialog);
   }
   rerender(<Modal open dismissible={false} onClose={() => undefined}>Body</Modal>);
   expect(screen.queryByRole("separator")).not.toBeInTheDocument();
 });

it("hides the empty header and its divider without disabling dismissal", () => {
  const onClose = jest.fn();
  const { container } = render(<Modal open showCloseButton={false} onClose={onClose}>Body</Modal>);
  expect(screen.queryByRole("button", { name: "Close modal" })).not.toBeInTheDocument();
  expect(container.querySelector(".oakd-modal__header")).not.toBeInTheDocument();
  expect(screen.queryByRole("separator")).not.toBeInTheDocument();
  fireEvent.keyDown(document, { key: "Escape" });
  fireEvent.mouseDown(container.querySelector(".oakd-modal-backdrop")!);
  expect(onClose).toHaveBeenCalledTimes(2);
});

it("retains supplied headings and the footer divider when the close button is hidden", () => {
  const { rerender, container } = render(<Modal open title="Title" footer="Footer" showCloseButton={false} onClose={() => undefined}>Body</Modal>);
  expect(container.querySelector(".oakd-modal__header")).toHaveTextContent("Title");
  expect(screen.getAllByRole("separator")).toHaveLength(2);
  rerender(<Modal open header={<Paragraph>Custom header</Paragraph>} showCloseButton={false} onClose={() => undefined}>Body</Modal>);
  expect(container.querySelector(".oakd-modal__header")).toHaveTextContent("Custom header");
  expect(screen.getAllByRole("separator")).toHaveLength(1);
  rerender(<Modal open footer="Footer" showCloseButton={false} onClose={() => undefined}>Body</Modal>);
  expect(container.querySelector(".oakd-modal__header")).not.toBeInTheDocument();
  expect(screen.getAllByRole("separator")).toHaveLength(1);
});

it.each([true, false])("keeps non-dismissible modals non-dismissible with showCloseButton=%s", showCloseButton => {
  const onClose = jest.fn();
  const { container } = render(<Modal open dismissible={false} showCloseButton={showCloseButton} onClose={onClose}>Body</Modal>);
  expect(screen.queryByRole("button", { name: "Close modal" })).not.toBeInTheDocument();
  fireEvent.keyDown(document, { key: "Escape" });
  fireEvent.mouseDown(container.querySelector(".oakd-modal-backdrop")!);
  expect(onClose).not.toHaveBeenCalled();
});

it("leaves focus unchanged on opening and restores it only on closing", () => {
  const firstClose = jest.fn();
  const nextClose = jest.fn();
  const view = (open: boolean, onClose = firstClose, dismissible = true) => <>
    <Button>Open</Button>
    <Modal open={open} onClose={onClose} dismissible={dismissible}><Button>Continue</Button></Modal>
  </>;
  const { rerender } = render(view(false));
  const opener = screen.getByRole("button", { name: "Open" });
  opener.focus();
  const restore = jest.spyOn(opener, "focus");
  rerender(view(true));
  expect(opener).toHaveFocus();
  expect(restore).not.toHaveBeenCalled();
  const action = screen.getByRole("button", { name: "Continue" });
  action.focus();
  rerender(view(true, nextClose, false));
  expect(action).toHaveFocus();
  expect(restore).not.toHaveBeenCalled();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(nextClose).not.toHaveBeenCalled();
  rerender(view(true, nextClose));
  fireEvent.keyDown(document, { key: "Escape" });
  expect(nextClose).toHaveBeenCalledTimes(1);
  expect(firstClose).not.toHaveBeenCalled();
  expect(action).toHaveFocus();
  rerender(view(false, nextClose));
  expect(opener).toHaveFocus();
  expect(restore).toHaveBeenCalledTimes(1);
});

it("focuses an explicit initial target only when opening", () => {
  const initialFocusRef = React.createRef<HTMLButtonElement>();
  const view = (open: boolean) => <Modal open={open} initialFocusRef={initialFocusRef} onClose={() => undefined}>
    <Button ref={initialFocusRef}>Initial</Button><Button>Other</Button>
  </Modal>;
  const { rerender } = render(view(true));
  expect(screen.getByRole("button", { name: "Initial" })).toHaveFocus();
  screen.getByRole("button", { name: "Other" }).focus();
  rerender(view(true));
  expect(screen.getByRole("button", { name: "Other" })).toHaveFocus();
  rerender(view(false));
  rerender(view(true));
  expect(screen.getByRole("button", { name: "Initial" })).toHaveFocus();
});

it("captures forward and backward Tab from outside and wraps at either boundary", () => {
  render(<><Button>Outside</Button><Modal open showCloseButton={false} onClose={() => undefined}>
    <Button disabled>Disabled</Button><Button hidden>Hidden</Button><Button tabIndex={-1}>Skipped</Button>
    <Button>First</Button><Button>Last</Button>
  </Modal></>);
  const outside = screen.getByRole("button", { name: "Outside" });
  const first = screen.getByRole("button", { name: "First" });
  const last = screen.getByRole("button", { name: "Last" });
  outside.focus();
  fireEvent.keyDown(document, { key: "Tab" });
  expect(first).toHaveFocus();
  fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
  expect(last).toHaveFocus();
  fireEvent.keyDown(document, { key: "Tab" });
  expect(first).toHaveFocus();
  outside.focus();
  fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
  expect(last).toHaveFocus();
});

it("focuses a dialog with no tabbable controls only when Tab is pressed", () => {
  render(<><Button>Outside</Button><Modal open showCloseButton={false} onClose={() => undefined}><Paragraph>Body</Paragraph></Modal></>);
  screen.getByRole("button", { name: "Outside" }).focus();
  const dialog = screen.getByRole("dialog");
  expect(dialog).not.toHaveFocus();
  fireEvent.keyDown(document, { key: "Tab" });
  expect(dialog).toHaveFocus();
  fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
  expect(dialog).toHaveFocus();
});
