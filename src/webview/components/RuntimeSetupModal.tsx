import React from 'react';
import type { RuntimeStatus } from '../../daemon/types';
import { CloseIcon, DownloadIcon, FolderIcon, WrenchIcon } from './Icons';

interface RuntimeSetupModalProps {
  runtime: RuntimeStatus | null;
  bootstrapping: boolean;
  progressMessage: string;
  progressPercent: number | null;
  onBootstrap: () => void;
  onSelectJMeterHome: () => void;
  onSelectJar: () => void;
  onClose: () => void;
}

export const RuntimeSetupModal: React.FC<RuntimeSetupModalProps> = ({
  runtime,
  bootstrapping,
  progressMessage,
  progressPercent,
  onBootstrap,
  onSelectJMeterHome,
  onSelectJar,
  onClose,
}) => (
  <div className="fw-modal-backdrop" role="dialog" aria-modal="true" aria-label="JMeter runtime setup" onClick={onClose}>
    <div className="fw-modal" style={{ width: 'min(560px, 100%)' }} onClick={(e) => e.stopPropagation()}>
      <div className="fw-modal-header">
        <div className="fw-modal-title">
          <WrenchIcon size={15} />
          <span>JMeter Runtime</span>
        </div>
        <button type="button" className="fw-icon-btn" aria-label="Close" onClick={onClose}>
          <CloseIcon size={14} />
        </button>
      </div>

      <div className="fw-modal-body">
        <div className="fw-review-node">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>Java 17+</strong>
            <span className={`fw-badge ${runtime?.javaVersion && runtime.javaVersion >= 17 ? 'fw-badge-success' : 'fw-badge-danger'}`}>
              {runtime?.javaVersion ? `Java ${runtime.javaVersion} (${runtime.javaSource})` : 'Missing'}
            </span>
          </div>
          <div className="fw-small fw-muted fw-tabular">{runtime?.javaPath ?? 'Install JDK 17+ or set featherWand.javaPath'}</div>
        </div>

        <div className="fw-review-node">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>Apache JMeter Home</strong>
            <span className={`fw-badge ${runtime?.jmeterHome ? 'fw-badge-success' : 'fw-badge-warn'}`}>
              {runtime?.jmeterHome ? runtime.jmeterSource : 'Missing'}
            </span>
          </div>
          <div className="fw-small fw-muted fw-tabular">
            {runtime?.jmeterHome ?? 'Select an existing JMETER_HOME or bootstrap JMeter 5.6.3'}
          </div>
        </div>

        <div className="fw-review-node">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>Feather Wand JAR</strong>
            <span className={`fw-badge ${runtime?.daemonJar ? 'fw-badge-success' : 'fw-badge-warn'}`}>
              {runtime?.daemonJar ? runtime.jarSource : 'Missing'}
            </span>
          </div>
          <div className="fw-small fw-muted fw-tabular">
            {runtime?.daemonJar ?? 'Downloads jmeter-agent-*.jar or select a local build'}
          </div>
        </div>

        {runtime && runtime.issues.length > 0 && (
          <div className="fw-banner fw-banner-warn" style={{ borderRadius: 'var(--fw-radius-sm)', flexDirection: 'column', alignItems: 'flex-start', gap: '4px' }}>
            {runtime.issues.map((issue) => (
              <div key={issue}>{issue}</div>
            ))}
          </div>
        )}

        {(bootstrapping || progressMessage) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div className="fw-small fw-tabular" style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{progressMessage || 'Preparing runtime...'}</span>
              {progressPercent !== null && <span>{Math.round(progressPercent)}%</span>}
            </div>
            <div className="fw-progress-track">
              <div className="fw-progress-fill" style={{ width: `${Math.max(4, progressPercent ?? 12)}%` }} />
            </div>
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <button type="button" className="fw-btn fw-btn-primary" disabled={bootstrapping} onClick={onBootstrap}>
            <DownloadIcon size={13} />
            <span>{bootstrapping ? 'Bootstrapping...' : 'Bootstrap JMeter 5.6.3 & Feather Wand'}</span>
          </button>
          <button type="button" className="fw-btn" onClick={onSelectJMeterHome}>
            <FolderIcon size={13} />
            <span>Select JMETER_HOME</span>
          </button>
          <button type="button" className="fw-btn" onClick={onSelectJar}>
            <span>Browse JAR</span>
          </button>
        </div>
      </div>

      <div className="fw-modal-footer">
        <span className="fw-small fw-muted">Downloads are SHA-512 verified into ~/.jmeter-ai/runtime.</span>
        <button type="button" className="fw-btn fw-btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  </div>
);
