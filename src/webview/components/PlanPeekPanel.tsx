import React, { useState } from 'react';
import type { ElementDetails, PlanNode, PlanSnapshot } from '../../daemon/types';
import {
  CategoryIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  CodeIcon,
  PlayIcon,
  SaveIcon,
} from './Icons';

interface PlanPeekPanelProps {
  plan: PlanSnapshot | null;
  selectedId: string | null;
  elementDetails: ElementDetails | null;
  smokeRunning: boolean;
  onSelectElement: (id: string) => void;
  onRunSmoke: () => void;
  onSavePlan: () => void;
  onOpenXml: () => void;
  onEditScript: (id: string, language?: string) => void;
  onClose: () => void;
}

const changeBadgeClass = (kind?: string) => {
  switch (kind) {
    case 'ADDED':
      return 'fw-badge fw-badge-success';
    case 'REMOVED':
      return 'fw-badge fw-badge-danger';
    case 'CHANGED':
    case 'MOVED':
      return 'fw-badge fw-badge-warn';
    default:
      return 'fw-badge';
  }
};

const confidenceBadgeClass = (confidence: string) => {
  switch (confidence) {
    case 'CONFIRMED':
      return 'fw-badge fw-badge-success';
    case 'POSSIBLE':
      return 'fw-badge fw-badge-warn';
    case 'UNDEFINED':
      return 'fw-badge fw-badge-danger';
    default:
      return 'fw-badge';
  }
};

