import React from 'react';

interface StartupBannerProps {
  title: string;
  description: string;
  action: string;
  onRetry: () => void;
  onLog: () => void;
}

/** Keeps the chat visible when JMeter needs attention mid-conversation. */
export const StartupBanner: React.FC<StartupBannerProps> = ({ title, description, action, onRetry, onLog }) => (
  <div className="fw-banner fw-banner-error fw-banner-row" role="alert">
    <span>
      <strong>{title}</strong> {description}
    </span>
    <div className="fw-startup-actions">
      <button type="button" className="fw-btn fw-btn-sm" onClick={onRetry}>
        {action}
      </button>
      <button type="button" className="fw-btn fw-btn-ghost fw-btn-sm" onClick={onLog}>
        View log
      </button>
    </div>
  </div>
);
