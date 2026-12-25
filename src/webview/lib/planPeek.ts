import type { ElementDetails, InspectionEntry, PlanNode, PlanSnapshot, PropertyChange } from '../../daemon/types';
import { propertyLabel } from './toolLabels';

export type PeekFilter = 'all' | 'requests' | 'warnings' | 'changes';

export interface PeekRow {
  node: PlanNode;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
}

export interface PeekIndexEntry {
  node: PlanNode;
  parent: PlanNode | null;
  /** Child index at each level, ignoring elements a pending review adds. */
  livePath: number[];
}

export type PeekIndex = Map<string, PeekIndexEntry>;

const isStaged = (node: PlanNode) => node.changeKind === 'ADDED';

/** JMeter's invisible container root has an empty id, so its children are the visible roots. */
export function peekRoots(plan: PlanSnapshot | null): PlanNode[] {
  if (!plan?.root) return [];
  const { root } = plan;
  return (root.id === '' || root.className === '') && root.children.length > 0 ? root.children : [root];
}

export function indexPlan(roots: PlanNode[]): PeekIndex {
  const index: PeekIndex = new Map();
  const visit = (nodes: PlanNode[], parent: PlanNode | null, path: number[]) => {
    let live = 0;
    for (const node of nodes) {
      const livePath = [...path, live];
      if (!isStaged(node)) live += 1;
      index.set(node.id, { node, parent, livePath });
      visit(node.children, node, livePath);
    }
  };
  visit(roots, null, []);
  return index;
}

export function ancestorsOf(index: PeekIndex, id: string): PlanNode[] {
  const ancestors: PlanNode[] = [];
  for (let parent = index.get(id)?.parent; parent; parent = index.get(parent.id)?.parent) {
    ancestors.unshift(parent);
  }
  return ancestors;
}

export function planCensus(index: PeekIndex): { groups: number; requests: number } {
  let groups = 0;
  let requests = 0;
  for (const { node } of index.values()) {
    if (isStaged(node)) continue;
    if (node.category === 'thread-group') groups += 1;
    if (node.category === 'sampler') requests += 1;
  }
  return { groups, requests };
}

function searchText(node: PlanNode): string {
  const change = node.change;
  return [
    node.name,
    node.type,
    node.typeLabel,
    node.className,
    node.summary,
    change?.beforePath,
    change?.afterPath,
    ...(change?.properties.flatMap((property) => [property.before, property.after]) ?? []),
  ]
    .filter(Boolean)
    .join('\n')
    .toLowerCase();
}

/** Ids of matching rows in tree order. `remoteIds` are the daemon's matches on property values. */
export function findMatches(
  index: PeekIndex,
  query: string,
  filter: PeekFilter,
  remoteIds: ReadonlySet<string>,
): string[] {
  const needle = query.trim().toLowerCase();
  const matches: string[] = [];
  for (const [id, { node }] of index) {
    if (filter === 'requests' && node.category !== 'sampler') continue;
    if (filter === 'warnings' && !node.warning) continue;
    if (filter === 'changes' && !node.changeKind) continue;
    if (needle && !remoteIds.has(id) && !searchText(node).includes(needle)) continue;
    matches.push(id);
  }
  return matches;
}

export function rowsWithAncestors(index: PeekIndex, matches: string[]): Set<string> {
  const visible = new Set(matches);
  for (const id of matches) {
    for (const ancestor of ancestorsOf(index, id)) visible.add(ancestor.id);
  }
  return visible;
}

export const expandedByDefault = (node: PlanNode) =>
  node.category === 'plan' || node.category === 'thread-group';

export function visibleRows(
  roots: PlanNode[],
  isExpanded: (node: PlanNode) => boolean,
  visible: ReadonlySet<string> | null,
): PeekRow[] {
  const rows: PeekRow[] = [];
  const visit = (nodes: PlanNode[], depth: number) => {
    for (const node of nodes) {
      if (visible && !visible.has(node.id)) continue;
      const children = visible ? node.children.filter((child) => visible.has(child.id)) : node.children;
      const hasChildren = children.length > 0;
      const expanded = hasChildren && isExpanded(node);
      rows.push({ node, depth, hasChildren, expanded });
      if (expanded) visit(children, depth + 1);
    }
  };
  visit(roots, 0);
  return rows;
}

