import { isDeepStrictEqual } from 'node:util';
import { isMap, isScalar, isSeq, parseDocument, stringify, type Node, type Pair, type YAMLMap, type YAMLSeq } from 'yaml';

/**
 * Change one value in a YAML file's text and leave every other byte alone, so a data update shows up as
 * the lines that changed. Edits go through the parser's own positions rather than patterns: key order,
 * quoting and comments cannot hide an entry, and a path that does not exist throws instead of being skipped.
 */
export type YamlPath = (string | number)[];

/** Dates are quoted: Astro's YAML parser turns bare ones into Date objects, which the schema rejects. */
const render = (value: unknown) => stringify(value, { lineWidth: 0, indentSeq: false, singleQuote: true, customTags: ['timestamp'] }).trimEnd();
const columnOf = (text: string, offset: number) => offset - (text.lastIndexOf('\n', offset - 1) + 1);
const indentBy = (block: string, column: number) => block.split('\n').map((line, index) => index && line ? ' '.repeat(column) + line : line).join('\n');
/** End of a node's content, without the line break or blank lines a block collection's range includes. */
const endOf = (text: string, node: Node) => node.range![0] + text.slice(node.range![0], node.range![1]).trimEnd().length;
const keyOf = (pair: Pair) => isScalar(pair.key) ? pair.key.value : pair.key;

function find(root: unknown, path: YamlPath): unknown {
  return path.reduce<unknown>((node, step) => {
    const next = isMap(node) ? node.items.find((pair) => keyOf(pair) === step)?.value : isSeq(node) ? node.items[step as number] : undefined;
    if (next === undefined) throw new Error(`YAML path not found: ${path.join('.')}`);
    return next;
  }, root);
}

function edit(text: string, path: YamlPath, value: unknown): string {
  const doc = parseDocument(text);
  if (doc.errors.length) throw doc.errors[0];
  const last = path.at(-1)!;
  const parent = find(doc.contents, path.slice(0, -1));
  if (isSeq(parent)) {
    const item = (parent as YAMLSeq<Node>).items[last as number];
    if (!item) throw new Error(`YAML path not found: ${path.join('.')}`);
    const start = item.range![0], end = endOf(text, item);
    if (parent.flow) return edit(text, path.slice(0, -1), parent.toJSON().flatMap((entry: unknown, index: number) => index !== last ? [entry] : value === undefined ? [] : [value]));
    if (value === undefined) {
      if (parent.items.length === 1) return edit(text, path.slice(0, -1), []);
      return text.slice(0, text.lastIndexOf('\n', start - 1) + 1) + text.slice(text.indexOf('\n', end) + 1);
    }
    return text.slice(0, start) + indentBy(render(value), columnOf(text, start)) + text.slice(end);
  }
  if (!isMap(parent)) throw new Error(`YAML path is not a map: ${path.slice(0, -1).join('.')}`);
  const map = parent as YAMLMap<Node, Node | null>;
  const at = map.items.findIndex((pair) => keyOf(pair) === last);
  if (map.flow) return edit(text, path.slice(0, -1), { ...map.toJSON(), [last]: value });
  if (at < 0) {
    if (value === undefined) return text;
    const previous = map.items.at(-1)!;
    const column = columnOf(text, previous.key.range![0]);
    const end = previous.value?.range ? endOf(text, previous.value) : previous.key.range![1] + 1;
    const lineEnd = text.indexOf('\n', end) < 0 ? text.length : text.indexOf('\n', end);
    return `${text.slice(0, lineEnd)}\n${' '.repeat(column)}${indentBy(render({ [last]: value }), column)}${text.slice(lineEnd)}`;
  }
  const pair = map.items[at];
  const start = pair.key.range![0], column = columnOf(text, start);
  const end = pair.value?.range && pair.value.range[1] > pair.value.range[0] ? endOf(text, pair.value) : text.indexOf(':', pair.key.range![1]) + 1;
  if (value !== undefined) return text.slice(0, start) + indentBy(render({ [last]: value }), column) + text.slice(end);
  if (map.items.length === 1) return path.length > 1 ? edit(text, path.slice(0, -1), {}) : '';
  const lineStart = text.lastIndexOf('\n', start - 1) + 1, nextLine = text.indexOf('\n', end) + 1 || text.length;
  // The first key of a list item shares its line with the dash, which the next key takes over.
  if (text.slice(lineStart, start).trim()) return text.slice(0, start) + text.slice(nextLine).trimStart();
  return text.slice(0, lineStart) + text.slice(nextLine);
}

/** The same change made on plain data, to compare the edited text against. */
function applied(data: any, path: YamlPath, value: unknown): unknown {
  const parent = path.slice(0, -1).reduce((node, step) => node[step], data), last = path.at(-1)!;
  if (value !== undefined) parent[last] = value;
  else if (Array.isArray(parent)) parent.splice(last as number, 1);
  else delete parent[last];
  return data;
}

/**
 * Set (or, with `undefined`, remove) the value at a path. New keys go at the end of their map.
 * The result is read back and must differ in exactly that value; anything else, such as a file whose
 * anchors the edit would break, throws and leaves the file for a person.
 */
export function setYaml(text: string, path: YamlPath, value: unknown): string {
  const crlf = text.includes('\r\n');
  const next = edit(crlf ? text.replaceAll('\r\n', '\n') : text, path, value);
  const doc = parseDocument(next);
  if (doc.errors.length || !isDeepStrictEqual(doc.toJS(), applied(parseDocument(text).toJS(), path, value === undefined ? undefined : JSON.parse(JSON.stringify(value))))) {
    throw new Error(`Editing ${path.join('.')} would change more than that value; edit the file by hand`);
  }
  return crlf ? next.replaceAll('\n', '\r\n') : next;
}

/** Add an item to the end of a list, creating the list when the key is missing. */
export function appendYaml(text: string, path: YamlPath, value: unknown): string {
  const list = (parseDocument(text).getIn(path) as YAMLSeq | undefined)?.toJSON?.() ?? [];
  return setYaml(text, path, [...list, value]);
}
