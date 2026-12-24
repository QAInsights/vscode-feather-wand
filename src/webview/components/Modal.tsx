import React, { useId, useLayoutEffect, useRef } from 'react';
import { getFocusable, nextFocusIndex } from '../lib/focusTrap';
import { CloseIcon } from './Icons';

const openModalStack: HTMLDivElement[] = [];

export const isModalOpen = () => openModalStack.length > 0;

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
  const backdropRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const pointerDownOnBackdropRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const backdrop = backdropRef.current;
    if (!dialog || !backdrop) return;

    const activeElement = document.activeElement;
    returnFocusRef.current = activeElement instanceof HTMLElement ? activeElement : null;
    openModalStack.push(dialog);
    // Match visual stacking to the order keyboard handling follows.
    backdrop.style.zIndex = String(60 + openModalStack.length);
    const handleDocumentKeyDown = (event: KeyboardEvent) => {
      if (openModalStack[openModalStack.length - 1] !== dialog) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab') return;
      const focusable = getFocusable(dialog);
      event.preventDefault();
      event.stopPropagation();
      if (focusable.length === 0) {
        dialog.focus();
        return;
      }
      if (!dialog.contains(document.activeElement)) {
        focusable[event.shiftKey ? focusable.length - 1 : 0]?.focus();
        return;
      }

      const current = focusable.indexOf(document.activeElement as HTMLElement);
      const next = nextFocusIndex(focusable.length, current, event.shiftKey);
      focusable[next]?.focus();
    };
    document.addEventListener('keydown', handleDocumentKeyDown, true);

    const firstBodyFocusable = bodyRef.current ? getFocusable(bodyRef.current)[0] : null;
    (initialFocusRef?.current ?? firstBodyFocusable ?? dialogRef.current)?.focus();

    return () => {
      document.removeEventListener('keydown', handleDocumentKeyDown, true);
      const stackIndex = openModalStack.lastIndexOf(dialog);
      if (stackIndex !== -1) openModalStack.splice(stackIndex, 1);

      const returnFocus = returnFocusRef.current;
      const focusTarget =
        returnFocus && returnFocus !== document.body && returnFocus.isConnected
          ? returnFocus
          : document.querySelector<HTMLElement>('.fw-textarea');
      focusTarget?.focus();
    };
  }, []);

  return (
    <div
      ref={backdropRef}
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
          role="region"
          aria-label={typeof title === 'string' ? `${title} content` : 'Dialog content'}
          tabIndex={0}
        >
          {children}
        </div>
        {footer && <div className="fw-modal-footer">{footer}</div>}
      </div>
    </div>
  );
};