export function subtreeIds(node: PlanNode): string[] {
  return node.children.length === 0 ? [] : [node.id, ...node.children.flatMap(subtreeIds)];
}

export function splitHighlight(text: string, query: string): { text: string; match: boolean }[] {
  const needle = query.trim().toLowerCase();
  const haystack = text.toLowerCase();
  if (!needle || haystack.length !== text.length) return [{ text, match: false }];
  const parts: { text: string; match: boolean }[] = [];
  let from = 0;
  for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, from)) {
    if (at > from) parts.push({ text: text.slice(from, at), match: false });
    from = at + needle.length;
    parts.push({ text: text.slice(at, from), match: true });
  }
  if (from < text.length) parts.push({ text: text.slice(from), match: false });
  return parts;
}

export type PeekCard =
  | { kind: 'notice'; title: string; tone: 'success' | 'danger'; text: string }
  | { kind: 'text'; title: string; text: string }
  | { kind: 'request'; title: string; method: string; url: string; defaults: string }
  | { kind: 'entries'; title: string; entries: InspectionEntry[]; collapsed?: boolean }
  | { kind: 'code'; title: string; language: string; code: string }
  | { kind: 'variables'; title: string; variables: { name: string; source: string; uncertain: boolean; sourceId?: string }[] }
  | { kind: 'defines'; title: string; names: string[] }
  | { kind: 'changes'; title: string; added: boolean; properties: PropertyChange[]; note: string };

const JAVA_PARAMETERS_NOTE =
  'Java Request parameters: client defaults loaded on approval. Values for matching parameters are kept; ' +
  'parameters not supported by the selected client are removed.';

function changeCards(node: PlanNode): { before: PeekCard[]; type: 'first' | 'last' } {
  const change = node.change;
  const cards: PeekCard[] = [];
  const added = node.changeKind === 'ADDED';
  if (added) {
    cards.push({ kind: 'notice', title: 'Review', tone: 'success', text: 'Added by this review, not applied yet.' });
  }
  if (change && (change.properties.length > 0 || change.javaParametersPending)) {
    cards.push({
      kind: 'changes',
      title: 'Changes',
      added,
      properties: change.properties,
      note: change.javaParametersPending ? JAVA_PARAMETERS_NOTE : '',
    });
  }
  if (change?.movedTo) cards.push({ kind: 'text', title: 'Moved to', text: change.movedTo });
  if (node.changeKind === 'REMOVED') {
    cards.push({ kind: 'notice', title: 'Review', tone: 'danger', text: 'Removed by this review, not applied yet.' });
  }
  return { before: cards, type: added ? 'first' : 'last' };
}