export const PlanPeekPanel: React.FC<PlanPeekPanelProps> = ({
  plan,
  selectedId,
  elementDetails,
  smokeRunning,
  onSelectElement,
  onRunSmoke,
  onSavePlan,
  onOpenXml,
  onEditScript,
  onClose,
}) => {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [showAllProps, setShowAllProps] = useState(false);

  const toggleCollapse = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderNode = (node: PlanNode, depth: number): React.ReactNode => {
    const hasChildren = node.children && node.children.length > 0;
    const isCollapsed = collapsed.has(node.id);
    const isSelected = selectedId === node.id;

    return (
      <div key={node.id}>
        <div
          className={`fw-tree-row ${isSelected ? 'selected' : ''} ${!node.enabled ? 'disabled' : ''}`}
          style={{ paddingLeft: `${6 + depth * 14}px` }}
          role="treeitem"
          aria-selected={isSelected}
          aria-expanded={hasChildren ? !isCollapsed : undefined}
          tabIndex={0}
          onClick={() => {
            if (node.id) onSelectElement(node.id);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              if (node.id) onSelectElement(node.id);
            }
          }}
        >
          <span
            className="fw-tree-caret"
            onClick={(e) => {
              if (!hasChildren) return;
              e.stopPropagation();
              toggleCollapse(node.id);
            }}
          >
            {hasChildren ? (isCollapsed ? <ChevronRightIcon size={11} /> : <ChevronDownIcon size={11} />) : null}
          </span>
          <CategoryIcon category={node.category} isScript={node.isScript} size={13} />
          <div className="fw-tree-label-wrap">
            <span className="fw-tree-name">{node.name || node.type}</span>
            {node.summary && <span className="fw-tree-summary">{node.summary}</span>}
          </div>
          {node.changeKind && (
            <span className={changeBadgeClass(node.changeKind)} style={{ fontSize: 'var(--fw-text-sm)', padding: '1px 5px' }}>
              {node.changeKind}
            </span>
          )}
        </div>
        {hasChildren && !isCollapsed && node.children.map((child) => renderNode(child, depth + 1))}
      </div>
    );
  };

  // JMeterTreeModel's invisible container root has an empty ElementIdResolver id ("").
  // Display its children (the actual TestPlan node) directly to avoid a duplicate nested Test Plan row.
  const treeRoots: PlanNode[] = plan?.root
    ? (plan.root.id === '' || plan.root.className === '') && plan.root.children.length > 0
      ? plan.root.children
      : [plan.root]
    : [];

  return (
    <aside className="fw-peek" aria-label="Test plan panel">
      <div className="fw-pane-header">
        <div className="fw-pane-title" style={{ overflow: 'hidden' }}>
          <span>Test plan</span>
          {plan?.dirty && (
            <span className="fw-badge fw-badge-warn" style={{ fontSize: 'var(--fw-text-sm)', padding: '1px 5px' }}>
              Modified
            </span>
          )}
        </div>
        <div className="fw-header-group" style={{ gap: '2px' }}>
          <button
            type="button"
            className="fw-icon-btn"
            title="Run smoke test"
            aria-label="Run smoke test"
            disabled={!plan || smokeRunning}
            onClick={onRunSmoke}
          >
            <PlayIcon size={12} />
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
            title="Open raw .jmx XML"
            aria-label="Open raw XML"
            onClick={onOpenXml}
          >
            <CodeIcon size={13} />
          </button>
          <button
            type="button"
            className="fw-icon-btn"
            title="Close Test plan panel"
            aria-label="Close Test plan panel"
            onClick={onClose}
          >
            <CloseIcon size={13} />
          </button>
        </div>
      </div>

      {plan && (
        <div
          className="fw-small fw-muted"
          style={{
            padding: '5px 10px',
            borderBottom: '1px solid var(--fw-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {plan.planName || 'Untitled'}
          </span>
          {plan.pendingChanges > 0 && (
            <span className="fw-badge fw-badge-warn fw-tabular">{plan.pendingChanges} pending</span>
          )}
        </div>
      )}

      <div className="fw-tree-scroll" role="tree" aria-label="JMeter test plan tree">
        {treeRoots.length === 0 ? (
          <div className="fw-empty">No test plan loaded.</div>
        ) : (
          treeRoots.map((node) => renderNode(node, 0))
        )}
      </div>

      {elementDetails && (
        <div className="fw-inspector" aria-label="Element inspector">
          <div className="fw-inspector-head">
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, fontSize: 'var(--fw-text-sm)' }}>
                <CategoryIcon category={elementDetails.category} isScript={elementDetails.isScript} size={13} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {elementDetails.name || elementDetails.type}
                </span>
              </div>
              <div className="fw-small fw-muted fw-tabular">{elementDetails.type}</div>
            </div>
            {!elementDetails.enabled && <span className="fw-badge">Disabled</span>}
          </div>

          {(elementDetails.method || elementDetails.url) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              {elementDetails.method && (
                <span className="fw-badge fw-badge-info fw-tabular">{elementDetails.method}</span>
              )}
              {elementDetails.url && (
                <span className="fw-small fw-tabular" style={{ wordBreak: 'break-all' }}>
                  {elementDetails.url}
                </span>
              )}
            </div>
          )}

          {elementDetails.isScript && (
            <button
              type="button"
              className="fw-btn fw-btn-primary"
              onClick={() => onEditScript(elementDetails.id, elementDetails.scriptLanguage)}
            >
              <CodeIcon size={13} />
              <span>Edit {elementDetails.scriptLanguage === 'javascript' ? 'JS' : 'Groovy'} Script</span>
            </button>
          )}

          {elementDetails.assertions.length > 0 && (
            <div>
              <div className="fw-small fw-muted" style={{ marginBottom: '4px', fontWeight: 600 }}>
                Assertions
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                {elementDetails.assertions.map((a, i) => (
                  <span key={`${a}-${i}`} className="fw-badge">
                    {a}
                  </span>
                ))}
              </div>
            </div>
          )}

          {elementDetails.variables.length > 0 && (
            <div>
              <div className="fw-small fw-muted" style={{ marginBottom: '4px', fontWeight: 600 }}>
                Variables
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                {elementDetails.variables.map((v) => (
                  <span
                    key={`${v.name}-${v.source}`}
                    className={confidenceBadgeClass(v.confidence)}
                    title={v.source ? `${v.confidence}: ${v.source}` : v.confidence}
                  >
                    ${`{${v.name}}`}
                  </span>
                ))}
              </div>
            </div>
          )}

          {elementDetails.properties.length > 0 && (
            <div>
              <button
                type="button"
                className="fw-btn fw-btn-ghost fw-btn-sm"
                style={{ paddingLeft: 0 }}
                onClick={() => setShowAllProps((prev) => !prev)}
              >
                {showAllProps ? <ChevronDownIcon size={11} /> : <ChevronRightIcon size={11} />}
                <span>Properties ({elementDetails.properties.length})</span>
              </button>
              {showAllProps && (
                <div className="fw-inspector-props">
                  {elementDetails.properties.map((p) => (
                    <div key={p.name} className="fw-prop-row">
                      <span className="fw-prop-key" title={p.name}>
                        {p.name}
                      </span>
                      <span className="fw-prop-val">{p.value}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
