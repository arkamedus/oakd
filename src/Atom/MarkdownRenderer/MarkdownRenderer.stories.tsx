import React from "react";
import { Meta, StoryObj } from "@storybook/react";
import MarkdownRenderer from "./MarkdownRenderer";

const meta: Meta<typeof MarkdownRenderer> = {
  title: "Design System/Atomic/MarkdownRenderer",
  component: MarkdownRenderer,
};

export default meta;

type Story = StoryObj<typeof MarkdownRenderer>;

export const Default: Story = {
  args: {
    markdown: `# [icon:Note] Release Notes

This includes **bold text**, __also bold__, *italics*, _also italics_, and **bold with _emphasis_**.

Inline code: \`const ready = true\` and \`\`code containing a \` backtick\`\`.

A [**formatted link**](https://example.com/path_(example)) and a [reference link][guide].

Escaped markers: \\*literal asterisks\\*.

~~Previous release~~ **Current release**

| Feature | Status | Count |
| :--- | :---: | ---: |
| **Icons** | [icon:Check] Ready | 12 |
| Inline code | \`small Pill\` | 2 |
| ~~Old format~~ | Replaced | 0 |

- First item
  - Nested item
    - Third-level item
  - Another nested item
- Second item
  Continued text in the same item.

  Another paragraph in the same item.

1. First step
   1. Nested step
      1. Third-level step
   2. Another nested step
2. Second step
3. Third step

5) Fifth step
6) Sixth step

---

> Keep the preview aligned with oakd typography.
>
> > A nested quote with _emphasis_.

[icon:Note] Line breaks
----------

### [icon:Note] Inline text

First line${"  "}
Second line\\
Third line

[guide]: https://example.com/guide "Guide"
`,
  },
};

export const WithCodeBlock: Story = {
  args: {
    markdown: `## Plain code

\`\`\`
const status = "ready";
console.log(status);
\`\`\`

~~~javascript
const fencedWithTildes = true;
~~~

'''javascript
const fencedWithQuotes = true;
'''

'''python
def greet(name: str) -> str:
    return f"Hello, {name}"

print(greet("OakD"))
'''

    const indentedCode = true;

## javascript

\`\`\`javascript
const status = "ready";
console.log(status);
\`\`\`

## json

\`\`\`json
{
  "status": "ready",
  "count": 3,
  "active": true
}
\`\`\`

## typescript

\`\`\`typescript
type Status = string;
const status: Status = "ready";
\`\`\`

## bash

\`\`\`bash
#!/usr/bin/env bash
echo "ready"
\`\`\`

## go

\`\`\`go
package main
import "fmt"
func main() {
  fmt.Println("ready")
}
\`\`\`

## fortran

\`\`\`fortran
program status
  print *, "ready"
end program status
\`\`\`

## css

\`\`\`css
.status {
  display: grid;
  color: var(--oakd-font-color);
}
\`\`\``,
  },
};

export const WithThinkAndIcons: Story = {
  args: {
    content: `<|THINK|># Working Notes

Checking the response shape [icon:Bulb] and validating edge cases =D

<|ASSISTANT|># Response

Use [icon:Check] when a task is done, and [icon:Refresh] while work is still moving.
`,
  },
};

export const WithLoader: Story = {
  args: {
    content: `<|THINK|>Streaming partial reasoning...
<|ASSISTANT|>Drafting the visible answer`,
    isRendering: true,
  },
};