export function inspectorCards(node: PlanNode, details: ElementDetails | null): PeekCard[] {
  const { before, type } = changeCards(node);
  const typeCard: PeekCard = {
    kind: 'text',
    title: 'Type',
    text: details?.typeLabel ?? node.typeLabel ?? details?.type ?? node.type,
  };
  const cards = type === 'first' ? [typeCard, ...before] : [...before, typeCard];
  if (!details) return cards;

  const inspection = details.inspection;
  if (details.method || details.url) {
    cards.push({
      kind: 'request',
      title: 'Request',
      method: details.method,
      url: details.url,
      defaults: inspection?.inheritedDefaults ?? '',
    });
  }
  if (inspection) {
    for (const section of inspection.sections) {
      if (section.entries.length > 0) cards.push({ kind: 'entries', ...section });
    }
    for (const [title, entries] of [
      ['Headers', inspection.headers],
      ['Parameters', inspection.parameters],
    ] as const) {
      if (entries.length > 0) cards.push({ kind: 'entries', title: `${title} (${entries.length})`, entries });
    }
    if (inspection.body?.trim()) cards.push({ kind: 'code', title: 'Body', language: '', code: inspection.body });
    for (const block of inspection.codeBlocks) {
      if (block.code?.trim()) {
        cards.push({ kind: 'code', title: block.label, language: block.language, code: block.code });
      }
    }
  }
  if (details.assertions.length > 0) {
    cards.push({ kind: 'text', title: 'Assertions', text: details.assertions.join('\n') });
  }
  if (inspection && inspection.extractors.length > 0) {
    cards.push({
      kind: 'text',
      title: 'Extractors',
      text: inspection.extractors.map((use) => `\${${use.variable}} ← ${use.expression ?? ''}`).join('\n'),
    });
  }
  if (inspection && inspection.definedVariables.length > 0) {
    cards.push({ kind: 'defines', title: 'Defines variables', names: inspection.definedVariables });
  }
  if (details.variables.length > 0) {
    cards.push({
      kind: 'variables',
      title: 'Variables',
      variables: details.variables.map((variable) => ({
        name: variable.name,
        source:
          variable.confidence === 'UNDEFINED'
            ? 'not defined in this plan'
            : variable.confidence === 'POSSIBLE'
              ? `possibly from ${variable.source} header`
              : variable.source,
        uncertain: variable.confidence !== 'CONFIRMED',
        sourceId: variable.sourceId,
      })),
    });
  }
  if (!inspection && details.properties.length > 0) {
    cards.push({
      kind: 'entries',
      title: `Properties (${details.properties.length})`,
      collapsed: true,
      entries: details.properties.map((property) => ({
        label: propertyLabel(property.name),
        value: property.value,
      })),
    });
  }
  return cards;
}

export function cardText(card: PeekCard): string {
  switch (card.kind) {
    case 'request':
      return card.url;
    case 'entries':
      return card.entries.map((entry) => `${entry.label}: ${entry.value}`).join('\n');
    case 'code':
      return card.code;
    case 'variables':
      return card.variables.map((variable) => `\${${variable.name}} ← ${variable.source}`).join('\n');
    case 'defines':
      return card.names.map((name) => `\${${name}}`).join('\n');
    case 'changes':
      return [
        ...card.properties.map((property) => {
          const after = property.after ?? '(none)';
          const value = card.added ? after : `${property.before ?? '(none)'} → ${after}`;
          return `${propertyLabel(property.name)}: ${value}`;
        }),
        ...(card.note ? [card.note] : []),
      ].join('\n');
    default:
      return card.text;
  }
}

/** The single-card copy button gives just the URL; "Copy all" includes everything the card shows. */
function requestText(card: Extract<PeekCard, { kind: 'request' }>): string {
  const request = [card.method, card.url].filter(Boolean).join(' ');
  return card.defaults ? `${request}\nDefaults: ${card.defaults}` : request;
}

export function allCardsText(name: string, breadcrumb: string, cards: PeekCard[]): string {
  const blocks = cards
    .map((card) => ({ title: card.title, text: card.kind === 'request' ? requestText(card) : cardText(card) }))
    .filter((block) => block.text.trim())
    .map(({ title, text }) => (text.includes('\n') ? `${title}:\n${text}` : `${title}: ${text}`));
  return [[name, breadcrumb].filter(Boolean).join('\n'), ...blocks].join('\n\n');
}

/** Text that refers to an element in the composer; expanded with its id when the message is sent. */
export const mentionToken = (name: string) => `@[${name}]`;

export interface ElementMention {
  token: string;
  id: string;
  type: string;
}

/** Elements a draft refers to. When several share a name, the most recently mentioned ones apply. */
export function mentionedElements(text: string, mentions: ElementMention[]): ElementMention[] {
  return [...new Set(mentions.map((mention) => mention.token))].flatMap((token) => {
    const uses = text.split(token).length - 1;
    if (uses === 0) return [];
    const latest = mentions.filter((mention) => mention.token === token).slice(-uses);
    return latest.filter((mention, at) => latest.findIndex((other) => other.id === mention.id) === at);
  });
}
