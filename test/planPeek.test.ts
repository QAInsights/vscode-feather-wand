import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ElementDetails, PlanNode, PlanSnapshot } from '../src/daemon/types';
import {
  allCardsText,
  ancestorsOf,
  cardText,
  expandedByDefault,
  findMatches,
  indexPlan,
  inspectorCards,
  mentionedElements,
  peekRoots,
  planCensus,
  rowsWithAncestors,
  splitHighlight,
  visibleRows,
} from '../src/webview/lib/planPeek';
import { ActivityQueue, MIN_ACTIVITY_MS } from '../src/webview/lib/usePeekActivity';

const node = (id: string, category: PlanNode['category'], extra: Partial<PlanNode> = {}): PlanNode => ({
  id,
  name: id.split('/').pop() ?? '',
  className: 'x',
  type: 'Type',
  guiClass: '',
  category,
  enabled: true,
  summary: '',
  isScript: false,
  children: [],
  ...extra,
});

const added = node('staged:1', 'sampler', {
  name: 'New call',
  changeKind: 'ADDED',
  change: {
    kinds: ['ADDED'],
    beforePath: '',
    afterPath: 'Plan / Users / New call',
    javaParametersPending: false,
    properties: [{ name: 'HTTPSampler.path', before: null, after: '/checkout' }],
  },
});
const login = node('Plan/Users/Login', 'sampler', { warning: true, summary: 'POST /login' });
const users = node('Plan/Users', 'thread-group', {
  children: [added, login, node('Plan/Users/Loop', 'controller', { children: [node('Plan/Users/Loop/Get', 'sampler')] })],
});
const plan = node('Plan', 'plan', { children: [users] });
const snapshot = { root: node('', 'plan', { className: '', children: [plan] }) } as PlanSnapshot;
const roots = peekRoots(snapshot);
const index = indexPlan(roots);

const details = (extra: Partial<ElementDetails>): ElementDetails => ({
  id: login.id,
  name: 'Login',
  type: 'HTTPSamplerProxy',
  className: 'x',
  category: 'sampler',
  enabled: true,
  method: 'POST',
  url: 'https://example.com/login',
  assertions: [],
  variables: [],
  isScript: false,
  properties: [],
  ...extra,
});

describe('plan peek tree', () => {
  it('skips the container root and ignores staged rows in live paths and the census', () => {
    expect(roots).toEqual([plan]);
    expect(index.get(login.id)?.livePath).toEqual([0, 0, 0]);
    expect(planCensus(index)).toEqual({ groups: 1, requests: 2 });
    expect(ancestorsOf(index, login.id).map((item) => item.id)).toEqual(['Plan', 'Plan/Users']);
  });

  it('opens the plan and thread groups by default', () => {
    const ids = visibleRows(roots, expandedByDefault, null).map((row) => row.node.id);
    expect(ids).toEqual(['Plan', 'Plan/Users', 'staged:1', login.id, 'Plan/Users/Loop']);
  });

  it('filters by chip, text, staged values and daemon matches while keeping ancestors', () => {
    const none = new Set<string>();
    expect(findMatches(index, '', 'warnings', none)).toEqual([login.id]);
    expect(findMatches(index, '', 'changes', none)).toEqual(['staged:1']);
    expect(findMatches(index, 'CHECKOUT', 'all', none)).toEqual(['staged:1']);
    const remote = findMatches(index, 'secret', 'requests', new Set(['Plan/Users/Loop/Get', 'Plan/Users']));
    expect(remote).toEqual(['Plan/Users/Loop/Get']);
    expect([...rowsWithAncestors(index, remote)].sort()).toEqual([
      'Plan',
      'Plan/Users',
      'Plan/Users/Loop',
      'Plan/Users/Loop/Get',
    ]);
  });

  it('marks every match in a label', () => {
    expect(splitHighlight('Get target', 'GET')).toEqual([
      { text: 'Get', match: true },
      { text: ' tar', match: false },
      { text: 'get', match: true },
    ]);
  });
});

describe('plan peek inspector', () => {
  it('builds cards in the desktop order and copies them as text', () => {
    const cards = inspectorCards(
      login,
      details({
        typeLabel: 'HTTP Request',
        assertions: ['Status 200'],
        variables: [{ name: 'user', source: '', confidence: 'UNDEFINED' }],
        inspection: {
          inheritedDefaults: 'https://example.com',
          body: '{}',
          headers: [{ label: 'Authorization', value: 'Bearer ••••••••' }],
          parameters: [],
          sections: [{ title: 'Settings', entries: [{ label: 'Keep-Alive', value: 'Yes' }] }],
          codeBlocks: [],
          extractors: [{ variable: 'id', expression: '$.id' }],
          definedVariables: [],
        },
      }),
    );
    expect(cards.map((card) => card.title)).toEqual([
      'Type', 'Request', 'Settings', 'Headers (1)', 'Body', 'Assertions', 'Extractors', 'Variables',
    ]);
    const text = allCardsText('Login', 'Plan › Users', cards);
    expect(text).toContain('Login\nPlan › Users\n\nType: HTTP Request');
    expect(text).toContain('Request:\nPOST https://example.com/login\nDefaults: https://example.com');
    expect(text).toContain('Variables: ${user} ← not defined in this plan');
  });

  it('describes staged elements without daemon details', () => {
    const cards = inspectorCards(added, null);
    expect(cards.map((card) => card.kind)).toEqual(['text', 'notice', 'changes']);
    expect(cardText(cards[2])).toMatch(/: \/checkout$/);
  });

  it('falls back to collapsed raw properties on older daemons', () => {
    const cards = inspectorCards(
      login,
      details({ properties: [{ name: 'HTTPSampler.path', value: '/login', structured: false }] }),
    );
    expect(cards[cards.length - 1]).toMatchObject({ kind: 'entries', title: 'Properties (1)', collapsed: true });
  });
});

describe('mentionedElements', () => {
  const mention = (id: string) => ({ token: '@[Login]', id, type: 'HTTP Request' });

  it('sends only as many same-named elements as the draft mentions, preferring the latest', () => {
    const mentions = [mention('a'), mention('b')];
    expect(mentionedElements('check @[Login]', mentions).map((item) => item.id)).toEqual(['b']);
    expect(mentionedElements('@[Login] vs @[Login]', mentions).map((item) => item.id)).toEqual(['a', 'b']);
    expect(mentionedElements('no mention', mentions)).toEqual([]);
  });
});

describe('ActivityQueue', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('shows each element for the minimum time, in order, until the run ends', () => {
    const shown: (string | null)[] = [];
    const queue = new ActivityQueue((id) => shown.push(id));
    queue.enqueue('a');
    queue.enqueue('b');
    queue.enqueue('b');
    expect(shown).toEqual(['a']);
    vi.advanceTimersByTime(MIN_ACTIVITY_MS);
    expect(shown).toEqual(['a', 'b']);
    vi.advanceTimersByTime(MIN_ACTIVITY_MS * 3);
    queue.enqueue('c');
    queue.clear();
    vi.advanceTimersByTime(MIN_ACTIVITY_MS);
    expect(shown).toEqual(['a', 'b', 'c', null]);
  });
});
