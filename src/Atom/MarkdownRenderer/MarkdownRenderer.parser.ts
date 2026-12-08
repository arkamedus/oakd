export type MarkdownBlock =
  | { type: "paragraph"; text: string }
  | { type: "heading"; text: string; level: number }
  | { type: "code"; text: string; language: string }
  | { type: "rule" }
  | { type: "table"; headers: string[]; align: Array<"start" | "center" | "end">; rows: string[][] }
  | { type: "quote"; children: MarkdownBlock[] }
  | { type: "list"; ordered: boolean; start: number; items: MarkdownBlock[][] };

export type MarkdownInline =
  | { type: "text" | "code"; text: string }
  | { type: "em" | "strong" | "del"; children: MarkdownInline[] }
  | { type: "link"; href: string; title?: string; children: MarkdownInline[] }
  | { type: "image"; href: string; title?: string; text: string }
  | { type: "icon"; name: string }
  | { type: "break" };

type Reference = { href: string; title?: string };
export type MarkdownReferences = Map<string, Reference>;
const normalizeLabel = (label: string) =>
  label.trim().replace(/\s+/g, " ").toLowerCase().toUpperCase();
const unescape = (text: string) =>
  text.replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\]\\^_`{|}~])/g, "$1");
const indentOf = (line: string) => line.match(/^ */)![0].length;
const fenceOf = (line: string) => line.match(/^ {0,3}(`{3,}|~{3,}|'{3,})(.*)$/);
const ruleOf = (line: string) =>
  /^ {0,3}(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/.test(line);
const headingOf = (line: string) =>
  line.match(/^ {0,3}(#{1,6})(?:[ \t]+(.*)|$)/);
const setextOf = (line: string) => line.match(/^ {0,3}(=+|-+)[ \t]*$/);

const tableCells = (line: string): string[] => {
  const cells: string[] = [];
  let cell = "";
  const value = line.trim();
  for (let index = 0; index < value.length; index++) {
    if (value[index] === "\\" && index + 1 < value.length) {
      if (value[index + 1] === "|") cell += "|";
      else cell += value[index] + value[index + 1];
      index++;
    } else if (value[index] === "|") {
      cells.push(cell.trim()); cell = "";
    } else cell += value[index];
  }
  cells.push(cell.trim());
  if (value.startsWith("|")) cells.shift();
  if (value.endsWith("|") && cells[cells.length - 1] === "") cells.pop();
  return cells;
};

const tableHeader = (line: string, delimiter: string | undefined) => {
  if (!delimiter || indentOf(line) > 3 || indentOf(delimiter) > 3 || !line.includes("|")) return null;
  const headers = tableCells(line);
  const cells = tableCells(delimiter);
  if (!headers.length || headers.length !== cells.length || !cells.every(cell => /^:?-+:?$/.test(cell))) return null;
  const align = cells.map((cell): "start" | "center" | "end" => cell.endsWith(":") ? (cell.startsWith(":") ? "center" : "end") : "start");
  return { headers, align };
};

const markerOf = (line: string) => {
  const match = line.match(/^( {0,3})([-+*]|\d{1,9}[.)])(?:([ \t]+)(.*)|$)/);
  if (!match) return null;
  let column = match[1].length + match[2].length;
  const markerEnd = column;
  for (const char of match[3] ?? " ")
    column += char === "\t" ? 4 - (column % 4) : 1;
  const spacing = column - markerEnd;
  const padding = spacing > 4 ? 1 : spacing;
  return {
    indent: match[1].length,
    width: match[1].length + match[2].length + padding,
    marker: match[2].slice(-1),
    ordered: /^\d/.test(match[2]),
    start: /^\d/.test(match[2]) ? Number.parseInt(match[2], 10) : 1,
    text: " ".repeat(spacing - padding) + (match[4] ?? ""),
  };
};

const interruptsParagraph = (line: string) => {
  const marker = markerOf(line);
  return Boolean(
    headingOf(line) ||
    fenceOf(line) ||
    ruleOf(line) ||
    /^ {0,3}>/.test(line) ||
    (marker && marker.text.trim() && (!marker.ordered || marker.start === 1)),
  );
};

const readDestination = (
  source: string,
  start: number,
): { href: string; end: number } | null => {
  let index = start;
  if (source[index] === "<") {
    index++;
    const begin = index;
    while (index < source.length && source[index] !== ">") {
      if (source[index] === "\n" || source[index] === "<") return null;
      if (source[index] === "\\" && index + 1 < source.length) index++;
      index++;
    }
    return source[index] === ">"
      ? { href: unescape(source.slice(begin, index)), end: index + 1 }
      : null;
  }
  let depth = 0;
  while (index < source.length) {
    const char = source[index];
    if (char === "\\" && index + 1 < source.length) {
      index += 2;
      continue;
    }
    if (/[ \t\n\r]/.test(char)) break;
    if (char === "(") depth++;
    if (char === ")") {
      if (depth === 0) break;
      depth--;
    }
    index++;
  }
  return depth === 0
    ? { href: unescape(source.slice(start, index)), end: index }
    : null;
};

const readTitle = (source: string, start: number) => {
  const opener = source[start];
  const closer = opener === "(" ? ")" : opener;
  if (!['"', "'", "("].includes(opener)) return null;
  let index = start + 1;
  while (index < source.length && source[index] !== closer) {
    if (source[index] === "\\") index++;
    index++;
  }
  return source[index] === closer
    ? { title: unescape(source.slice(start + 1, index)), end: index + 1 }
    : null;
};

const readReference = (line: string) => {
  const label = line.match(/^ {0,3}\[((?:\\.|[^\[\]\\])+)\]:\s*/);
  if (!label) return null;
  const destination = readDestination(line, label[0].length);
  if (!destination || !destination.href) return null;
  const remainder = line.slice(destination.end);
  if (!remainder.trim())
    return { label: normalizeLabel(label[1]), href: destination.href };
  if (!/^\s/.test(remainder)) return null;
  const title = readTitle(remainder.trim(), 0);
  if (!title || remainder.trim().slice(title.end).trim()) return null;
  return {
    label: normalizeLabel(label[1]),
    href: destination.href,
    title: title.title,
  };
};

export const parseMarkdownBlocks = (
  source: string,
  references: MarkdownReferences,
): MarkdownBlock[] => {
  const lines = source
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) =>
      line.replace(/^[ \t]+/, (prefix) => {
        let columns = 0;
        for (const char of prefix)
          columns += char === "\t" ? 4 - (columns % 4) : 1;
        return " ".repeat(columns);
      }),
    );
  const blocks: MarkdownBlock[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index++;
      continue;
    }
    const fence = fenceOf(line);
    if (fence && (fence[1][0] !== "`" || !fence[2].includes("`"))) {
      const contents: string[] = [];
      const indent = indentOf(line);
      const closing = new RegExp(
        `^ {0,3}${fence[1][0]}{${fence[1].length},}[ \\t]*$`,
      );
      index++;
      while (index < lines.length && !closing.test(lines[index])) {
        contents.push(
          lines[index].slice(Math.min(indent, indentOf(lines[index]))),
        );
        index++;
      }
      if (index < lines.length) index++;
      blocks.push({
        type: "code",
        text: contents.join("\n"),
        language: unescape(fence[2].trim().split(/\s+/)[0]),
      });
      continue;
    }
    if (indentOf(line) >= 4) {
      const contents: string[] = [];
      while (
        index < lines.length &&
        (!lines[index].trim() || indentOf(lines[index]) >= 4)
      ) {
        contents.push(lines[index].slice(4));
        index++;
      }
      while (contents.length && !contents[contents.length - 1].trim())
        contents.pop();
      blocks.push({ type: "code", text: contents.join("\n"), language: "" });
      continue;
    }
    let reference = readReference(line);
    let referenceLines = 1;
    if (!reference && /^ {0,3}\[/.test(line)) {
      let candidate = line;
      while (
        index + referenceLines < lines.length &&
        lines[index + referenceLines].trim() &&
        !interruptsParagraph(lines[index + referenceLines])
      ) {
        candidate += "\n" + lines[index + referenceLines].trimStart();
        referenceLines++;
        reference = readReference(candidate);
        if (reference) break;
      }
    }
    if (reference) {
      index += referenceLines;
      if (!reference.title && index < lines.length) {
        const title = readTitle(lines[index].trim(), 0);
        if (title && !lines[index].trim().slice(title.end).trim()) {
          reference.title = title.title;
          index++;
        }
      }
      if (!references.has(reference.label))
        references.set(reference.label, reference);
      continue;
    }
    const heading = headingOf(line);
    if (heading) {
      blocks.push({
        type: "heading",
        level: heading[1].length,
        text: (heading[2] ?? "").replace(/(?:^|\s+)#+\s*$/, "").trim(),
      });
      index++;
      continue;
    }
    if (ruleOf(line)) {
      blocks.push({ type: "rule" });
      index++;
      continue;
    }
    if (/^ {0,3}>/.test(line)) {
      const contents: string[] = [];
      let lazy = false;
      while (index < lines.length) {
        const quote = lines[index].match(/^ {0,3}>[ \t]?(.*)$/);
        if (quote) {
          contents.push(quote[1]);
          lazy =
            Boolean(quote[1].trim()) &&
            !interruptsParagraph(quote[1]) &&
            indentOf(quote[1]) < 4;
        } else if (
          lazy &&
          lines[index].trim() &&
          !interruptsParagraph(lines[index])
        ) {
          contents.push(lines[index]);
        } else break;
        index++;
      }
      blocks.push({
        type: "quote",
        children: parseMarkdownBlocks(contents.join("\n"), references),
      });
      continue;
    }
    const table = tableHeader(line, lines[index + 1]);
    if (table) {
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && lines[index].trim() && !interruptsParagraph(lines[index])) {
        const cells = tableCells(lines[index++]);
        rows.push(table.headers.map((_, column) => cells[column] ?? ""));
      }
      blocks.push({ type: "table", ...table, rows });
      continue;
    }
    const first = markerOf(line);
    if (first) {
      const items: MarkdownBlock[][] = [];
      while (index < lines.length) {
        const marker = markerOf(lines[index]);
        if (
          !marker ||
          marker.marker !== first.marker ||
          marker.ordered !== first.ordered
        )
          break;
        const contents = [marker.text];
        let lazy =
          Boolean(marker.text.trim()) && !interruptsParagraph(marker.text);
        index++;
        while (index < lines.length) {
          const next = lines[index];
          if (!next.trim()) {
            let lookahead = index + 1;
            while (lookahead < lines.length && !lines[lookahead].trim())
              lookahead++;
            if (lookahead === lines.length) {
              index = lookahead;
              break;
            }
            if (indentOf(lines[lookahead]) < marker.width) {
              if (markerOf(lines[lookahead])) index = lookahead;
              break;
            }
            contents.push("");
            index++;
            lazy = false;
            continue;
          }
          if (indentOf(next) >= marker.width) {
            const content = next.slice(marker.width);
            contents.push(content);
            lazy =
              Boolean(content.trim()) &&
              !interruptsParagraph(content) &&
              indentOf(content) < 4;
            index++;
          } else if (!markerOf(next) && lazy && !interruptsParagraph(next)) {
            contents.push(next.trimStart());
            index++;
          } else break;
        }
        items.push(parseMarkdownBlocks(contents.join("\n"), references));
        if (index < lines.length && ruleOf(lines[index])) break;
      }
      blocks.push({
        type: "list",
        ordered: first.ordered,
        start: first.start,
        items,
      });
      continue;
    }
    const paragraph = [line.trimStart()];
    index++;
    let level = 0;
    while (index < lines.length && lines[index].trim()) {
      const underline = setextOf(lines[index]);
      if (underline) {
        level = underline[1][0] === "=" ? 1 : 2;
        index++;
        break;
      }
      if (interruptsParagraph(lines[index]) || tableHeader(lines[index], lines[index + 1])) break;
      paragraph.push(lines[index].trimStart());
      index++;
    }
    blocks.push(
      level
        ? { type: "heading", level, text: paragraph.join("\n").trimEnd() }
        : { type: "paragraph", text: paragraph.join("\n").trimEnd() },
    );
  }
  return blocks;
};

