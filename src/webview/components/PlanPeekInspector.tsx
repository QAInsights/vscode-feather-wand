import React from 'react';
import type { ElementDetails, PlanNode } from '../../daemon/types';
import { allCardsText, cardText, inspectorCards, type PeekCard } from '../lib/planPeek';
import { propertyLabel } from '../lib/toolLabels';
import { CopyButton } from './CopyButton';
import { CategoryIcon, ChevronLeftIcon } from './Icons';

const MAX_CHANGE_LENGTH = 240;

const METHOD_TONES: Record<string, string> = {
  GET: 'fw-badge-success',
  POST: 'fw-badge-info',
  PUT: 'fw-badge-warn',
  PATCH: 'fw-badge-warn',
  DELETE: 'fw-badge-danger',
};

const CHANGE_BADGES = {
  ADDED: { label: 'Added', tone: 'fw-badge-success' },
  CHANGED: { label: 'Changed', tone: 'fw-badge-warn' },
  REMOVED: { label: 'Removed', tone: 'fw-badge-danger' },
  MOVED: { label: 'Moved', tone: 'fw-badge-info' },
} as const;

const changeValue = (value: string | null) => {
  if (value === null) return '(none)';
  return value.length > MAX_CHANGE_LENGTH ? `${value.slice(0, MAX_CHANGE_LENGTH)}…` : value;
};

interface JumpTextProps {
  text: string;
  targetId?: string;
  targetName?: string;
  onJump: (id: string) => void;
}

const JumpText: React.FC<JumpTextProps> = ({ text, targetId, targetName, onJump }) =>
  targetId && targetName !== undefined ? (
    <button
      type="button"
      className="fw-peek-link"
      title={`Jump to ${targetName}`}
      aria-label={`${text}, jump to ${targetName}`}
      onClick={() => onJump(targetId)}
    >
      {text}
    </button>
  ) : (
    <>{text}</>
  );

const CardBody: React.FC<{
  card: PeekCard;
  resolveName: (id: string) => string | undefined;
  onJump: (id: string) => void;
}> = ({ card, resolveName, onJump }) => {
  const jump = (text: string, targetId?: string) => (
    <JumpText text={text} targetId={targetId} targetName={targetId && resolveName(targetId)} onJump={onJump} />
  );
  switch (card.kind) {
    case 'request':
      return (
        <>
          <div className="fw-peek-request">
            {card.method && (
              <span className={`fw-badge fw-tabular ${METHOD_TONES[card.method.toUpperCase()] ?? ''}`}>
                {card.method}
              </span>
            )}
            <span className="fw-peek-mono">{card.url}</span>
          </div>
          {card.defaults && <div className="fw-muted">Defaults: {card.defaults}</div>}
        </>
      );
    case 'entries':
      return (
        <dl className="fw-peek-entries">
          {card.entries.map((entry, index) => (
            <React.Fragment key={`${entry.label}-${index}`}>
              <dt>{entry.label}</dt>
              <dd className="fw-peek-mono">{jump(entry.value, entry.targetId)}</dd>
            </React.Fragment>
          ))}
        </dl>
      );
    case 'code':
      return <pre className="fw-peek-code">{card.code}</pre>;
    case 'variables':
      return (
        <ul className="fw-peek-lines">
          {card.variables.map((variable) => (
            <li key={variable.name} className={variable.uncertain ? 'is-uncertain' : undefined}>
              <span className="fw-peek-mono">{variable.name}</span>
              <span className="fw-muted"> ← </span>
              <span className="fw-peek-variable-source">{jump(variable.source, variable.sourceId)}</span>
            </li>
          ))}
        </ul>
      );
    case 'defines':
      return (
        <div className="fw-peek-pills">
          {card.names.map((name) => (
            <span key={name} className="fw-badge fw-badge-info fw-tabular">{`\${${name}}`}</span>
          ))}
        </div>
      );
    case 'changes':
      return (
        <>
          {card.properties.map((property) => (
            <div key={property.name} className="fw-peek-change">
              <div className="fw-muted">{propertyLabel(property.name)}</div>
              <div className="fw-peek-change-value">
                {!card.added && (
                  <>
                    <del>{changeValue(property.before)}</del>
                    <span className="fw-muted"> → </span>
                  </>
                )}
                <ins>{changeValue(property.after)}</ins>
              </div>
            </div>
          ))}
          {card.note && <div className="fw-muted">{card.note}</div>}
        </>
      );
    default:
      return <div className="fw-peek-text">{card.text}</div>;
  }
};

interface PlanPeekInspectorProps {
  node: PlanNode;
  details: ElementDetails | null;
  breadcrumb: string;
  canGoBack: boolean;
  resolveName: (id: string) => string | undefined;
  onBack: () => void;
  onJump: (id: string) => void;
  onCopy: (text: string) => void;
}

export const PlanPeekInspector: React.FC<PlanPeekInspectorProps> = ({
  node,
  details,
  breadcrumb,
  canGoBack,
  resolveName,
  onBack,
  onJump,
  onCopy,
}) => {
  const cards = inspectorCards(node, details);
  const name = node.name || node.typeLabel || node.type;
  const change = node.changeKind && CHANGE_BADGES[node.changeKind];

  return (
    <>
      <div className="fw-inspector-head">
        <div className="fw-inspector-title-wrap">
          <div className="fw-inspector-title">
            <CategoryIcon category={node.category} isScript={node.isScript} size={13} />
            <span className="fw-inspector-element-name" title={name}>
              {name}
            </span>
          </div>
          {breadcrumb && (
            <div className="fw-small fw-muted fw-peek-breadcrumb" title={breadcrumb}>
              {breadcrumb}
            </div>
          )}
        </div>
        <div className="fw-peek-head-actions">
          {canGoBack && (
            <button
              type="button"
              className="fw-btn fw-btn-ghost fw-btn-sm"
              title="Back to previously inspected element"
              onClick={onBack}
            >
              <ChevronLeftIcon size={12} />
              <span>Back</span>
            </button>
          )}
          {!node.enabled && <span className="fw-badge">Disabled</span>}
          {change && <span className={`fw-badge ${change.tone}`}>{change.label}</span>}
          <CopyButton
            label="Copy all properties"
            visibleLabel="Copy all"
            text={allCardsText(name, breadcrumb, cards)}
            onCopy={onCopy}
          />
        </div>
      </div>

      {cards.map((card, index) => {
        const body = <CardBody card={card} resolveName={resolveName} onJump={onJump} />;
        if (card.kind === 'entries' && card.collapsed) {
          return (
            <details key={card.title} className="fw-peek-card">
              <summary>{card.title}</summary>
              {body}
            </details>
          );
        }
        const tone = card.kind === 'notice' ? `is-${card.tone}` : '';
        return (
          <section key={`${card.title}-${index}`} className={`fw-peek-card ${tone}`}>
            <div className="fw-peek-card-head">
              <h4>{card.title}</h4>
              {card.kind === 'code' && card.language && (
                <span className="fw-badge fw-tabular">{card.language}</span>
              )}
              {card.kind !== 'notice' && (
                <CopyButton label={`Copy ${card.title}`} text={cardText(card)} onCopy={onCopy} />
              )}
            </div>
            {body}
          </section>
        );
      })}
    </>
  );
};
