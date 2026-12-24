import React, { useId, useLayoutEffect, useRef } from 'react';
import { getFocusable, nextFocusIndex } from '../lib/focusTrap';
import { CloseIcon } from './Icons';

interface ModalProps {
  title: React.ReactNode;
  icon?: React.ReactNode;
  headerActions?: React.ReactNode;
  onClose: () => void;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  maxHeight?: string;
  footer?: React.ReactNode;
  bodyClassName?: string;
  initialFocusRef?: React.RefObject<HTMLElement>;
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  title,
  icon,
  headerActions,
  onClose,
  size = 'md',
  maxHeight,
  footer,
  bodyClassName,
  initialFocusRef,
  children,
}) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const pointerDownOnBackdropRef = useRef(false);
  const returnFocusRef = useRef<HTMLElement | null>(
    typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null,
  );

  useLayoutEffect(() => {
    const firstBodyFocusable = bodyRef.current ? getFocusable(bodyRef.current)[0] : null;
    (initialFocusRef?.current ?? firstBodyFocusable ?? dialogRef.current)?.focus();

    return () => {
      const returnFocus = returnFocusRef.current;
      if (returnFocus?.isConnected) returnFocus.focus();
    };
  }, []);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }

    if (event.key !== 'Tab' || !dialogRef.current) return;
    const focusable = getFocusable(dialogRef.current);
    if (focusable.length === 0) {
      event.preventDefault();
      dialogRef.current.focus();
      return;
    }
    const current = focusable.indexOf(document.activeElement as HTMLElement);
    const next = nextFocusIndex(focusable.length, current, event.shiftKey);
    event.preventDefault();
    focusable[next]?.focus();
  };

  return (
    <div
      className="fw-modal-backdrop"
      onPointerDown={(event) => {
        pointerDownOnBackdropRef.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && pointerDownOnBackdropRef.current) onClose();
        pointerDownOnBackdropRef.current = false;
      }}
    >
      <div
        ref={dialogRef}
        className={`fw-modal fw-modal-${size}`}
        style={maxHeight ? { maxHeight } : undefined}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <div className="fw-modal-header">
          <div className="fw-modal-title">
            {icon && <span aria-hidden="true">{icon}</span>}
            <span id={titleId}>{title}</span>
          </div>
          <div className="fw-header-group">
            {headerActions}
            <button type="button" className="fw-icon-btn" aria-label="Close" onClick={onClose}>
              <CloseIcon size={14} />
            </button>
          </div>
        </div>
        <div
          ref={bodyRef}
          className={`fw-modal-body${bodyClassName ? ` ${bodyClassName}` : ''}`}
        >
          {children}
        </div>
        {footer && <div className="fw-modal-footer">{footer}</div>}
      </div>
    </div>
  );
};
