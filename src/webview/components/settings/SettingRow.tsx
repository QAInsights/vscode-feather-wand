import React from 'react';

interface SettingRowProps {
  id: string;
  label: string;
  description?: string;
  control: React.ReactNode;
}

export const SettingRow: React.FC<SettingRowProps> = ({ id, label, description, control }) => (
  <div className="fw-setting-row">
    <div className="fw-setting-row-copy">
      <div id={id} className="fw-setting-row-label">{label}</div>
      {description && <div className="fw-setting-row-description">{description}</div>}
    </div>
    <div className="fw-setting-row-control">{control}</div>
  </div>
);
