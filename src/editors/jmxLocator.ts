export interface JmxRange {
  start: number;
  end: number;
}

const MARKUP =
  /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<(\/?)([\w.:-]+)((?:"[^"]*"|'[^']*'|[^"'>])*)>/g;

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
