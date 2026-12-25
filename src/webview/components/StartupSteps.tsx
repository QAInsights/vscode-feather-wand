import React from 'react';
import type { StartupAction, StartupView, StepStatus } from '../lib/startupView';
import { CheckIcon, CloseIcon } from './Icons';

const STATUS_TEXT: Record<StepStatus, string> = {
  done: 'Done',
  now: 'In progress',
  todo: 'Waiting',
  failed: 'Failed',
};

const StepIcon: React.FC<{ status: StepStatus }> = ({ status }) => (
  <span className="fw-step-icon" aria-hidden="true">
    {status === 'done' && <CheckIcon size={14} />}
    {status === 'failed' && <CloseIcon size={14} />}
    {status === 'now' && <span className="fw-spinner" />}
    {status === 'todo' && <span className="fw-step-waiting" />}
  </span>
);

interface StartupStepsProps {
  view: StartupView;
  elapsedMs: number;
  onAction: (action: StartupAction) => void;
}

export const StartupSteps: React.FC<StartupStepsProps> = ({ view, elapsedMs, onAction }) => (
  <section className="fw-startup" aria-labelledby="fw-startup-title">
    <div className="fw-startup-head">
      <h2 id="fw-startup-title" role="status">{view.title}</h2>
      {view.showElapsed && (
        <span className="fw-startup-time" aria-hidden="true">{Math.floor(elapsedMs / 1000)}s</span>
      )}
    </div>
    <p>{view.description}</p>
    <ol className="fw-steps">
      {view.steps.map((step) => (
        <li key={step.label} data-status={step.status} aria-current={step.status === 'now' ? 'step' : undefined}>
          <StepIcon status={step.status} />
          <span className="fw-step-label">
            <span className="fw-visually-hidden">{STATUS_TEXT[step.status]}: </span>
            {step.label}
          </span>
          {step.note && <span className="fw-step-note">{step.note}</span>}
          {typeof step.percent === 'number' && (
            <progress className="fw-step-detail" max={100} value={step.percent} aria-label={step.label} />
          )}
          {step.hint && <span className="fw-step-detail">{step.hint}</span>}
        </li>
      ))}
    </ol>
    {view.error && <pre className="fw-startup-error">{view.error}</pre>}
    <div className="fw-startup-actions">
      {view.actions.map((action) => (
        <button
          key={action.id}
          type="button"
          className={`fw-btn${action.isPrimary ? ' fw-btn-primary' : ''}`}
          onClick={() => onAction(action.id)}
        >
          {action.label}
        </button>
      ))}
    </div>
  </section>
);
