import React from 'react';
import type { StartupAction, StartupView } from '../lib/startupView';
import { FeatherWandIcon } from './Icons';
import { StartupSteps } from './StartupSteps';

interface WelcomeViewProps {
  /** Replaces the starter prompts until JMeter is ready. */
  startup: StartupView | null;
  elapsedMs: number;
  onStarter: (prompt: string) => void;
  onStartupAction: (action: StartupAction) => void;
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

export const WelcomeView: React.FC<WelcomeViewProps> = ({ startup, elapsedMs, onStarter, onStartupAction }) => {
  return (
    <div className="fw-welcome">
      <div className="fw-welcome-head">
        <div className="fw-welcome-mark">
          <FeatherWandIcon size={24} />
        </div>
        <h1>Feather Wand</h1>
      </div>
      {startup ? (
        <StartupSteps view={startup} elapsedMs={elapsedMs} onAction={onStartupAction} />
      ) : (
        <>
          <p>Describe the test plan you want to build, inspect, or run.</p>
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
        </>
      )}
    </div>
  );
};
