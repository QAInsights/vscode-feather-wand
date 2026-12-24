import React, { useMemo, useState } from 'react';
import type { PromptItem } from '../../daemon/types';
import { CloseIcon, EditIcon, PlusIcon, SearchIcon, TrashIcon } from './Icons';

interface PromptLibraryModalProps {
  prompts: PromptItem[];
  initialDraft?: { name: string; body: string } | null;
  onSave: (payload: { name: string; body: string; originalName?: string }) => void;
  onDelete: (name: string) => void;
  onUsePrompt: (body: string) => void;
  onClose: () => void;
}

export const PromptLibraryModal: React.FC<PromptLibraryModalProps> = ({
  prompts,
  initialDraft,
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return prompts;
    return prompts.filter(
      (p) => p.name.toLowerCase().includes(q) || p.body.toLowerCase().includes(q),
    );
  }, [prompts, query]);

  const startNew = () => {
    setEditingOriginal(null);
    setName('');
    setBody('');
    setEditorOpen(true);
  };

  const startEdit = (p: PromptItem) => {
    if (p.builtin) {
      setEditingOriginal(null);
      setName(`${p.name} (copy)`);
    } else {
      setEditingOriginal(p.name);
      setName(p.name);
    }
    setBody(p.body);
    setEditorOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !body.trim()) return;
    onSave({
      name: name.trim(),
      body: body.trim(),
      ...(editingOriginal ? { originalName: editingOriginal } : {}),
    });
    setEditorOpen(false);
    setEditingOriginal(null);
  };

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
                  onChange={(e) => setName(e.target.value)}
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
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  className="fw-btn fw-btn-ghost fw-btn-sm"
                  onClick={() => setEditorOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="fw-btn fw-btn-primary fw-btn-sm">
                  Save prompt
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
