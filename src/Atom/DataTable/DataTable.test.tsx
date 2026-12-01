import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import Paragraph from "../Paragraph/Paragraph";
import DataTable from "./DataTable";
import Content from "../../Layout/Content/Content";
import Card from "../Card/Card";

const columns = [
  {
    id: "name",
    header: <Paragraph>Name</Paragraph>,
    render: (row: { id: number; name: string }) => (
      <Paragraph>{row.name}</Paragraph>
    ),
    sortable: true,
    getSortValue: (row: { id: number; name: string }) => row.name,
    xs: 24 as const,
  },
];

it("shares responsive columns between headers and cells and excludes hidden columns", () => {
  const responsiveColumns = [
    { ...columns[0], xs: 24 as const, md: 12 as const },
    { ...columns[0], id: "owner", header: <Paragraph>Owner</Paragraph>, xs: 12 as const },
    { ...columns[0], id: "hidden", hidden: true },
  ];
  render(<DataTable columns={responsiveColumns}
    rows={[{ id: 1, name: "Alpha" }]} getRowId={row => row.id} />);
  const table = screen.getByRole("table");
  expect(table.style.getPropertyValue("--oakd-table-columns-xs")).toBe("minmax(min-content, 24fr) minmax(min-content, 12fr)");
  expect(table.style.getPropertyValue("--oakd-table-columns-lg")).toBe("minmax(min-content, 12fr) minmax(min-content, 12fr)");
  expect(screen.getAllByRole("columnheader")).toHaveLength(2);
  expect(screen.getAllByRole("cell")).toHaveLength(2);
});

it("renders semantic table headers and rows", () => {
  render(<DataTable title="Records" columns={columns}
    rows={[{ id: 1, name: "Alpha" }]} getRowId={row => row.id} pageSizeOptions={[10]} />);
  expect(screen.getByRole("table", { name: "Records" })).toContainElement(screen.getByRole("cell", { name: "Alpha" }));
  expect(screen.getByRole("columnheader", { name: "Name" })).toHaveAttribute("scope", "col");
});

it("activates interactive table rows from the keyboard", () => {
  const activate = jest.fn();
  render(
    <DataTable
      columns={columns}
      rows={[{ id: 1, name: "Alpha" }]}
      getRowId={(row) => row.id}
      pageSizeOptions={[10]}
      onRowActivate={activate}
      rowAriaLabel={(row) => `Open ${row.name}`}
    />,
  );

  const row = screen.getByRole("row", { name: "Open Alpha" });
  expect(row).toHaveClass("oakd-data-table__row--interactive");
  fireEvent.keyDown(row, { key: "Enter" });
  expect(activate).toHaveBeenCalledWith({ id: 1, name: "Alpha" });
});

it("sorts and paginates client rows from OakD controls", () => {
  render(
    <DataTable
      columns={columns}
      rows={[
        { id: 1, name: "B" },
        { id: 2, name: "A" },
      ]}
      getRowId={(row) => row.id}
      defaultPageSize={1}
      pageSizeOptions={[1, 2]}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Sort by" }));
  fireEvent.click(screen.getByRole("option", { name: "Name" }));
  expect(screen.getByText("A")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "2" }));
  expect(screen.getByText("B")).toBeInTheDocument();
});

it("renders loading and empty cards", () => {
  const { rerender } = render(
    <DataTable
      columns={columns}
      rows={[]}
      getRowId={(row) => row.id}
      pageSizeOptions={[10]}
      loading
    />,
  );
  expect(screen.getByRole("status")).toBeInTheDocument();
  rerender(
    <DataTable
      columns={columns}
      rows={[]}
      getRowId={(row) => row.id}
      pageSizeOptions={[10]}
    />,
  );
  expect(screen.getByText("No results")).toBeInTheDocument();
});

it("opts into fill with only the row list inside the scrolling region", () => {
  const { container, rerender } = render(
    <Content fill><Card fill>
      <DataTable fill columns={columns}
        rows={[{ id: 1, name: "Alpha" }, { id: 2, name: "Beta" }]}
        getRowId={(row) => row.id} defaultPageSize={1} pageSizeOptions={[1]} />
    </Card></Content>,
  );
  expect(container.querySelector(".oakd-data-table")).toHaveClass("fill", "nowrap");
  const list = container.querySelector(".oakd-data-table__rows");
  expect(list).toHaveClass("oakd-data-table__rows");
  expect(list).toContainElement(screen.getByText("Alpha"));
  expect(list).not.toContainElement(container.querySelector(".oakd-data-table__header"));
  expect(list).not.toContainElement(screen.getByRole("button", { name: "2" }));
  expect(container.querySelector(".oakd-data-table__scroll")).not.toContainElement(screen.getByRole("button", { name: "2" }));
  fireEvent.click(screen.getByRole("button", { name: "2" }));
  expect(list).toContainElement(screen.getByText("Beta"));
  rerender(<DataTable columns={columns} rows={[]} getRowId={(row) => row.id} />);
  expect(container.querySelector(".oakd-data-table")).not.toHaveClass("fill");
});

it("disables pagination without slicing rows or losing sorting", () => {
  const onPageChange = jest.fn();
  render(<DataTable columns={columns} rows={[{ id: 1, name: "B" }, { id: 2, name: "A" }]}
    getRowId={row => row.id} pagination={false} defaultPageSize={1} page={9} onPageChange={onPageChange} />);
  expect(screen.getAllByRole("cell")).toHaveLength(2);
  expect(screen.queryByText("Rows per page")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "2" })).not.toBeInTheDocument();
  expect(onPageChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Sort by" }));
  fireEvent.click(screen.getByRole("option", { name: "Name" }));
  expect(screen.getAllByRole("cell").map(cell => cell.textContent)).toEqual(["A", "B"]);
});

it("preserves column headers without rows when empty is null", () => {
  render(<DataTable columns={columns} rows={[]} getRowId={row => row.id} pagination={false} empty={null} />);
  expect(screen.getByRole("columnheader", { name: "Name" })).toBeInTheDocument();
  expect(screen.queryByText("No results")).not.toBeInTheDocument();
});
