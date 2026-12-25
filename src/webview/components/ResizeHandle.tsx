import React, { useRef } from 'react';

const STEP = 16;

interface ResizeHandleProps {
  label: string;
  orientation: 'vertical' | 'horizontal';
  className: string;
  min: number;
  max: () => number;
  /** Current size of the pane; the pane grows when the handle moves left or up. */
  measure: () => number;
  value: number | null;
  onResize: (size: number | null) => void;
}

export const ResizeHandle: React.FC<ResizeHandleProps> = ({
  label,
  orientation,
  className,
  min,
  max,
  measure,
  value,
  onResize,
}) => {
  const dragRef = useRef<{ pointerId: number; from: number; size: number; next: number } | null>(null);
  const position = (event: React.PointerEvent) => (orientation === 'vertical' ? event.clientX : event.clientY);
  const clamp = (size: number) => Math.round(Math.max(min, Math.min(Math.max(min, max()), size)));
  const [growKey, shrinkKey] = orientation === 'vertical' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];

  const finish = () => {
    dragRef.current = null;
  };

  return (
    <div
      className={className}
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      aria-valuemin={min}
      aria-valuenow={value ?? undefined}
      aria-valuetext={value === null ? 'Automatic' : `${value} pixels`}
      title={`${label} (double-click to reset)`}
      tabIndex={0}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        const size = measure();
        dragRef.current = { pointerId: event.pointerId, from: position(event), size, next: size };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        const next = clamp(drag.size + drag.from - position(event));
        if (next === drag.next) return;
        drag.next = next;
        onResize(next);
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
      onDoubleClick={() => onResize(null)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          onResize(null);
        } else if (event.key === growKey || event.key === shrinkKey) {
          event.preventDefault();
          onResize(clamp(measure() + (event.key === growKey ? STEP : -STEP)));
        }
      }}
    />
  );
};
