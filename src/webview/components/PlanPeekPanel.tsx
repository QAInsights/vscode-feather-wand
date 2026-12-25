import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ElementDetails, PlanNode, PlanSearchResult, PlanSnapshot } from '../../daemon/types';
import {
  ancestorsOf,
  expandedByDefault,
  findMatches,
  indexPlan,
  peekRoots,
  planCensus,
  rowsWithAncestors,
  splitHighlight,
  subtreeIds,
  visibleRows,
  type PeekFilter,
} from '../lib/planPeek';
import { useMenuKeyboard } from '../lib/useMenuKeyboard';
import { CopyButton } from './CopyButton';
import {
  CategoryIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  CloseIcon,
  CodeIcon,
  CollapseAllIcon,
  ExpandAllIcon,
  MentionIcon,
  PinIcon,
  SaveIcon,
  SearchIcon,
} from './Icons';
import { PlanPeekInspector } from './PlanPeekInspector';
import { ResizeHandle } from './ResizeHandle';

const MIN_WIDTH = 240;
const MAX_WIDTH = 560;
const MIN_DETAILS_HEIGHT = 96;
const MIN_TREE_HEIGHT = 120;
const MAX_HISTORY = 16;
const SEARCH_DELAY_MS = 150;
const NO_IDS: ReadonlySet<string> = new Set();

const FILTER_LABELS: Record<PeekFilter, string> = {
  all: 'All',
  requests: 'Requests',
  warnings: 'Warnings',
  changes: 'Changes',
};

const changeText = (kind: string) => `${kind.charAt(0)}${kind.slice(1).toLowerCase()}`;

export interface PeekLayout {
  width: number | null;
  detailsHeight: number | null;
}

interface PlanPeekPanelProps {
  plan: PlanSnapshot | null;
  /** Shown until a plan has loaded. */
  emptyText: string;
  selectedId: string | null;
  elementDetails: ElementDetails | null;
  searchResult: PlanSearchResult | null;
  /** Element the agent is working on right now. */
  activityId: string | null;
  pinned: boolean;
  layout: PeekLayout;
  onSelectElement: (id: string | null) => void;
  onSearch: (query: string) => void;
  onEditElement: (node: PlanNode, path: number[]) => void;
  onToggleElement: (node: PlanNode) => void;
  onMention: (node: PlanNode) => void;
  onCopy: (text: string) => void;
  onSavePlan: () => void;
  onPinnedChange: (pinned: boolean) => void;
  onLayoutChange: (layout: PeekLayout) => void;
  onClose: () => void;
}

const Highlighted: React.FC<{ text: string; query: string }> = ({ text, query }) => (
  <>
    {splitHighlight(text, query).map((part, index) =>
      part.match ? <mark key={index}>{part.text}</mark> : <React.Fragment key={index}>{part.text}</React.Fragment>,
    )}
  </>
);

