import React from 'react';
import type { RuntimeStatus } from '../../daemon/types';
import {
  AlertTriangleIcon,
  DownloadIcon,
  FeatherWandIcon,
  FolderIcon,
} from './Icons';

interface WelcomeViewProps {
  runtime: RuntimeStatus | null;
  modelDisplayName: string;
  bootstrapping: boolean;
  onStarter: (prompt: string) => void;
  onBootstrap: () => void;
  onSelectJMeterHome: () => void;
  onOpenRuntime: () => void;
}

const STARTERS = [
  {
    title: 'Create a REST API load test',
    prompt: 'Build a realistic REST API load test in this test plan with HTTP Request Defaults, a Thread Group, JSON extractors, and Response Assertions.',
  },
  {
    title: 'Inspect and fix correlation issues',
    prompt: 'Run a smoke check if needed, find correlation candidates in this test plan, and propose extractors and variable substitutions for my review.',
  },
  {
    title: 'Run a 1-user smoke test',
    prompt: 'Run a 1-user smoke test on the current plan and summarize failing samplers, response codes, and p95 latency.',
  },
  {
    title: 'Add SLA response-time assertions',
    prompt: '@sla p95 < 500ms, status 2xx',
  },
];

export const WelcomeView: React.FC<WelcomeViewProps> = ({
  runtime,
  bootstrapping,
  onStarter,
  onBootstrap,
  onSelectJMeterHome,
  onOpenRuntime,
}) => {
  return (
    <div className="fw-welcome">
      <div className="fw-welcome-head">
        <div className="fw-welcome-mark">
          <FeatherWandIcon size={24} />
        </div>
        <h1>Feather Wand</h1>
      </div>
      <p>Describe the test plan you want to build, inspect, or run.</p>

      {runtime && !runtime.ready && (
        <div className="fw-setup-card" role="region" aria-label="JMeter runtime setup required">
          <div className="fw-card-title">
            <AlertTriangleIcon size={14} />
            <span>JMeter runtime setup required</span>
          </div>
          <div className="fw-small">
            {runtime.issues.join(' ')}
          </div>
          <div className="fw-setup-card-actions">
            <button
              type="button"
              className="fw-btn fw-btn-primary"
              disabled={bootstrapping}
              onClick={onBootstrap}
            >
              <DownloadIcon size={13} />
              <span>{bootstrapping ? 'Installing...' : 'Install JMeter 5.6.3'}</span>
            </button>
            <button type="button" className="fw-btn" onClick={onSelectJMeterHome}>
              <FolderIcon size={13} />
              <span>Select JMETER_HOME</span>
            </button>
            <button type="button" className="fw-btn fw-btn-ghost" onClick={onOpenRuntime}>
              Details
            </button>
          </div>
        </div>
      )}

      <div className="fw-starter-list">
        {STARTERS.map((starter) => (
          <button
            key={starter.title}
            type="button"
            className="fw-starter-row"
            onClick={() => onStarter(starter.prompt)}
          >
            <span className="fw-starter-title">{starter.title}</span>
          </button>
        ))}
      </div>
    </div>
  );
};
