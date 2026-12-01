import React, { useEffect, useMemo, useState } from "react";
import "./DataTable.css";
import Col from "../../Layout/Column/Column";
import HorizontalScroll from "../HorizontalScroll/HorizontalScroll";
import Row from "../../Layout/Row/Row";
import ScrollArea from "../../Layout/ScrollArea/ScrollArea";
import Card from "../Card/Card";
import Icon from "../../Icon/Icon";
import Pagination from "../Pagination/Pagination";
import Paragraph from "../Paragraph/Paragraph";
import Select from "../Select/Select";
import Space from "../Space/Space";
import {
  DataTableProps,
  DataTableSort,
} from "./DataTable.types";

const normalizeSortValue = (
  value: string | number | boolean | Date | null | undefined,
) => (value instanceof Date ? value.getTime() : value);

const compareSortValues = (
  left: string | number | boolean | Date | null | undefined,
  right: string | number | boolean | Date | null | undefined,
) => {
  const a = normalizeSortValue(left);
  const b = normalizeSortValue(right);
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") {
    return Number(a) - Number(b);
  }
  return String(a).localeCompare(String(b), undefined, {
    numeric: true,
    sensitivity: "base",
  });
};

export default function DataTable<T>({
  fill = false,
  pagination = true,
  columns,
  rows,
  getRowId,
  title,
  icon = "Table",
  actions,
  filters,
  sort,
  defaultSort,
  onSortChange,
  page,
  defaultPage = 1,
  onPageChange,
  pageSize,
  defaultPageSize = 10,
  pageSizeOptions = [10, 25, 50],
  onPageSizeChange,
  totalRows,
  onRowActivate,
  rowAriaLabel,
  loading = false,
  empty,
  emptyTitle = "No results",
  emptyBody = "Try adjusting the current filters.",
  loadingContent = <Paragraph>Loading…</Paragraph>,
  className,
}: DataTableProps<T>) {
  const visibleColumns = columns.filter((column) => !column.hidden);
  const breakpoints = ["xs", "sm", "md", "lg", "xl"] as const;
  const columnSpans = visibleColumns.map(column => {
    let span = column.xs;
    return breakpoints.map(breakpoint => (span = column[breakpoint] ?? span));
  });
  const tableColumns = Object.fromEntries(breakpoints.map((breakpoint, index) => [
    `--oakd-table-columns-${breakpoint}`,
    columnSpans.map(spans => `minmax(min-content, ${spans[index]}fr)`).join(" "),
  ])) as React.CSSProperties;
  const sortableColumns = columns.filter(
    (column) => column.sortable && column.getSortValue,
  );
  const [internalSort, setInternalSort] = useState<DataTableSort | undefined>(
    defaultSort,
  );
  const [internalPage, setInternalPage] = useState(defaultPage);
  const [internalPageSize, setInternalPageSize] = useState(defaultPageSize);
  const activeSort = sort ?? internalSort;
  const activePageSize = pageSize ?? internalPageSize;
  const serverMode = totalRows !== undefined;

  const sortedRows = useMemo(() => {
    if (serverMode || !activeSort) return [...rows];
    const column = columns.find(
      (candidate) => candidate.id === activeSort.columnId,
    );
    if (!column?.getSortValue) return [...rows];
    return rows
      .map((row, originalIndex) => ({ row, originalIndex }))
      .sort((left, right) => {
        const compared = compareSortValues(
          column.getSortValue?.(left.row),
          column.getSortValue?.(right.row),
        );
        if (compared === 0) return left.originalIndex - right.originalIndex;
        return activeSort.direction === "asc" ? compared : -compared;
      })
      .map(({ row }) => row);
  }, [activeSort, columns, rows, serverMode]);

  const rowCount = totalRows ?? sortedRows.length;
  const maxPage = Math.max(1, Math.ceil(rowCount / activePageSize));
  const requestedPage = page ?? internalPage;
  const activePage = pagination ? Math.min(requestedPage, maxPage) : 1;
  const displayedRows = !pagination || serverMode
    ? sortedRows
    : sortedRows.slice(
        (activePage - 1) * activePageSize,
        activePage * activePageSize,
      );
  const start = rowCount ? (activePage - 1) * activePageSize + 1 : 0;
  const end = rowCount
    ? Math.min(start + displayedRows.length - 1, rowCount)
    : 0;

  const updatePage = (nextPage: number) => {
    if (page === undefined) setInternalPage(nextPage);
    onPageChange?.(nextPage);
  };
  const updatePageSize = (nextPageSize: number) => {
    if (pageSize === undefined) setInternalPageSize(nextPageSize);
    onPageSizeChange?.(nextPageSize);
    updatePage(1);
  };
  const updateSort = (nextSort: DataTableSort) => {
    if (sort === undefined) setInternalSort(nextSort);
    onSortChange?.(nextSort);
    updatePage(1);
  };

  useEffect(() => {
    if (!pagination || requestedPage <= maxPage) return;
    if (page === undefined) setInternalPage(maxPage);
    onPageChange?.(maxPage);
  }, [maxPage, onPageChange, page, requestedPage, pagination]);

  return (
    <Space className={["oakd-data-table", className].filter(Boolean).join(" ")} direction="vertical" gap wide fill={fill} noWrap>
      {title || actions ? (
        <Row gap wide>
          <Col xs={24} md={12}>
            {title ? (
              <Space gap align="center">
                <Icon name={icon} />
                <Paragraph>
                  <strong>{title}</strong>
                </Paragraph>
              </Space>
            ) : null}
          </Col>
          <Col xs={24} md={12}>
            <Space gap justify="end" align="center" wide>
              {actions}
            </Space>
          </Col>
        </Row>
      ) : null}

      {filters ? (
        <HorizontalScroll>
          <Space gap align="center">
            {filters}
          </Space>
        </HorizontalScroll>
      ) : null}

      {sortableColumns.length || (pagination && pageSizeOptions.length > 1) ? (
        <Row gap wide>
          <Col xs={24} md={12}>
            {sortableColumns.length ? (
              <Space gap align="center">
                <Select
                  value={activeSort?.columnId ?? ""}
                  placeholder={<Paragraph>Sort by</Paragraph>}
                  options={sortableColumns.map((column) => ({
                    value: column.id,
                    element: column.header,
                  }))}
                  onChange={(columnId) =>
                    updateSort({
                      columnId,
                      direction:
                        activeSort?.columnId === columnId
                          ? activeSort.direction
                          : "asc",
                    })
                  }
                />
                <Select
                  value={activeSort?.direction ?? "asc"}
                  disabled={!activeSort}
                  options={[
                    {
                      value: "asc" as const,
                      element: <Paragraph>Ascending</Paragraph>,
                    },
                    {
                      value: "desc" as const,
                      element: <Paragraph>Descending</Paragraph>,
                    },
                  ]}
                  onChange={(direction) => {
                    if (activeSort) updateSort({ ...activeSort, direction });
                  }}
                />
              </Space>
            ) : null}
          </Col>
          {pagination && <Col xs={24} md={12}>
            <Space gap justify="end" align="center" wide>
              <Paragraph>Rows per page</Paragraph>
              <Select
                value={activePageSize}
                options={pageSizeOptions.map((value) => ({
                  value,
                  element: <Paragraph>{value.toLocaleString()}</Paragraph>,
                }))}
                onChange={updatePageSize}
              />
            </Space>
          </Col>}
        </Row>
      ) : null}

      {loading ? (
        <Card pad wide variant="ghost" role="status" className="oakd-data-table__body">
          {loadingContent}
        </Card>
      ) : displayedRows.length || empty === null ? (
        <ScrollArea orientation="horizontal" wide className="oakd-data-table__body oakd-data-table__scroll">
          <table className="oakd-data-table__table" aria-label={title} style={tableColumns}>
            <thead className="oakd-data-table__header">
              <tr>
                {visibleColumns.map(column => (
                  <th key={column.id} scope="col">
                    <Space align="center" justify={column.align ?? "start"} wide>
                      {column.header}
                    </Space>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="oakd-data-table__rows">
              {displayedRows.map((row, pageIndex) => (
                <tr key={getRowId(row)}
                  className={onRowActivate ? "oakd-data-table__row--interactive" : undefined}
                  tabIndex={onRowActivate ? 0 : undefined}
                  aria-label={onRowActivate ? rowAriaLabel?.(row) : undefined}
                  onClick={onRowActivate ? () => onRowActivate(row) : undefined}
                  onKeyDown={onRowActivate ? event => {
                    if (event.target !== event.currentTarget) return;
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    onRowActivate(row);
                  } : undefined}
                >
                  {visibleColumns.map(column => (
                    <td key={column.id}>
                      <Space align="center" justify={column.align ?? "start"} wide>
                        {column.render(row, (activePage - 1) * activePageSize + pageIndex)}
                      </Space>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollArea>
      ) : (
        <Card pad wide variant="ghost" className="oakd-data-table__body">
          {empty ?? (
            <Space direction="vertical" gap wide>
              <Paragraph>
                <strong>{emptyTitle}</strong>
              </Paragraph>
              {emptyBody ? <Paragraph>{emptyBody}</Paragraph> : null}
            </Space>
          )}
        </Card>
      )}

      {pagination && <Row gap wide>
        <Col xs={24} md={12}>
          <Space align="center" wide fill>
            <Paragraph>
              {start.toLocaleString()}-{end.toLocaleString()} of{" "}
              {rowCount.toLocaleString()}
            </Paragraph>
          </Space>
        </Col>
        <Col xs={24} md={12}>
          <Space justify="end" align="center" wide>
            <Pagination
              maxPage={maxPage}
              currentPage={activePage}
              onPageChange={updatePage}
              count={5}
              showPreviousNext
              showNumbers
              showEllipsis
            />
          </Space>
        </Col>
      </Row>}
    </Space>
  );
}
