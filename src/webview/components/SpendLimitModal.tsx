import React, { useEffect, useState } from 'react';
import type { SpendStatus } from '../../daemon/types';
import { DollarIcon } from './Icons';
import { Modal } from './Modal';

interface SpendLimitModalProps {
  spend: SpendStatus | null;
  onSave: (limits: { conversation: number; day: number; month: number }) => void;
  onClose: () => void;
}

const fmtUsd = (n: number) => `$${(n || 0).toFixed(4)}`;

export const SpendLimitModal: React.FC<SpendLimitModalProps> = ({ spend, onSave, onClose }) => {
  const [conv, setConv] = useState('');
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');

  useEffect(() => {
    if (!spend) return;
    setConv(spend.limits.conversation > 0 ? String(spend.limits.conversation) : '');
    setDay(spend.limits.day > 0 ? String(spend.limits.day) : '');
    setMonth(spend.limits.month > 0 ? String(spend.limits.month) : '');
  }, [spend]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!spend) return;
    onSave({
      conversation: Number(conv) || 0,
      day: Number(day) || 0,
      month: Number(month) || 0,
    });
  };

  return (
    <Modal
      title="Spend Limits"
      icon={<DollarIcon size={15} />}
      onClose={onClose}
      size="md"
      footer={
        <>
          <span className="fw-small fw-muted">Shared with JMeter via ~/.jmeter-ai/spend.json &amp; user.properties.</span>
          <button type="button" className="fw-btn fw-btn-ghost" onClick={onClose}>
            Close
          </button>
        </>
      }
    >
        <form className="fw-modal-form" onSubmit={handleSubmit}>
          <div className="fw-kpi-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
            <div className="fw-kpi">
              <div className="fw-kpi-label">Conversation</div>
              <div className="fw-kpi-val">{fmtUsd(spend?.conversationUsd ?? 0)}</div>
            </div>
            <div className="fw-kpi">
              <div className="fw-kpi-label">Today</div>
              <div className="fw-kpi-val">{fmtUsd(spend?.todayUsd ?? 0)}</div>
            </div>
            <div className="fw-kpi">
              <div className="fw-kpi-label">This month</div>
              <div className="fw-kpi-val">{fmtUsd(spend?.monthUsd ?? 0)}</div>
            </div>
          </div>

          {spend?.verdict.description && (
            <div
              className={`fw-banner ${spend.verdict.level === 'BLOCK' ? 'fw-banner-error' : spend.verdict.level === 'WARN' ? 'fw-banner-warn' : 'fw-banner-info'}`}
              style={{ borderRadius: 'var(--fw-radius-sm)' }}
            >
              <span>{spend.verdict.level}: {spend.verdict.description}</span>
            </div>
          )}

          {spend?.warning && (
            <div className="fw-banner fw-banner-warn" style={{ borderRadius: 'var(--fw-radius-sm)' }}>
              <span>{spend.warning}</span>
            </div>
          )}

          <div className="fw-field">
            <label htmlFor="fw-spend-conv">Per-conversation limit (USD, leave blank to disable)</label>
            <input id="fw-spend-conv" type="number" step="0.01" min="0" className="fw-input" disabled={!spend} value={conv} onChange={(e) => setConv(e.target.value)} placeholder="e.g. 2.00" />
          </div>
          <div className="fw-field">
            <label htmlFor="fw-spend-day">Daily limit (USD)</label>
            <input id="fw-spend-day" type="number" step="0.01" min="0" className="fw-input" disabled={!spend} value={day} onChange={(e) => setDay(e.target.value)} placeholder="e.g. 10.00" />
          </div>
          <div className="fw-field">
            <label htmlFor="fw-spend-month">Monthly limit (USD)</label>
            <input id="fw-spend-month" type="number" step="0.01" min="0" className="fw-input" disabled={!spend} value={month} onChange={(e) => setMonth(e.target.value)} placeholder="e.g. 50.00" />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="submit" className="fw-btn fw-btn-primary" disabled={!spend}>
              {spend ? 'Save limits' : 'Loading...'}
            </button>
          </div>
        </form>
    </Modal>
  );
};
