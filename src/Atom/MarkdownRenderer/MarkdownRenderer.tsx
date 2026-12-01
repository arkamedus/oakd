import React from "react";
import Icon from "../../Icon/Icon";
import { CoreIconNameType } from "../../Icon/Icons.bin";
import Paragraph from "../Paragraph/Paragraph";
import Pill from "../Pill/Pill";
import Title from "../Title/Title";
import Space from "../Space/Space";
import CodeArea from "../CodeArea/CodeArea";
import DataTable from "../DataTable/DataTable";
import Divider from "../Divider/Divider";
import "./MarkdownRenderer.css";
import { MarkdownRendererProps } from "./MarkdownRenderer.types";
import {
  MarkdownBlock,
  MarkdownInline,
  MarkdownReferences,
  parseMarkdownBlocks,
  parseMarkdownInline,
  splitMarkdownSegments,
} from "./MarkdownRenderer.parser";

const safeHref = (href: string) =>
  /^(?:javascript|vbscript|data):/i.test(href.replace(/[\u0000-\u0020]/g, ""))
    ? undefined
    : href;

const renderInline = (
  nodes: MarkdownInline[],
): React.ReactNode[] =>
  nodes.map((node, index) => {
    switch (node.type) {
      case "text":
        return node.text;
      case "code":
        return (
          <Pill key={index} size="small">
            {node.text}
          </Pill>
        );
      case "break":
        return <br key={index} />;
      case "icon":
        return (
          <Icon
            key={index}
            name={node.name as CoreIconNameType}
            size="small"
          />
        );
      case "image":
        return (
          <img
            key={index}
            src={safeHref(node.href)}
            alt={node.text}
            title={node.title}
          />
        );
      case "link":
        return (
          <a key={index} href={safeHref(node.href)} title={node.title}>
            {renderInline(node.children)}
          </a>
        );
      case "del":
        return <del key={index}>{renderInline(node.children)}</del>;
      case "em":
        return <em key={index}>{renderInline(node.children)}</em>;
      case "strong":
        return (
          <strong key={index}>{renderInline(node.children)}</strong>
        );
    }
  });

const lastLeaf = (blocks: MarkdownBlock[]): MarkdownBlock | undefined => {
  const last = blocks[blocks.length - 1];
  if (last?.type === "quote") return lastLeaf(last.children) ?? last;
  if (last?.type === "list")
    return lastLeaf(last.items[last.items.length - 1] ?? []) ?? last;
  return last;
};

const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  markdown,
  content,
  isRendering = false,
  className = "",
  style,
}) => {
  const references: MarkdownReferences = new Map();
  const segments = splitMarkdownSegments(markdown ?? content ?? "").map(
    (segment) => ({
      think: segment.think,
      blocks: parseMarkdownBlocks(segment.text, references),
    }),
  );
  const finalBlocks =
    segments.filter((segment) => segment.blocks.length).slice(-1)[0]?.blocks ??
    [];
  const finalBlock = isRendering ? lastLeaf(finalBlocks) : undefined;
  const spinner = (
    <Icon
      key="streaming-spinner"
      name="Spinner"
      size="small"
      spin
    />
  );

  const renderBlocks = (blocks: MarkdownBlock[]): React.ReactNode[] =>
    blocks.map((block, index) => {
      const inline = (text: string) => (
        <>
          {renderInline(parseMarkdownInline(text, references))}
          {block === finalBlock && spinner}
        </>
      );
      switch (block.type) {
        case "paragraph":
          return <Paragraph key={index}>{inline(block.text)}</Paragraph>;
        case "heading":
          return (
            <React.Fragment key={index}>
              <Title size={block.level === 1 ? "large" : block.level === 2 ? "default" : "small"}>
                {inline(block.text)}
              </Title>
            </React.Fragment>
          );
        case "code":
          return (
            <React.Fragment key={index}>
              <CodeArea
                value={block.text}
                language={block.language}
                readOnly
                lineNumbers
                grow
              />
              {block === finalBlock && <Paragraph>{spinner}</Paragraph>}
            </React.Fragment>
          );
        case "table":
          return (
            <React.Fragment key={index}>
              <DataTable
                pagination={false}
                empty={null}
                columns={block.headers.map((header, column) => ({
                  id: String(column),
                  xs: 1,
                  align: block.align[column],
                  header: <Paragraph><strong>{renderInline(parseMarkdownInline(header, references))}</strong></Paragraph>,
                  render: (row: { id: number; cells: string[] }) => <Paragraph>{renderInline(parseMarkdownInline(row.cells[column], references))}</Paragraph>,
                }))}
                rows={block.rows.map((cells, id) => ({ id, cells }))}
                getRowId={row => row.id}
              />
              {block === finalBlock && <Paragraph>{spinner}</Paragraph>}
            </React.Fragment>
          );
        case "rule":
          return (
            <React.Fragment key={index}>
              <Divider />
              {block === finalBlock && <Paragraph>{spinner}</Paragraph>}
            </React.Fragment>
          );
        case "quote":
          return (
            <blockquote key={index} className="oakd-markdown-renderer__quote">
              <Space direction="vertical" gap>
                {renderBlocks(block.children)}
                {block === finalBlock && <Paragraph>{spinner}</Paragraph>}
              </Space>
            </blockquote>
          );
        case "list": {
          const List = block.ordered ? "ol" : "ul";
          return (
            <List
              key={index}
              start={block.ordered ? block.start : undefined}
              className="oakd standardized-text"
            >
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{renderBlocks(item)}</li>
              ))}
            </List>
          );
        }
      }
    });

  return (
    <div
      className={["oakd-markdown-renderer", className]
        .filter(Boolean)
        .join(" ")}
      style={style}
      data-testid="MarkdownRenderer"
    >
      <Space direction="vertical" gap>
        {segments.map((segment, index) =>
          segment.think ? (
            <blockquote key={index} className="oakd-markdown-renderer__think">
              <Space direction="vertical" gap>
                {renderBlocks(segment.blocks)}
              </Space>
            </blockquote>
          ) : (
            <React.Fragment key={index}>
              {renderBlocks(segment.blocks)}
            </React.Fragment>
          ),
        )}
        {isRendering && !finalBlock && <Paragraph>{spinner}</Paragraph>}
      </Space>
    </div>
  );
};

export default MarkdownRenderer;
