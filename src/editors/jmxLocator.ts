export interface JmxRange {
  start: number;
  end: number;
}

const MARKUP =
  /<!--[\s\S]*?-->|<!DOCTYPE[^[>]*(?:\[[^\]]*\]\s*)?>|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<(\/?)([\w.:-]+)((?:"[^"]*"|'[^']*'|[^"'>])*)>/g;

const ATTRIBUTES = /^(?:\s+[\w.:-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*\s*\/?$/;

const BARE_AMPERSAND = /&(?!(?:#\d+|#x[\da-f]+|[a-z][\w.-]*);)/i;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeXml(value: string): string {
  return value.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (match, hex, dec, name) => {
    if (hex) return String.fromCodePoint(Number.parseInt(hex, 16));
    if (dec) return String.fromCodePoint(Number(dec));
    return ENTITIES[name] ?? match;
  });
}

/**
 * Finds the opening tag of a test element in JMX text. In a JMX file every element is followed by a
 * sibling `hashTree` holding its children, so `path` is the child index at each level from the root.
 * Returns undefined when the text no longer matches the plan (the name at that path differs).
 */
export function locateElement(xml: string, path: number[], name: string): JmxRange | undefined {
  if (path.length === 0) return undefined;
  const target = path.join('/');
  const stack: { hashTree: boolean; path: number[]; count: number }[] = [];
  for (const match of xml.matchAll(MARKUP)) {
    const tag = match[2];
    if (!tag) continue;
    if (match[1]) {
      stack.pop();
      continue;
    }
    const parent = stack[stack.length - 1];
    const hashTree = tag === 'hashTree';
    let childPath: number[] = [];
    if (parent?.hashTree) {
      if (!hashTree) parent.count += 1;
      childPath = [...parent.path, parent.count - 1];
      if (!hashTree && childPath.join('/') === target) {
        const testName = /\stestname\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(match[3]);
        if (decodeXml(testName?.[1] ?? testName?.[2] ?? '') !== name) return undefined;
        return { start: match.index, end: match.index + match[0].length };
      }
    }
    if (!match[3].endsWith('/')) stack.push({ hashTree, path: childPath, count: 0 });
  }
  return undefined;
}

export const AMPERSAND = 'must be written as &amp;.';
export const OUTSIDE_PLAN = 'outside the test plan.';

export interface JmxSyntaxProblem extends JmxRange {
  message: string;
  /** Where the problem was noticed, which can be well after the tag that caused it. */
  noticedAt: number;
}

/**
 * The first incomplete, unmatched or misplaced tag. JMeter loads some JMX that has one without an error
 * and drops the odd parts, so they would be lost when the plan is written back.
 */
export function findSyntaxProblem(xml: string): JmxSyntaxProblem | undefined {
  const open: (JmxRange & { tag: string })[] = [];
  let rootClosed = false;
  let end = 0;
  const problem = (range: JmxRange, message: string, noticedAt = range.end): JmxSyntaxProblem => ({
    start: range.start,
    end: range.end,
    message,
    noticedAt,
  });
  const textProblem = (from: number, to: number) => {
    const text = xml.slice(from, to);
    const bracket = text.indexOf('<');
    if (bracket >= 0) {
      const lineEnd = text.indexOf('\n', bracket);
      return problem({ start: from + bracket, end: lineEnd < 0 ? to : from + lineEnd }, 'This tag is incomplete.');
    }
    const ampersand = open.length > 0 ? text.search(BARE_AMPERSAND) : -1;
    if (ampersand >= 0) {
      const start = from + ampersand;
      return problem({ start, end: start + 1 }, `This "&" ${AMPERSAND}`);
    }
    const outside = open.length === 0 ? text.replace(/^\uFEFF/, ' ').search(/\S/) : -1;
    if (outside < 0) return undefined;
    return problem({ start: from + outside, end: from + text.trimEnd().length }, `This text is ${OUTSIDE_PLAN}`);
  };
  for (const match of xml.matchAll(MARKUP)) {
    const before = textProblem(end, match.index);
    if (before) return before;
    end = match.index + match[0].length;
    const range = { start: match.index, end };
    const [markup, closing, tag, attributes] = match;
    if (!tag) {
      if (markup.startsWith('<![CDATA[') && open.length === 0) return problem(range, `This text is ${OUTSIDE_PLAN}`);
      continue;
    }
    if (closing) {
      const parent = open.pop();
      if (parent?.tag !== tag) {
        return parent && open.some((entry) => entry.tag === tag)
          ? problem(parent, `<${parent.tag}> is never closed.`, end)
          : problem(range, `</${tag}> has no matching opening tag.`);
      }
      if (attributes.trim() !== '') return problem(range, `</${tag}> is malformed.`);
    } else {
      if (rootClosed) return problem(range, `<${tag}> is ${OUTSIDE_PLAN}`);
      if (!ATTRIBUTES.test(attributes)) return problem(range, `<${tag}> has a malformed attribute.`);
      if (BARE_AMPERSAND.test(attributes)) return problem(range, `<${tag}> has a "&" that ${AMPERSAND}`);
      if (!attributes.endsWith('/')) open.push({ ...range, tag });
    }
    rootClosed = open.length === 0;
  }
  const after = textProblem(end, xml.length);
  if (after) return after;
  const unclosed = open.pop();
  if (unclosed) return problem(unclosed, `<${unclosed.tag}> is never closed.`, xml.length);
  return rootClosed ? undefined : problem({ start: 0, end: 0 }, 'The test plan is empty.');
}

/** Escapes each "&" that starts no entity, and first completes entities that only lost their semicolon. */
export const escapeBareAmpersands = (text: string): string =>
  text.replace(/&(amp|lt|gt|quot|apos)(?![\w;=])/g, '&$1;').replace(new RegExp(BARE_AMPERSAND, 'gi'), '&amp;');

export const hasBalancedTags = (xml: string): boolean => findSyntaxProblem(xml) === undefined;
