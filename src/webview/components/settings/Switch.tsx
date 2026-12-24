import React from 'react';

interface SwitchProps {
  checked: boolean;
  labelId: string;
  onChange: (checked: boolean) => void;
}

export const Switch: React.FC<SwitchProps> = ({ checked, labelId, onChange }) => (
  <button
    type="button"
    className="fw-switch"
    role="switch"
    aria-checked={checked}
    aria-labelledby={labelId}
    onClick={() => onChange(!checked)}
  >
    <span className="fw-switch-knob" aria-hidden="true" />
  </button>
);