const EMOTES: Record<string, string> = {
  "=)": "EmoteSmile",
  "=3": "EmoteCat",
  "=D": "EmoteGrin",
  "=\\": "EmoteMeh",
  "D=": "EmoteShock",
  "=S": "EmoteS",
  XD: "EmoteLaugh",
  "=(": "EmoteFrown",
  ">=(": "EmoteAngry",
};
const EMOTE_PATTERN = /^(>=\(|=\)|=3|=D|=\\|D=|=S|XD|=\()/;
const punctuation = (char: string) => /[\p{P}\p{S}]/u.test(char);
const whitespace = (char: string) => !char || /\s/.test(char);
type Delimiter = {
  type: "delimiter";
  char: string;
  count: number;
  open: boolean;
  close: boolean;
};
type InlineToken = MarkdownInline | Delimiter;

const bracketEnd = (source: string, start: number) => {
  let depth = 1;
  for (let index = start + 1; index < source.length; index++) {
    if (source[index] === "\\") {
      index++;
      continue;
    }
    if (source[index] === "`") {
      const run = source.slice(index).match(/^`+/)![0];
      const end = codeEnd(source, index + run.length, run.length);
      if (end >= 0) {
        index = end + run.length - 1;
        continue;
      }
    }
    if (source[index] === "[") depth++;
    if (source[index] === "]" && --depth === 0) return index;
  }
  return -1;
};

const codeEnd = (source: string, start: number, count: number) => {
  const runs = /`+/g;
  runs.lastIndex = start;
  let match: RegExpExecArray | null;
  while ((match = runs.exec(source)))
    if (match[0].length === count) return match.index;
  return -1;
};

export const parseMarkdownInline = (
  source: string,
  references: MarkdownReferences,
  allowLinks = true,
): MarkdownInline[] => {
  const tokens: InlineToken[] = [];
  const text = (value: string) => {
    const last = tokens[tokens.length - 1];
    if (last?.type === "text") last.text += value;
    else if (value) tokens.push({ type: "text", text: value });
  };
  let index = 0;
  while (index < source.length) {
    const rest = source.slice(index);
    if (rest[0] === "\\" && rest[1] === "\n") {
      tokens.push({ type: "break" });
      index += 2;
      continue;
    }
    const escape = rest.match(/^\\([!"#$%&'()*+,\-./:;<=>?@[\]\\^_`{|}~])/);
    if (escape) {
      text(escape[1]);
      index += 2;
      continue;
    }
    const breakMatch = rest.match(/^ {2,}\n/);
    if (breakMatch) {
      tokens.push({ type: "break" });
      index += breakMatch[0].length;
      continue;
    }
    if (rest[0] === "\n") {
      const last = tokens[tokens.length - 1];
      if (last?.type === "text") last.text = last.text.replace(/ +$/, "");
      text("\n");
      index++;
      continue;
    }
    const code = rest.match(/^`+/);
    if (code) {
      const end = codeEnd(source, index + code[0].length, code[0].length);
      if (end >= 0) {
        let value = source
          .slice(index + code[0].length, end)
          .replace(/\n/g, " ");
        if (value.startsWith(" ") && value.endsWith(" ") && /[^ ]/.test(value))
          value = value.slice(1, -1);
        tokens.push({ type: "code", text: value });
        index = end + code[0].length;
        continue;
      }
      text(code[0]);
      index += code[0].length;
      continue;
    }
    const icon = rest.match(/^\[icon:([A-Za-z0-9]+)\]/);
    if (icon) {
      tokens.push({ type: "icon", name: icon[1] });
      index += icon[0].length;
      continue;
    }
    const image = rest.startsWith("![");
    if (image || (rest[0] === "[" && allowLinks)) {
      const open = index + (image ? 1 : 0);
      const end = bracketEnd(source, open);
      if (end >= 0) {
        const label = source.slice(open + 1, end);
        let next = end + 1;
        let target: Reference | undefined;
        if (source[next] === "(") {
          const start =
            next + 1 + source.slice(next + 1).match(/^\s*/)![0].length;
          const destination = readDestination(source, start);
          if (destination) {
            let tail = destination.end;
            const gap = source.slice(tail).match(/^\s*/)![0].length;
            tail += gap;
            const title = gap ? readTitle(source, tail) : null;
            if (title)
              tail =
                title.end + source.slice(title.end).match(/^\s*/)![0].length;
            if (source[tail] === ")") {
              target = { href: destination.href, title: title?.title };
              next = tail + 1;
            }
          }
        } else {
          let referenceLabel = label;
          if (source[next] === "[") {
            const referenceEnd = bracketEnd(source, next);
            if (referenceEnd >= 0) {
              referenceLabel = source.slice(next + 1, referenceEnd) || label;
              next = referenceEnd + 1;
            }
          }
          target = references.get(normalizeLabel(referenceLabel));
        }
        if (!target && source[end + 1] === "(") {
          target = references.get(normalizeLabel(label));
          next = end + 1;
        }
        if (target) {
          const children = parseMarkdownInline(label, references, allowLinks);
          if (!image && containsLink(children)) {
            text(rest[0]);
            index++;
            continue;
          }
          tokens.push(
            image
              ? { type: "image", ...target, text: inlineText(children) }
              : { type: "link", ...target, children },
          );
          index = next;
          continue;
        }
      }
    }
    const emote = rest.match(EMOTE_PATTERN);
    if (emote) {
      tokens.push({ type: "icon", name: EMOTES[emote[0]] });
      index += emote[0].length;
      continue;
    }
    const delimiter = rest.match(/^(\*+|_+|~+)/);
    if (delimiter) {
      const run = delimiter[0];
      if (run[0] === "~" && run.length > 2) { text(run); index += run.length; continue; }
      const before = source[index - 1] ?? "";
      const after = source[index + run.length] ?? "";
      const left =
        !whitespace(after) &&
        (!punctuation(after) || whitespace(before) || punctuation(before));
      const right =
        !whitespace(before) &&
        (!punctuation(before) || whitespace(after) || punctuation(after));
      tokens.push({
        type: "delimiter",
        char: run[0],
        count: run.length,
        open: left && (run[0] !== "_" || !right || punctuation(before)),
        close: right && (run[0] !== "_" || !left || punctuation(after)),
      });
      index += run.length;
      continue;
    }
    text(rest[0]);
    index++;
  }
  for (let closerIndex = 0; closerIndex < tokens.length; closerIndex++) {
    const closer = tokens[closerIndex];
    if (closer.type !== "delimiter" || !closer.close) continue;
    for (
      let openerIndex = closerIndex - 1;
      openerIndex >= 0 && closer.count > 0;
      openerIndex--
    ) {
      const opener = tokens[openerIndex];
      if (
        opener.type !== "delimiter" ||
        !opener.open ||
        opener.char !== closer.char ||
        !opener.count
      )
        continue;
      if (opener.char === "~" && opener.count !== closer.count) continue;
      if (
        opener.char !== "~" && (opener.close || closer.open) &&
        (opener.count + closer.count) % 3 === 0 &&
        (opener.count % 3 !== 0 || closer.count % 3 !== 0)
      )
        continue;
      const count = Math.min(opener.count, closer.count) >= 2 ? 2 : 1;
      const children = tokens
        .slice(openerIndex + 1, closerIndex)
        .map(resolveDelimiter);
      opener.count -= count;
      closer.count -= count;
      tokens.splice(openerIndex + 1, closerIndex - openerIndex - 1, {
        type: opener.char === "~" ? "del" : count === 2 ? "strong" : "em",
        children,
      });
      closerIndex = openerIndex + 2;
      if (opener.count > 0) openerIndex++;
    }
  }
  return tokens
    .map(resolveDelimiter)
    .filter((node) => node.type !== "text" || node.text.length > 0);
};

const containsLink = (nodes: MarkdownInline[]): boolean =>
  nodes.some(
    (node) =>
      node.type === "link" ||
      ("children" in node && containsLink(node.children)),
  );
const resolveDelimiter = (token: InlineToken): MarkdownInline =>
  token.type === "delimiter"
    ? { type: "text", text: token.char.repeat(token.count) }
    : token;
const inlineText = (nodes: MarkdownInline[]): string =>
  nodes
    .map((node) =>
      "text" in node
        ? node.text
        : "children" in node
          ? inlineText(node.children)
          : node.type === "break"
            ? "\n"
            : "",
    )
    .join("");

export const splitMarkdownSegments = (
  source: string,
): Array<{ think: boolean; text: string }> => {
  const segments: Array<{ think: boolean; text: string }> = [];
  let think = false;
  let text = "";
  let fence: RegExp | null = null;
  let code = 0;
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const line = lines[lineIndex];
    if (fence) {
      text += line + "\n";
      if (fence.test(line.replace(/^ {0,3}(?:>[ \t]?)+/, ""))) fence = null;
      continue;
    }
    const opening = fenceOf(
      line
        .replace(/^ {0,3}(?:>[ \t]?)+/, "")
        .replace(/^ {0,3}(?:[-+*]|\d+[.)])[ \t]+/, ""),
    );
    if (!code && opening) {
      fence = new RegExp(
        `^ {0,3}${opening[1][0]}{${opening[1].length},}[ \\t]*$`,
      );
      text += line + "\n";
      continue;
    }
    if (!code && /^(?: {4}|\t)/.test(line)) {
      text += line + "\n";
      continue;
    }
    let cursor = 0;
    while (cursor < line.length) {
      if (line[cursor] === "\\" && !code) {
        text += line.slice(cursor, cursor + 2);
        cursor += 2;
        continue;
      }
      const run = line.slice(cursor).match(/^`+/);
      if (run) {
        if (
          !code &&
          codeEnd(
            lines.slice(lineIndex).join("\n"),
            cursor + run[0].length,
            run[0].length,
          ) >= 0
        )
          code = run[0].length;
        else if (code === run[0].length) code = 0;
        text += run[0];
        cursor += run[0].length;
        continue;
      }
      const token =
        !code && line.slice(cursor).match(/^<\|(THINK|SEP|ASSISTANT)\|>/);
      if (token) {
        if (text.trim()) segments.push({ think, text });
        text = "";
        think = token[1] === "THINK";
        cursor += token[0].length;
        const opening = fenceOf(line.slice(cursor));
        if (opening) {
          fence = new RegExp(
            `^ {0,3}${opening[1][0]}{${opening[1].length},}[ \\t]*$`,
          );
          text += line.slice(cursor);
          cursor = line.length;
        }
      } else {
        text += line[cursor++];
      }
    }
    text += "\n";
  }
  if (text.trim()) segments.push({ think, text });
  return segments;
};
