import React, { useEffect, useMemo, useState } from 'react';
import type { PromptItem } from '../../daemon/types';
import { CloseIcon, EditIcon, PlusIcon, SearchIcon, TrashIcon } from './Icons';

interface PromptLibraryModalProps {
  prompts: PromptItem[];
  initialDraft?: { name: string; body: string } | null;
  saveError?: string | null;
  saveVersion?: number;
  onSave: (payload: { name: string; body: string; originalName?: string }) => void;
  onDelete: (name: string) => void;
  onUsePrompt: (body: string) => void;
  onClose: () => void;
}

export const PromptLibraryModal: React.FC<PromptLibraryModalProps> = ({
  prompts,
  initialDraft,
  saveError,
  saveVersion = 0,
  onSave,
  onDelete,
  onUsePrompt,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [editingOriginal, setEditingOriginal] = useState<string | null>(null);
  const [name, setName] = useState(initialDraft?.name ?? '');
  const [body, setBody] = useState(initialDraft?.body ?? '');
  const [editorOpen, setEditorOpen] = useState(Boolean(initialDraft));
  const [localError, setLocalError] = useState<string | null>(null);
  const [pendingSave, setPendingSave] = useState(false);

  useEffect(() => {
    if (pendingSave) {
      setPendingSave(false);
      setEditorOpen(false);
      setEditingOriginal(null);
      setLocalError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveVersion]);

  useEffect(() => {
    if (saveError && pendingSave) {
      setPendingSave(false);
    }
  }, [saveError, pendingSave]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return prompts;
    return prompts.filter(
      (p) => p.name.toLowerCase().includes(q) || p.body.toLowerCase().includes(q),
    );
  }, [prompts, query]);

  const uniqueCopyName = (baseName: string): string => {
    const existing = new Set(prompts.map((p) => p.name));
    const first = `${baseName} (copy)`;
    if (!existing.has(first)) return first;
    let n = 2;
    while (existing.has(`${baseName} (copy ${n})`)) {
      n += 1;
    }
    return `${baseName} (copy ${n})`;
  };

  const startNew = () => {
    setEditingOriginal(null);
    setName('');
    setBody('');
    setLocalError(null);
    setEditorOpen(true);
  };

  const startEdit = (p: PromptItem) => {
    setLocalError(null);
    if (p.builtin) {
      setEditingOriginal(null);
      setName(uniqueCopyName(p.name));
    } else {
      setEditingOriginal(p.name);
      setName(p.name);
    }
    setBody(p.body);
    setEditorOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedBody = body.trim();
    if (!trimmedName || !trimmedBody) return;
    const isSamePromptEdit = editingOriginal !== null && editingOriginal === trimmedName;
    if (!isSamePromptEdit && prompts.some((p) => p.name === trimmedName)) {
      setLocalError(`A prompt named '${trimmedName}' already exists. Choose a different name.`);
      return;
    }
    setLocalError(null);
    setPendingSave(true);
    onSave({
      name: trimmedName,
      body: trimmedBody,
      ...(editingOriginal ? { originalName: editingOriginal } : {}),
    });
  };

  const displayedError = localError || saveError;

  return (
    <div
      className="fw-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Prompt Library"
      onClick={onClose}
    >
      <div
        className="fw-modal"
        style={{ width: 'min(680px, 100%)', maxHeight: '84vh', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="fw-modal-header">
          <div className="fw-modal-title">
            <span>Prompt Library</span>
            <span className="fw-small fw-muted">Saved in ~/.jmeter-ai/prompts.json</span>
          </div>
          <div className="fw-header-group">
            {!editorOpen && (
              <button type="button" className="fw-btn fw-btn-sm" onClick={startNew}>
                <PlusIcon size={12} />
                <span>New prompt</span>
              </button>
            )}
            <button type="button" className="fw-icon-btn" aria-label="Close" onClick={onClose}>
              <CloseIcon size={14} />
            </button>
          </div>
        </div>

        <div className="fw-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px', overflow: 'hidden' }}>
          {editorOpen ? (
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <label className="fw-field">
                <span className="fw-small fw-muted">Prompt name</span>
                <input
                  type="text"
                  className="fw-input"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setLocalError(null);
                  }}
                  placeholder="My latency audit prompt"
                  required
                />
              </label>
              <label className="fw-field">
                <span className="fw-small fw-muted">Prompt text</span>
                <textarea
                  className="fw-input"
                  rows={7}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write reusable instructions..."
                  required
                />
              </label>
              {displayedError && (
                <div className="fw-banner fw-banner-error" style={{ borderRadius: 'var(--fw-radius-sm)' }}>
                  <span>{displayedError}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  className="fw-btn fw-btn-ghost fw-btn-sm"
                  onClick={() => {
                    setEditorOpen(false);
                    setLocalError(null);
                    setPendingSave(false);
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="fw-btn fw-btn-primary fw-btn-sm" disabled={pendingSave}>
                  {pendingSave ? 'Saving...' : 'Save prompt'}
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="fw-search-wrap">
                <span className="fw-search-icon">
                  <SearchIcon size={12} />
                </span>
                <input
                  type="text"
                  className="fw-input fw-input-search"
                  placeholder="Search prompts..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', overflowY: 'auto' }}>
                {filtered.map((p) => (
                  <div
                    key={p.name}
                    className="fw-card"
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <strong style={{ fontSize: '13px' }}>{p.name}</strong>
                        {p.builtin && <span className="fw-badge">Built-in</span>}
                      </div>
                      <div className="fw-small fw-muted" style={{ marginTop: '2px' }}>
                        {p.preview}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                      <button
                        type="button"
                        className="fw-btn fw-btn-sm"
                        onClick={() => {
                          onUsePrompt(p.body);
                          onClose();
                        }}
                      >
                        Use
                      </button>
                      <button
                        type="button"
                        className="fw-icon-btn"
                        title={p.builtin ? 'Save as copy' : 'Edit prompt'}
                        aria-label={p.builtin ? 'Save as copy' : 'Edit prompt'}
                        onClick={() => startEdit(p)}
                      >
                        <EditIcon size={12} />
                      </button>
                      {!p.builtin && (
                        <button
                          type="button"
                          className="fw-icon-btn"
                          title="Delete prompt"
                          aria-label="Delete prompt"
                          onClick={() => onDelete(p.name)}
                        >
                          <TrashIcon size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