export const PlanPeekPanel: React.FC<PlanPeekPanelProps> = ({
  plan,
  emptyText,
  selectedId,
  elementDetails,
  searchResult,
  activityId,
  pinned,
  layout,
  onSelectElement,
  onSearch,
  onEditElement,
  onToggleElement,
  onMention,
  onCopy,
  onSavePlan,
  onPinnedChange,
  onLayoutChange,
  onClose,
}) => {
  const [expansion, setExpansion] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [collapsedMatches, setCollapsedMatches] = useState<ReadonlySet<string>>(NO_IDS);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [chosenFilter, setFilter] = useState<PeekFilter>('all');
  const [history, setHistory] = useState<string[]>([]);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const inspectorRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const focusTreeRef = useRef(false);
  const { menuRef, onMenuKeyDown } = useMenuKeyboard(menu !== null, () => closeMenu(), menu?.id);

  const roots = useMemo(() => peekRoots(plan), [plan]);
  const index = useMemo(() => indexPlan(roots), [roots]);
  const census = useMemo(() => planCensus(index), [index]);
  const warnings = plan?.undefinedVariables;
  const hasPeekDetails = warnings !== undefined;
  const hasChanges = (plan?.pendingChanges ?? 0) > 0;
  const filter = chosenFilter === 'changes' && !hasChanges ? 'all' : chosenFilter;

  const trimmedQuery = query.trim();
  const filtering = trimmedQuery !== '' || filter !== 'all';
  const remoteKey = searchResult?.query === trimmedQuery ? searchResult.ids.join('\n') : '';
  const remoteIds = useMemo(() => (remoteKey ? new Set(remoteKey.split('\n')) : NO_IDS), [remoteKey]);
  const matches = useMemo(
    () => (filtering ? findMatches(index, trimmedQuery, filter, remoteIds) : []),
    [filtering, index, trimmedQuery, filter, remoteIds],
  );
  const rows = useMemo(
    () =>
      filtering
        ? visibleRows(roots, (node) => !collapsedMatches.has(node.id), rowsWithAncestors(index, matches))
        : visibleRows(roots, (node) => expansion.get(node.id) ?? expandedByDefault(node), null),
    [filtering, roots, collapsedMatches, index, matches, expansion],
  );

  const selected = selectedId ? index.get(selectedId) : undefined;
  const selectedNode = selected?.node;
  const isStaged = selectedNode?.changeKind === 'ADDED';
  const breadcrumb = selectedNode
    ? ancestorsOf(index, selectedNode.id)
        .map((node) => node.name)
        .join(' › ')
    : '';
  const details = elementDetails && elementDetails.id === selectedNode?.id ? elementDetails : null;
  const canEdit = Boolean(selectedNode) && !isStaged;
  const editLabel = selectedNode?.isScript ? 'Edit script' : 'Edit in IDE';
  const copyText = selectedNode
    ? details?.url || [...ancestorsOf(index, selectedNode.id), selectedNode].map((node) => node.name).join(' / ')
    : '';
  const matchIndex = Math.max(0, matches.indexOf(selectedId ?? ''));
  const focusableId = rows.some((row) => row.node.id === selectedId) ? selectedId : rows[0]?.node.id;

  const setExpanded = (ids: string[], expanded: boolean) => {
    if (filtering) {
      setCollapsedMatches((previous) => {
        const next = new Set(previous);
        for (const id of ids) {
          if (expanded) next.delete(id);
          else next.add(id);
        }
        return next;
      });
      return;
    }
    setExpansion((previous) => {
      const next = new Map(previous);
      for (const id of ids) next.set(id, expanded);
      return next;
    });
  };
  const reveal = (id: string) => {
    setExpansion((previous) => {
      const next = new Map(previous);
      for (const ancestor of ancestorsOf(index, id)) next.set(ancestor.id, true);
      return next;
    });
  };
  const rowElement = (id: string) =>
    treeRef.current?.querySelector<HTMLElement>(`[data-peek-id="${CSS.escape(id)}"]`);

  useEffect(() => {
    if (!trimmedQuery || !hasPeekDetails) return;
    const timer = window.setTimeout(() => onSearch(trimmedQuery), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [trimmedQuery, hasPeekDetails, plan?.version, onSearch]);

  useEffect(() => {
    setCollapsedMatches(NO_IDS);
    if (filtering && matches.length > 0 && !matches.includes(selectedId ?? '')) onSelectElement(matches[0]);
    // Only a new search or filter moves the selection; plan updates must not.
  }, [trimmedQuery, filter, remoteIds]);

  useEffect(() => {
    if (!hasChanges) return;
    for (const [id, { node }] of index) {
      if (node.changeKind) reveal(id);
    }
  }, [hasChanges]);

  useEffect(() => {
    if (activityId && index.has(activityId)) reveal(activityId);
  }, [activityId]);

  useLayoutEffect(() => {
    if (!activityId || document.activeElement === searchRef.current) return;
    rowElement(activityId)?.scrollIntoView({ block: 'nearest' });
  }, [activityId, expansion]);

  useLayoutEffect(() => {
    if (!selectedId) return;
    const row = rowElement(selectedId);
    row?.scrollIntoView({ block: 'nearest' });
    if (focusTreeRef.current) {
      focusTreeRef.current = false;
      row?.focus();
    }
  }, [selectedId, filtering]);

  useEffect(() => {
    inspectorRef.current?.scrollTo({ top: 0 });
  }, [selectedId]);

  useLayoutEffect(() => {
    const popover = menuRef.current;
    if (!menu || !popover) return;
    popover.showPopover();
    const { width, height } = popover.getBoundingClientRect();
    popover.style.left = `${Math.max(4, Math.min(menu.x, window.innerWidth - width - 4))}px`;
    popover.style.top = `${Math.max(4, Math.min(menu.y, window.innerHeight - height - 4))}px`;
    // Not popover="auto": where the menu opens on mouse down, its light dismiss closes it on mouse up.
    const dismiss = (event: Event) => {
      if (event.type === 'blur' || !popover.contains(event.target as Node)) setMenu(null);
    };
    document.addEventListener('pointerdown', dismiss, true);
    window.addEventListener('blur', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      window.removeEventListener('blur', dismiss);
    };
  }, [menu]);

  const focusTree = () => {
    const row = focusableId ? rowElement(focusableId) : null;
    (row ?? panelRef.current)?.focus();
  };
  function closeMenu() {
    setMenu(null);
    focusTree();
  }
  const openSearch = () => {
    setSearchOpen(true);
    window.requestAnimationFrame(() => searchRef.current?.select());
  };
  const closeSearch = () => {
    setQuery('');
    setSearchOpen(false);
    focusTree();
  };
  const clearAll = () => {
    setFilter('all');
    closeSearch();
  };
  const stepMatch = (delta: 1 | -1) => {
    if (matches.length === 0) return;
    const current = matches.indexOf(selectedId ?? '');
    const next = current < 0 ? 0 : (current + delta + matches.length) % matches.length;
    if (collapsedMatches.size > 0) setExpanded(ancestorsOf(index, matches[next]).map((node) => node.id), true);
    onSelectElement(matches[next]);
  };
  const goTo = (id: string) => {
    if (filtering && !rows.some((row) => row.node.id === id)) {
      setFilter('all');
      setQuery('');
    }
    reveal(id);
    focusTreeRef.current = true;
    onSelectElement(id);
  };
  const jumpTo = (id: string) => {
    if (!index.has(id) || id === selectedId) return;
    if (selectedId) setHistory((previous) => [...previous, selectedId].slice(-MAX_HISTORY));
    goTo(id);
  };
  const reachable = history.filter((id) => index.has(id));
  const goBack = () => {
    setHistory(reachable.slice(0, -1));
    goTo(reachable[reachable.length - 1]);
  };
  const edit = (id: string) => {
    const entry = index.get(id);
    if (entry && entry.node.changeKind !== 'ADDED') onEditElement(entry.node, entry.livePath);
  };

  const onTreeKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const at = rows.findIndex((row) => row.node.id === focusableId);
    const row = rows[at];
    if (!row) return;
    let next: string | undefined;
    switch (event.key) {
      case 'ArrowDown':
        next = rows[selectedNode ? at + 1 : at]?.node.id;
        break;
      case 'ArrowUp':
        next = rows[at - 1]?.node.id;
        break;
      case 'Home':
        next = rows[0].node.id;
        break;
      case 'End':
        next = rows[rows.length - 1].node.id;
        break;
      case 'ArrowRight':
        if (row.hasChildren && !row.expanded) setExpanded([row.node.id], true);
        else if (row.hasChildren) next = rows[at + 1]?.node.id;
        break;
      case 'ArrowLeft':
        if (row.expanded) setExpanded([row.node.id], false);
        else next = index.get(row.node.id)?.parent?.id;
        break;
      case ' ':
        next = row.node.id;
        break;
      case 'Enter':
        edit(row.node.id);
        break;
      default:
        return;
    }
    event.preventDefault();
    if (next === undefined) return;
    rowElement(next)?.focus();
    onSelectElement(next);
  };

  const onPanelKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      event.stopPropagation();
      openSearch();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (searchOpen) closeSearch();
      else if (filtering) clearAll();
      else onClose();
    }
  };

  const menuEntry = menu ? index.get(menu.id) : undefined;
  const menuItems = menuEntry && [
    { label: menuEntry.node.isScript ? 'Edit script' : 'Edit in IDE', disabled: isStaged, run: () => edit(menuEntry.node.id) },
    { label: 'Mention in chat', disabled: isStaged, run: () => onMention(menuEntry.node) },
    {
      label: menuEntry.node.enabled ? 'Disable element' : 'Enable element',
      disabled: isStaged || !hasPeekDetails || menuEntry.node.category === 'plan',
      run: () => onToggleElement(menuEntry.node),
    },
    null,
    { label: 'Copy URL / path', disabled: isStaged, run: () => onCopy(copyText) },
    ...(menuEntry.node.children.length > 0
      ? [
          null,
          { label: 'Expand subtree', disabled: false, run: () => setExpanded(subtreeIds(menuEntry.node), true) },
          { label: 'Collapse subtree', disabled: false, run: () => setExpanded(subtreeIds(menuEntry.node), false) },
        ]
      : []),
  ];

  const filters: PeekFilter[] = [
    'all',
    'requests',
    ...(hasPeekDetails ? (['warnings'] as const) : []),
    ...(hasChanges ? (['changes'] as const) : []),
  ];

  return (
    <aside
      ref={panelRef}
      className="fw-peek"
      aria-label="Test plan panel"
      tabIndex={-1}
      style={layout.width === null ? undefined : ({ '--fw-peek-width': `${layout.width}px` } as React.CSSProperties)}
      onKeyDown={onPanelKeyDown}
    >
      <ResizeHandle
        label="Resize test plan panel"
        orientation="vertical"
        className="fw-peek-resize"
        min={MIN_WIDTH}
        max={() => {
          const isOverlay = panelRef.current !== null && getComputedStyle(panelRef.current).position === 'absolute';
          return Math.min(MAX_WIDTH, window.innerWidth * (isOverlay ? 0.9 : 0.5));
        }}
        measure={() => panelRef.current?.offsetWidth ?? MIN_WIDTH}
        value={layout.width}
        onResize={(width) => onLayoutChange({ ...layout, width })}
      />
      <div className="fw-pane-header fw-peek-header">
        <div className="fw-pane-title fw-peek-title">
          <span>Test plan</span>
          {plan?.dirty && <span className="fw-small fw-muted">Unsaved</span>}
        </div>
        <div className="fw-header-group fw-peek-header-actions">
          <button
            type="button"
            className="fw-btn fw-btn-sm"
            disabled={!canEdit}
            title={
              isStaged
                ? 'Not in the plan until you accept.'
                : selectedNode?.isScript
                  ? 'Open the script in an editor'
                  : 'Open this element in the JMX editor'
            }
            onClick={() => selectedNode && edit(selectedNode.id)}
          >
            <CodeIcon size={12} />
            <span>{editLabel}</span>
          </button>
          <button
            type="button"
            className={`fw-icon-btn ${searchOpen ? 'active' : ''}`}
            title="Search plan (Ctrl+F)"
            aria-label="Search plan"
            aria-expanded={searchOpen}
            onClick={searchOpen ? closeSearch : openSearch}
          >
            <SearchIcon size={13} />
          </button>
          <button
            type="button"
            className={`fw-icon-btn ${pinned ? 'active' : ''}`}
            title="Keep open after sending"
            aria-label="Keep open after sending"
            aria-pressed={pinned}
            onClick={() => onPinnedChange(!pinned)}
          >
            <PinIcon size={13} filled={pinned} />
          </button>
          <button
            type="button"
            className="fw-icon-btn"
            title="Save test plan"
            aria-label="Save test plan"
            disabled={!plan}
            onClick={onSavePlan}
          >
            <SaveIcon size={13} />
          </button>
          <button
            type="button"
            className="fw-icon-btn"
            title="Close (Esc)"
            aria-label="Close Test plan panel"
            onClick={onClose}
          >
            <CloseIcon size={13} />
          </button>
        </div>
      </div>

      {plan && (
        <div className="fw-small fw-muted fw-plan-name-row">
          <span className="fw-plan-name">{plan.planName || 'Untitled'}</span>
          {hasChanges && (
            <span className="fw-badge fw-badge-warn fw-plan-pending">
              {plan.pendingChanges} {plan.pendingChanges === 1 ? 'change' : 'changes'} · not applied
            </span>
          )}
        </div>
      )}

      <div className="fw-peek-tools">
        {searchOpen && (
          <div className="fw-peek-search" role="search">
            <input
              ref={searchRef}
              autoFocus
              type="text"
              value={query}
              placeholder="Search elements, URLs, variables…"
              aria-label="Search elements"
              spellCheck={false}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                event.preventDefault();
                stepMatch(event.shiftKey ? -1 : 1);
              }}
            />
            {filtering && (
              <span className="fw-small fw-muted fw-tabular" role="status">
                {matches.length === 0 ? '0 matches' : `${matchIndex + 1}/${matches.length}`}
              </span>
            )}
            {matches.length > 1 && (
              <>
                <button
                  type="button"
                  className="fw-icon-btn"
                  title="Previous match (Shift+Enter)"
                  aria-label="Previous match"
                  onClick={() => stepMatch(-1)}
                >
                  <ChevronUpIcon size={12} />
                </button>
                <button
                  type="button"
                  className="fw-icon-btn"
                  title="Next match (Enter)"
                  aria-label="Next match"
                  onClick={() => stepMatch(1)}
                >
                  <ChevronDownIcon size={12} />
                </button>
              </>
            )}
            <button
              type="button"
              className="fw-icon-btn"
              title="Close search (Esc)"
              aria-label="Close search"
              onClick={closeSearch}
            >
              <CloseIcon size={12} />
            </button>
          </div>
        )}
        <div className="fw-peek-filter-row">
          <div className="fw-peek-filters" role="group" aria-label="Filter elements">
            {filters.map((item) => (
              <button
                key={item}
                type="button"
                className={`fw-peek-filter ${filter === item ? 'active' : ''}`}
                aria-pressed={filter === item}
                onClick={() => setFilter(item)}
              >
                {FILTER_LABELS[item]}
              </button>
            ))}
          </div>
          <div className="fw-header-group fw-peek-header-actions">
            <button
              type="button"
              className="fw-icon-btn"
              title="Expand all"
              aria-label="Expand all"
              onClick={() => setExpanded(roots.flatMap(subtreeIds), true)}
            >
              <ExpandAllIcon size={13} />
            </button>
            <button
              type="button"
              className="fw-icon-btn"
              title="Collapse all"
              aria-label="Collapse all"
              onClick={() => {
                setExpanded(roots.flatMap(subtreeIds), false);
                setExpanded(roots.map((root) => root.id), true);
              }}
            >
              <CollapseAllIcon size={13} />
            </button>
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="fw-tree-scroll fw-peek-empty">
          <span>{filtering && plan ? 'No matching elements' : emptyText}</span>
          {filtering && plan && (
            <button type="button" className="fw-btn fw-btn-ghost fw-btn-sm" onClick={clearAll}>
              Clear search
            </button>
          )}
        </div>
      ) : (
        <div
          ref={treeRef}
          className="fw-tree-scroll"
          role="tree"
          aria-label="Test plan elements"
          onKeyDown={onTreeKeyDown}
        >
          {rows.map(({ node, depth, hasChildren, expanded }) => (
            <div
              key={node.id}
              data-peek-id={node.id}
              className={[
                'fw-tree-row',
                node.id === selectedId ? 'selected' : '',
                node.enabled && node.changeKind !== 'REMOVED' ? '' : 'disabled',
                node.id === activityId ? 'is-agent-active' : '',
              ].join(' ')}
              style={{ paddingLeft: 6 + depth * 16 }}
              role="treeitem"
              aria-level={depth + 1}
              aria-selected={node.id === selectedId}
              aria-expanded={hasChildren ? expanded : undefined}
              tabIndex={node.id === focusableId ? 0 : -1}
              onClick={() => onSelectElement(node.id)}
              onDoubleClick={() => edit(node.id)}
              onContextMenu={(event) => {
                event.preventDefault();
                onSelectElement(node.id);
                const box = event.currentTarget.getBoundingClientRect();
                const fromKeyboard = event.clientX === 0 && event.clientY === 0;
                setMenu({
                  id: node.id,
                  x: fromKeyboard ? box.left + 24 : event.clientX,
                  y: fromKeyboard ? box.bottom : event.clientY,
                });
              }}
            >
              <span
                className="fw-tree-caret"
                onClick={(event) => {
                  if (!hasChildren) return;
                  event.stopPropagation();
                  setExpanded([node.id], !expanded);
                }}
                onDoubleClick={(event) => event.stopPropagation()}
              >
                {hasChildren ? expanded ? <ChevronDownIcon size={11} /> : <ChevronRightIcon size={11} /> : null}
              </span>
              <CategoryIcon category={node.category} isScript={node.isScript} size={13} />
              <div className="fw-tree-label-wrap">
                <span className="fw-tree-name">
                  <Highlighted text={node.name || node.typeLabel || node.type} query={trimmedQuery} />
                </span>
                {node.summary && (
                  <span className="fw-tree-summary">
                    <Highlighted text={node.summary} query={trimmedQuery} />
                  </span>
                )}
              </div>
              {node.changeKind && (
                <span className={`fw-tree-change fw-tree-change-${node.changeKind.toLowerCase()}`}>
                  {changeText(node.changeKind)}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      <ResizeHandle
        label="Resize properties inspector"
        orientation="horizontal"
        className="fw-peek-splitter"
        min={MIN_DETAILS_HEIGHT}
        max={() =>
          (inspectorRef.current?.offsetHeight ?? 0) +
          (panelRef.current?.querySelector<HTMLElement>('.fw-tree-scroll')?.offsetHeight ?? 0) -
          MIN_TREE_HEIGHT
        }
        measure={() => inspectorRef.current?.offsetHeight ?? MIN_DETAILS_HEIGHT}
        value={layout.detailsHeight}
        onResize={(detailsHeight) => onLayoutChange({ ...layout, detailsHeight })}
      />
      <div
        ref={inspectorRef}
        className={`fw-inspector ${layout.detailsHeight === null ? 'is-auto' : ''}`}
        style={layout.detailsHeight === null ? undefined : { height: layout.detailsHeight }}
        role="region"
        aria-label="Element inspector"
      >
        {selectedNode ? (
          <PlanPeekInspector
            node={selectedNode}
            details={details}
            breadcrumb={breadcrumb}
            canGoBack={reachable.length > 0}
            resolveName={(id) => index.get(id)?.node.name}
            onBack={goBack}
            onJump={jumpTo}
            onCopy={onCopy}
          />
        ) : (
          <span className="fw-small fw-muted">Select an element to view details.</span>
        )}
      </div>

      <div className="fw-peek-footer fw-small fw-muted">
        <span>Live plan · includes unsaved edits</span>
        <div className="fw-peek-footer-actions">
          <span>
            {census.groups} {census.groups === 1 ? 'group' : 'groups'} · {census.requests}{' '}
            {census.requests === 1 ? 'request' : 'requests'}
          </span>
          {warnings !== undefined && warnings > 0 && (
            <button
              type="button"
              className="fw-badge fw-badge-warn fw-peek-warning"
              title="Show elements that use undefined variables"
              onClick={() => setFilter('warnings')}
            >
              {warnings} undefined {warnings === 1 ? 'var' : 'vars'}
            </button>
          )}
          <button
            type="button"
            className="fw-icon-btn"
            title="Mention in chat (@)"
            aria-label="Mention in chat"
            disabled={!canEdit}
            onClick={() => selectedNode && onMention(selectedNode)}
          >
            <MentionIcon size={13} />
          </button>
          <CopyButton label="Copy URL or element path" text={copyText} disabled={!canEdit} onCopy={onCopy} />
        </div>
      </div>

      {menuItems && (
        <div
          ref={menuRef}
          {...{ popover: 'manual' }}
          className="fw-menu fw-peek-menu"
          role="menu"
          aria-label={`Actions for ${menuEntry.node.name}`}
          onKeyDown={onMenuKeyDown}
        >
          {menuItems.map((item, position) =>
            item ? (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                className="fw-menu-item"
                disabled={item.disabled}
                onClick={() => {
                  closeMenu();
                  item.run();
                }}
              >
                {item.label}
              </button>
            ) : (
              <div key={`separator-${position}`} className="fw-menu-sep" role="separator" />
            ),
          )}
        </div>
      )}
    </aside>
  );
};
