import React, { useEffect, useRef, useState } from 'react';
import { CheckIcon, CopyIcon } from './Icons';

interface CopyButtonProps {
  label: string;
  text: string;
  visibleLabel?: string;
  disabled?: boolean;
  onCopy: (text: string) => void;
}

export const CopyButton: React.FC<CopyButtonProps> = ({ label, text, visibleLabel, disabled, onCopy }) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number>();
  useEffect(() => () => window.clearTimeout(timerRef.current), []);
  useEffect(() => setCopied(false), [text]);

  return (
    <button
      type="button"
      className={visibleLabel ? 'fw-btn fw-btn-ghost fw-btn-sm' : 'fw-icon-btn'}
      title={label}
      aria-label={copied ? 'Copied' : label}
      disabled={disabled || !text.trim()}
      onClick={() => {
        onCopy(text);
        setCopied(true);
        window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => setCopied(false), 1400);
      }}
    >
      {copied ? <CheckIcon size={12} /> : <CopyIcon size={12} />}
      {visibleLabel && <span>{copied ? 'Copied' : visibleLabel}</span>}
    </button>
  );
};
