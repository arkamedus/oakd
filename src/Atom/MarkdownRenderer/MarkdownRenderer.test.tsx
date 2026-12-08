import React from "react";
import { render, screen } from "@testing-library/react";
import MarkdownRenderer from "./MarkdownRenderer";

describe("MarkdownRenderer Component", () => {
  it.each(["---", "***", "___", "- - -"])("renders %s as an OakD Divider", (rule) => {
    render(<MarkdownRenderer markdown={`Before\n\n${rule}\n\nAfter`} />);
    expect(screen.getByRole("separator")).toHaveClass("oakd", "divider", "horizontal");
  });

  it("distinguishes a heading underline from a separated divider", () => {
    render(<MarkdownRenderer markdown={"Heading\n---\n\nParagraph\n\n---"} />);
    expect(screen.getByRole("heading", { name: "Heading" })).toHaveClass("title-default");
    expect(screen.getAllByRole("separator")).toHaveLength(1);
  });

  it.each([1, 2, 3, 4, 5, 6])("matches the streaming spinner to level %s title height", (level) => {
    const { container } = render(<MarkdownRenderer markdown={`${"#".repeat(level)} Loading`} isRendering />);
    expect(container.querySelector(".spin")).toHaveClass(level <= 2 ? "icon-large" : "icon-default");
  });

  it.each(["-", "1."])(
    "preserves three nested levels and sibling items for %s lists",
    (marker) => {
      const indent = " ".repeat(marker.length + 1);
      const { container } = render(
        <MarkdownRenderer
          markdown={`${marker} Parent\n${indent}${marker} Child\n${indent}${indent}${marker} Grandchild\n${indent}${marker} Sibling\n${marker} Next`}
        />,
      );
      const tag = marker === "-" ? "ul" : "ol";
      const root = container.querySelector(tag)!;
      expect(root.children).toHaveLength(2);
      expect(root.querySelector(`li > ${tag}`)?.children).toHaveLength(2);
      expect(root.querySelector(`li > ${tag} > li > ${tag}`)).toHaveTextContent(
        "Grandchild",
      );
      expect(root.lastElementChild).toHaveTextContent("Next");
    },
  );

  it("preserves mixed nested lists and puts the streaming loader on the final nested item", () => {
    const { container } = render(
      <MarkdownRenderer
        content={"1. Parent\n   - Child\n     1. Last"}
        isRendering
      />,
    );
    const last = container.querySelector("ol > li > ul > li > ol > li")!;
    expect(last).toHaveTextContent("Last");
    expect(last.querySelector('[data-testid="Icon"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-testid="Icon"]')).toHaveLength(1);
  });

  it("uses shared OakD typography for ordered and unordered list markers", () => {
    render(<MarkdownRenderer markdown={"- Bullet\n\n1. First\n2. Second"} />);
    const lists = screen.getAllByRole("list");
    expect(lists.map((list) => list.tagName)).toEqual(["UL", "OL"]);
    lists.forEach((list) =>
      expect(list).toHaveClass("oakd", "standardized-text"),
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it.each([1, 2, 3, 4, 5, 6])(
    "matches icons to level %s title height and keeps body icons small",
    (level) => {
      const { container } = render(
        <MarkdownRenderer
          markdown={`${"#".repeat(level)} [icon:Check] Done =D\n\nBody [icon:Check]`}
        />,
      );
      const heading = screen.getByRole("heading");
      expect(heading).toHaveClass(`title-${level === 1 ? "large" : level === 2 ? "default" : "small"}`);
      expect(heading.querySelectorAll(level <= 2 ? ".icon-large" : ".icon-default")).toHaveLength(2);
      expect(container.querySelector("p .icon")).toHaveClass("icon-small");
    },
  );

  it("renders headings and inline formatting", () => {
    render(<MarkdownRenderer markdown={"# Hello\n\nThis is **bold** text."} />);
    expect(screen.getByText("Hello")).toBeInTheDocument();
    expect(screen.getByText("bold").tagName).toBe("STRONG");
  });

  it("renders code blocks through CodeArea", () => {
    render(<MarkdownRenderer markdown={"```\nconst answer = 42;\n```"} />);
    expect(screen.getByTestId("CodeAreaTextarea")).toHaveValue(
      "const answer = 42;",
    );
  });

  it("renders think sections, inline icons, and loader state", () => {
    render(
      <MarkdownRenderer
        content={"<|THINK|>Review [icon:Bulb]\n<|ASSISTANT|>Done =D"}
        isRendering
      />,
    );

    expect(screen.getByText("Review")).toBeInTheDocument();
    expect(screen.getAllByTestId("Icon").length).toBeGreaterThan(1);
  });

  it("attaches the loader to the last list item while rendering", () => {
    const { container } = render(
      <MarkdownRenderer content={"- First item\n- Second item"} isRendering />,
    );

    const listItems = container.querySelectorAll("li");
    expect(listItems).toHaveLength(2);
    expect(listItems[1].querySelector('[data-testid="Icon"]')).not.toBeNull();
  });

  it("attaches the loader to the final block in mixed streamed content", () => {
    const { container } = render(
      <MarkdownRenderer
        content={`<|THINK|>Streaming partial reasoning...
<|ASSISTANT|>Drafting the visible answer
- asd
- asd

whasd`}
        isRendering
      />,
    );

    const listItems = container.querySelectorAll("li");
    expect(listItems[1].querySelector('[data-testid="Icon"]')).toBeNull();
    const paragraphs = Array.from(container.querySelectorAll("p"));
    const lastParagraph = paragraphs[paragraphs.length - 1];
    expect(lastParagraph).toHaveTextContent("whasd");
    expect(lastParagraph.querySelector('[data-testid="Icon"]')).not.toBeNull();
  });
});

it.each(["", "text", "unknown"])("leaves %s fences uncolored", (language) => {
  const source = 'const status = "ready";\nconsole.log(status);';
  const { container } = render(
    <MarkdownRenderer markdown={"```" + language + "\n" + source + "\n```"} />,
  );
  expect(screen.getByTestId("CodeAreaTextarea")).toHaveValue(source);
  expect(
    container.querySelector('.codearea-highlight [class^="tok-"]'),
  ).toBeNull();
});

it.each([
  ["javascript", "const status = true;", ".tok-keyword", "const"],
  ["python", "def ready(): return True", ".tok-keyword", "def"],
  ["py", "print(True)", ".tok-builtin", "print"],
  ["js", "const status = true;", ".tok-keyword", "const"],
  ["typescript", "type Status = string;", ".tok-keyword", "type"],
  ["ts", "type Status = string;", ".tok-keyword", "type"],
  ["bash", 'echo "ready"', ".tok-builtin", "echo"],
  ["go", "package main", ".tok-keyword", "package"],
  ["fortran", "program status", ".tok-keyword", "program"],
  ["css", ".status { display: grid; }", ".tok-keyword", "display"],
  ["json", '{"status": "ready"}', ".tok-type", '"status"'],
])("uses %s fence rules", (language, source, selector, token) => {
  const { container } = render(
    <MarkdownRenderer markdown={"```" + language + "\n" + source + "\n```"} />,
  );
  expect(container.querySelector(selector)).toHaveTextContent(token);
  expect(screen.getByTestId("CodeAreaTextarea")).toHaveValue(source);
});

it("uses the declared language even when the content resembles another language", () => {
  const { container } = render(
    <MarkdownRenderer
      markdown={'```json\nconst status = "ready";\nconsole.log(status);\n```'}
    />,
  );
  expect(container.querySelector(".tok-keyword")).toBeNull();
  expect(container.querySelector(".tok-builtin")).toBeNull();
  expect(container.querySelector(".tok-string")).toHaveTextContent('"ready"');
});

it.each([
  ["*italic*", "em", "italic"],
  ["_italic_", "em", "italic"],
  ["**bold**", "strong", "bold"],
  ["__bold__", "strong", "bold"],
  ["***both***", "em > strong", "both"],
  ["**bold and _italic_**", "strong > em", "italic"],
  ["*italic and **bold***", "em > strong", "bold"],
  ["pre*middle*post", "em", "middle"],
])("renders emphasis in %s", (markdown, selector, expected) => {
  const { container } = render(<MarkdownRenderer markdown={markdown} />);
  expect(container.querySelector(selector)).toHaveTextContent(expected);
});

it("keeps intraword underscores and escaped punctuation literal", () => {
  const { container } = render(
    <MarkdownRenderer
      markdown={String.raw`pre_middle_post \*literal\* \_literal\_ \[icon:Check]`}
    />,
  );
  expect(container.querySelector("em,strong")).toBeNull();
  expect(container.querySelector("p")).toHaveTextContent(
    "pre_middle_post *literal* _literal_ [icon:Check]",
  );
  expect(screen.queryByTestId("Icon")).not.toBeInTheDocument();
});

it("requires the parent marker's full width for nested items", () => {
  const { container } = render(
    <MarkdownRenderer
      markdown={"10. Parent\n   - Outside\n\n10. Parent\n    - Inside"}
    />,
  );
  const ordered = container.querySelectorAll("ol");
  expect(ordered[0].querySelector("ul")).toBeNull();
  expect(ordered[1].querySelector("li > ul")).toHaveTextContent("Inside");
});

it("supports numbered lists with parentheses and preserves starting numbers", () => {
  const { container } = render(
    <MarkdownRenderer markdown={"5) Five\n6) Six\n\n10. Ten\n11. Eleven"} />,
  );
  expect(container.querySelectorAll("ol")[0]).toHaveAttribute("start", "5");
  expect(container.querySelectorAll("ol")[1]).toHaveAttribute("start", "10");
});

it("keeps wrapped lines, additional paragraphs and fenced code inside list items", () => {
  const { container } = render(
    <MarkdownRenderer
      markdown={
        "- First line\n  continued line\n\n  Another paragraph\n\n  ```js\n  const count = 1;\n  ```\n- Second item"
      }
    />,
  );
  const list = container.querySelector("ul")!;
  expect(list.children).toHaveLength(2);
  expect(list.children[0].querySelectorAll("p")).toHaveLength(2);
  expect(list.children[0]).toHaveTextContent("First line continued line");
  expect(list.children[0]).toContainElement(
    screen.getByTestId("CodeAreaTextarea"),
  );
  expect(screen.getByTestId("CodeAreaTextarea")).toHaveValue(
    "const count = 1;",
  );
});

it("supports loose list items and lazy paragraph continuation", () => {
  const { container } = render(
    <MarkdownRenderer markdown={"- First\ncontinued\n\n- Second\n\nOutside"} />,
  );
  expect(container.querySelector("ul")?.children).toHaveLength(2);
  expect(container.querySelector("li")).toHaveTextContent("First continued");
  expect(screen.getByText("Outside").closest("li")).toBeNull();
});

it("supports reference links, formatted labels, titles and balanced URL parentheses", () => {
  render(
    <MarkdownRenderer
      markdown={
        '[**Guide**][docs] and [docs][] and [docs]\n\n[direct _link_](https://example.com/a_(b) "Title")\n\n[docs]: https://example.com/reference "Reference"'
      }
    />,
  );
  expect(screen.getByRole("link", { name: "Guide" })).toHaveAttribute(
    "href",
    "https://example.com/reference",
  );
  expect(
    screen.getByRole("link", { name: "Guide" }).querySelector("strong"),
  ).toHaveTextContent("Guide");
  expect(screen.getAllByRole("link", { name: "docs" })).toHaveLength(2);
  const link = screen.getByRole("link", { name: "direct link" });
  expect(link).toHaveAttribute("href", "https://example.com/a_(b)");
  expect(link).toHaveAttribute("title", "Title");
  expect(link.querySelector("em")).toHaveTextContent("link");
});

it("supports image references and escaped parentheses in link destinations", () => {
  render(
    <MarkdownRenderer
      markdown={
        "![**Preview**][image]\n\n[open](https://example.com/a\\(b\\))\n\n[image]: /preview.png"
      }
    />,
  );
  expect(screen.getByRole("img", { name: "Preview" })).toHaveAttribute(
    "src",
    "/preview.png",
  );
  expect(screen.getByRole("link", { name: "open" })).toHaveAttribute(
    "href",
    "https://example.com/a(b)",
  );
});

it("keeps unsafe link destinations inert", () => {
  render(<MarkdownRenderer markdown="[unsafe](javascript:alert(1))" />);
  expect(screen.getByText("unsafe")).not.toHaveAttribute("href");
});

it("renders nested blockquotes and lists within quotes", () => {
  const { container } = render(
    <MarkdownRenderer markdown={"> Outer\n>\n> > Inner\n>\n> - Item"} />,
  );
  expect(container.querySelector("blockquote blockquote")).toHaveTextContent(
    "Inner",
  );
  expect(container.querySelector("blockquote ul li")).toHaveTextContent("Item");
});

it("supports underlined headings and large heading icons", () => {
  render(
    <MarkdownRenderer
      markdown={"[icon:Check] Heading\n===\n\nSubheading\n---"}
    />,
  );
  expect(screen.getAllByRole("heading")).toHaveLength(2);
  expect(
    screen.getByRole("heading", { name: "Heading" }).querySelector(".icon"),
  ).toHaveClass("icon-large");
});

it.each([
  ["    const value = 1;\n    next();", "const value = 1;\nnext();"],
  ["~~~js\nconst value = 1;\n~~~", "const value = 1;"],
  ["'''js\nconst value = 1;\n'''", "const value = 1;"],
  ["''''\n'''\n```\n~~~~\n''''", "'''\n```\n~~~~"],
  ["````js\n```\nconst value = 1;\n````", "```\nconst value = 1;"],
])(
  "renders code blocks without interpreting their contents: %s",
  (markdown, expected) => {
    render(<MarkdownRenderer markdown={markdown} />);
    expect(screen.getByTestId("CodeAreaTextarea")).toHaveValue(expected);
  },
);

it("preserves custom tokens inside single-quote fences and resumes assistant text afterward", () => {
  const { container } = render(<MarkdownRenderer content={"<|THINK|>'''js\n<|ASSISTANT|>[icon:Check] =D\n'''\n<|ASSISTANT|>Done"} />);
  expect(screen.getByTestId("CodeAreaTextarea")).toHaveValue("<|ASSISTANT|>[icon:Check] =D");
  expect(container.querySelector("blockquote")).toContainElement(screen.getByTestId("CodeAreaTextarea"));
  expect(screen.getByText("Done").closest("blockquote")).toBeNull();
  expect(screen.queryByTestId("Icon")).not.toBeInTheDocument();
});

it("highlights the declared language in single-quote fences", () => {
  const { container } = render(<MarkdownRenderer markdown={"'''javascript\nconst ready = true;\n'''"} />);
  expect(container.querySelector(".tok-keyword")).toHaveTextContent("const");
});

it("supports code spans containing backticks", () => {
  const { container } = render(<MarkdownRenderer markdown="`` a ` b ``" />);
  expect(container.querySelector(".oakd-pill")).toHaveTextContent("a ` b");
  expect(container.querySelector(".oakd-pill")).toHaveClass("size-small", "type-ghost");
  expect(container.querySelector("code")).toBeNull();
});

it("renders both Markdown hard-break syntaxes", () => {
  const { container } = render(
    <MarkdownRenderer markdown={"First  \nSecond\\\nThird\nFourth"} />,
  );
  expect(container.querySelectorAll("p br")).toHaveLength(2);
  expect(container.querySelectorAll("p")).toHaveLength(1);
});

it("preserves think blockquotes, icons, emotes and a single trailing spinner", () => {
  const { container } = render(
    <MarkdownRenderer
      content={
        "<|THINK|>**Considering** [icon:Bulb]\n\n- _Option_\n<|ASSISTANT|>**Done [icon:Check]** =D"
      }
      isRendering
    />,
  );
  expect(
    container.querySelector("blockquote.oakd-markdown-renderer__think strong"),
  ).toHaveTextContent("Considering");
  expect(container.querySelector("blockquote ul em")).toHaveTextContent(
    "Option",
  );
  expect(container.querySelectorAll("strong .icon")).toHaveLength(1);
  expect(container.querySelectorAll(".icon.spin")).toHaveLength(1);
  expect(
    container.querySelector(".icon.spin")?.closest("blockquote"),
  ).toBeNull();
  expect(container.querySelectorAll(".icon")).toHaveLength(4);
});

it("leaves custom tokens literal inside inline and fenced code", () => {
  const { container } = render(
    <MarkdownRenderer
      markdown={
        "`<|THINK|>[icon:Check] =D`\n\n~~~\n<|ASSISTANT|>[icon:Bulb] =D\n~~~"
      }
    />,
  );
  expect(container.querySelector(".oakd-pill")).toHaveTextContent(
    "<|THINK|>[icon:Check] =D",
  );
  expect(screen.getByTestId("CodeAreaTextarea")).toHaveValue(
    "<|ASSISTANT|>[icon:Bulb] =D",
  );
  expect(container.querySelector("blockquote")).toBeNull();
  expect(screen.queryByTestId("Icon")).not.toBeInTheDocument();
});

it("supports multiline reference definitions and case-insensitive labels", () => {
  render(
    <MarkdownRenderer
      markdown={
        '[guide][Multi line]\n\n[Multi\n line]:\n  /guide\n  "Guide title"'
      }
    />,
  );
  expect(screen.getByRole("link", { name: "guide" })).toHaveAttribute(
    "href",
    "/guide",
  );
  expect(screen.getByRole("link", { name: "guide" })).toHaveAttribute(
    "title",
    "Guide title",
  );
});

it("keeps inner links without creating nested anchors", () => {
  const { container } = render(
    <MarkdownRenderer markdown="[outer [inner](/inner)](/outer)" />,
  );
  expect(screen.getByRole("link", { name: "inner" })).toHaveAttribute(
    "href",
    "/inner",
  );
  expect(container.querySelectorAll("a")).toHaveLength(1);
  expect(container.querySelector("p")).toHaveTextContent(
    "[outer inner](/outer)",
  );
});

it("uses a reference when an inline destination is invalid", () => {
  render(
    <MarkdownRenderer markdown={"[guide](not a link)\n\n[guide]: /guide"} />,
  );
  expect(screen.getByRole("link", { name: "guide" })).toHaveAttribute(
    "href",
    "/guide",
  );
});

it("recognizes think markers after unmatched backticks", () => {
  const { container } = render(
    <MarkdownRenderer content="unfinished ` text <|THINK|>Thinking" />,
  );
  expect(container.querySelector("blockquote")).toHaveTextContent("Thinking");
});

it("preserves custom markers in code that immediately follows a think marker", () => {
  const { container } = render(
    <MarkdownRenderer
      content={
        "<|THINK|>~~~\n<|ASSISTANT|>[icon:Check]\n~~~\n<|ASSISTANT|>Done"
      }
    />,
  );
  expect(screen.getByTestId("CodeAreaTextarea")).toHaveValue(
    "<|ASSISTANT|>[icon:Check]",
  );
  expect(container.querySelector("blockquote")).toContainElement(
    screen.getByTestId("CodeAreaTextarea"),
  );
  expect(screen.getByText("Done").closest("blockquote")).toBeNull();
});

it("renders strikethrough with nested formatting while keeping escaped and code tildes literal", () => {
  const { container } = render(<MarkdownRenderer markdown={'~~old **value**~~ and \\~\\~literal\\~\\~ and `~~code~~`'} />);
  expect(container.querySelector("del strong")).toHaveTextContent("value");
  expect(container.querySelectorAll("del")).toHaveLength(1);
  expect(container.querySelector(".oakd-pill")).toHaveTextContent("~~code~~");
  expect(container).toHaveTextContent("~~literal~~");
});

it("renders pipe tables through DataTable with alignment and inline formatting", () => {
  const { container } = render(<MarkdownRenderer markdown={'| Name | Status | Count |\n| :--- | :---: | ---: |\n| **Alpha** | ~~old~~ [icon:Check] | `12` |'} />);
  const table = screen.getByRole("table");
  expect(table.closest(".oakd-data-table")).not.toBeNull();
  expect(screen.getAllByRole("columnheader")).toHaveLength(3);
  const cells = screen.getAllByRole("cell");
  expect(cells[0].querySelector("strong")).toHaveTextContent("Alpha");
  expect(cells[1].querySelector(".justify-center del")).toHaveTextContent("old");
  expect(cells[1].querySelector(".icon-small")).not.toBeNull();
  expect(cells[2].querySelector(".justify-end .oakd-pill")).toHaveTextContent("12");
  expect(container).not.toHaveTextContent("Rows per page");
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

it("accepts optional outer pipes and escaped pipes, filling missing cells and ignoring extra cells", () => {
  render(<MarkdownRenderer markdown={'A | B\n--- | ---\none\\|two | `a\\|b`\nshort\nleft | right | ignored'} />);
  expect(screen.getAllByRole("cell").map(cell => cell.textContent)).toEqual(["one|two", "a|b", "short", "", "left", "right"]);
});

it("renders header-only tables and leaves mismatched delimiter rows as text", () => {
  const { rerender } = render(<MarkdownRenderer markdown={"| A | B |\n| --- | --- |"} />);
  expect(screen.getAllByRole("columnheader")).toHaveLength(2);
  expect(screen.queryByRole("cell")).not.toBeInTheDocument();
  rerender(<MarkdownRenderer markdown={"| A | B |\n| --- |"} />);
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
});

it("shows every table row and keeps tables inside quotes", () => {
  const rows = Array.from({ length: 15 }, (_, index) => `> | ${index} |`);
  const { container } = render(<MarkdownRenderer markdown={['> | Value |', '> | --- |', ...rows].join('\n')} />);
  expect(screen.getAllByRole("cell")).toHaveLength(15);
  expect(container.querySelector("blockquote table")).not.toBeNull();
});
