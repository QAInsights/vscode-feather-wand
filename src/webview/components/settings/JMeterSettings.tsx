import React from 'react';
import type { RuntimeStatus } from '../../../daemon/types';
import { DownloadIcon, FolderIcon } from '../Icons';
import { SettingsPage } from './SettingsPage';

interface JMeterSettingsProps {
  runtime: RuntimeStatus | null;
  bootstrapping: boolean;
  progressMessage: string;
  progressPercent: number | null;
  onBootstrap: () => void;
  onCancel: () => void;
  onSelectJMeterHome: () => void;
  onSelectJar: () => void;
}

const SOURCE_LABELS: Record<string, string> = {
  setting: 'Your settings',
  env: 'JMETER_HOME',
  bootstrapped: 'Downloaded',
  detected: 'Detected',
  'jmeter-ext': 'JMeter lib/ext',
  missing: 'Missing',
};

const JMeterRow: React.FC<{
  name: string;
  present: boolean;
  right: string;
  detail: string;
}> = ({ name, present, right, detail }) => (
  <div className="fw-jmeter-row">
    <div className="fw-jmeter-row-head">
      <strong>{name}</strong>
      <span className={present ? 'fw-jmeter-ok' : 'fw-jmeter-missing'}>{right}</span>
    </div>
    <div className="fw-small fw-muted fw-jmeter-row-path" title={detail}>
      {detail}
    </div>
  </div>
);

const sourceLabel = (source: string | undefined): string =>
  SOURCE_LABELS[source ?? ''] ?? source ?? 'Found';

export const JMeterSettings: React.FC<JMeterSettingsProps> = ({
  runtime,
  bootstrapping,
  progressMessage,
  progressPercent,
  onBootstrap,
  onCancel,
  onSelectJMeterHome,
  onSelectJar,
}) => {
  const javaOk = Boolean(runtime?.javaVersion && runtime.javaVersion >= 17);
  const missingSomething = !runtime || !javaOk || !runtime.jmeterHome || !runtime.daemonJar;

  return (
    <SettingsPage title="JMeter">
      <div className="fw-jmeter-rows">
        <JMeterRow
          name="Java 17+"
          present={javaOk}
          right={javaOk ? `Java ${runtime?.javaVersion}` : 'Missing'}
          detail={
            runtime?.javaVersion
              ? runtime.javaPath || 'Found'
              : 'Install JDK 17 or newer'
          }
        />
        <JMeterRow
          name="Apache JMeter"
          present={Boolean(runtime?.jmeterHome)}
          right={runtime?.jmeterHome ? sourceLabel(runtime?.jmeterSource) : 'Missing'}
          detail={runtime?.jmeterHome ?? 'Not found'}
        />
        <JMeterRow
          name="Feather Wand plugin"
          present={Boolean(runtime?.daemonJar)}
          right={runtime?.daemonJar ? sourceLabel(runtime?.jarSource) : 'Missing'}
          detail={runtime?.daemonJar ?? 'Not found'}
        />
      </div>

      {runtime && runtime.issues.length > 0 && (
        <div className="fw-banner fw-banner-warn fw-banner-stack fw-settings-banner">
          {runtime.issues.map((issue) => (
            <div key={issue} className="fw-small">{issue}</div>
          ))}
        </div>
      )}

      {(bootstrapping || progressMessage) && (
        <div className="fw-jmeter-progress">
          <div className="fw-small fw-tabular fw-jmeter-progress-row">
            <span>{progressMessage || 'Preparing…'}</span>
            {progressPercent !== null && <span>{Math.round(progressPercent)}%</span>}
          </div>
          <div className="fw-progress-track">
            <div className="fw-progress-fill" style={{ width: `${Math.max(4, progressPercent ?? 12)}%` }} />
          </div>
        </div>
      )}

      <div className="fw-jmeter-actions">
        {missingSomething && (
          <button type="button" className="fw-btn fw-btn-primary" disabled={bootstrapping} onClick={onBootstrap}>
            <DownloadIcon size={13} />
            <span>{bootstrapping ? 'Downloading…' : 'Download JMeter 5.6.3 and the plugin'}</span>
          </button>
        )}
        {bootstrapping && (
          <button type="button" className="fw-btn" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="button" className="fw-btn" onClick={onSelectJMeterHome}>
          <FolderIcon size={13} />
          <span>Choose JMeter folder…</span>
        </button>
        <button type="button" className="fw-btn" onClick={onSelectJar}>
          <span>Choose plugin JAR…</span>
        </button>
      </div>
    </SettingsPage>
  );
};
