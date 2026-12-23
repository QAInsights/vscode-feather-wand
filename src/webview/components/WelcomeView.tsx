import React from 'react';
import type { RuntimeStatus } from '../../daemon/types';
import {
  ActivityIcon,
  AlertTriangleIcon,
  DownloadIcon,
  FeatherWandIcon,
  FolderIcon,
  PlayIcon,
  ShieldCheckIcon,
  WrenchIcon,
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
    icon: ActivityIcon,
    title: 'Create a REST API load test',
    desc: 'Build a thread group, HTTP defaults, login and checkout samplers, and assertions.',
    prompt: 'Build a realistic REST API load test in this test plan with HTTP Request Defaults, a Thread Group, JSON extractors, and Response Assertions.',
  },
  {
    icon: WrenchIcon,
    title: 'Inspect and fix correlation issues',
    desc: 'Find dynamic tokens or session IDs and replace hardcoded values safely.',
    prompt: 'Run a smoke check if needed, find correlation candidates in this test plan, and propose extractors and variable substitutions for my review.',
  },
  {
    icon: PlayIcon,
    title: 'Run a 1-user smoke test',
    desc: 'Verify every request executes cleanly and inspect latency and error details.',
    prompt: 'Run a 1-user smoke test on the current plan and summarize failing samplers, response codes, and p95 latency.',
  },
  {
    icon: ShieldCheckIcon,
    title: 'Add SLA response-time assertions',
    desc: 'Attach duration and status-code assertions matching your target SLAs.',
    prompt: '@sla p95 < 500ms, status 2xx',
  },
];

export const WelcomeView: React.FC<WelcomeViewProps> = ({
  runtime,
  modelDisplayName,
  bootstrapping,
  onStarter,
  onBootstrap,
  onSelectJMeterHome,
  onOpenRuntime,
}) => {
  const ready = runtime?.ready ?? false;

  return (
    <div className="fw-welcome">
      <div className="fw-welcome-mark">
        <FeatherWandIcon size={40} />
      </div>
      <h1>Feather Wand Agent View</h1>
      <p>
        Build, debug, correlate, and smoke-test Apache JMeter test plans with live diff previews and headless execution inside VS Code.
      </p>

      <div className="fw-pill-row">
        <span className="fw-badge fw-badge-info">{modelDisplayName || 'Feather Wand Free'}</span>
        {runtime ? (
          <span className={`fw-badge ${ready ? 'fw-badge-success' : 'fw-badge-warn'}`}>
            {ready ? `JMeter ${runtime.jmeterSource} · Java ${runtime.javaVersion}` : 'Runtime setup needed'}
          </span>
        ) : (
          <span className="fw-badge">Checking runtime...</span>
        )}
      </div>

      {runtime && !runtime.ready && (
        <div className="fw-setup-card" role="region" aria-label="JMeter runtime setup required">
          <div className="fw-card-title">
            <AlertTriangleIcon size={14} />
            <span>Set up Apache JMeter runtime</span>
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
              <span>{bootstrapping ? 'Bootstrapping...' : 'Bootstrap JMeter 5.6.3'}</span>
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

      <div className="fw-starter-grid">
        {STARTERS.map((starter) => {
          const Icon = starter.icon;
          return (
            <button
              key={starter.title}
              type="button"
              className="fw-starter-card"
              onClick={() => onStarter(starter.prompt)}
            >
              <div className="fw-starter-title">
                <Icon size={13} />
                <span>{starter.title}</span>
              </div>
              <div className="fw-starter-desc">{starter.desc}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
