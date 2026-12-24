import React from 'react';

interface SettingsPageProps {
  title: React.ReactNode;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  bodyClassName?: string;
  children: React.ReactNode;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  title,
  headerActions,
  footer,
  bodyClassName,
  children,
}) => (
  <div className="fw-settings-page">
    <div className="fw-settings-page-heading">
      <h1>{title}</h1>
      {headerActions && <div className="fw-settings-page-actions">{headerActions}</div>}
    </div>
    <div className={`fw-settings-page-content${bodyClassName ? ` ${bodyClassName}` : ''}`}>
      {children}
    </div>
    {footer && (
      <div className="fw-settings-page-footer">
        <div className="fw-settings-page-footer-inner">{footer}</div>
      </div>
    )}
  </div>
);
