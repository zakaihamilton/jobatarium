"use client";

import { useRef, useState, type FocusEvent, type MouseEvent } from "react";
import { createPortal } from "react-dom";

type TooltipPosition = {
  left: number;
  top: number;
  above: boolean;
};

export function CellTooltip({
  text,
  tooltipText = text,
}: {
  text: string;
  tooltipText?: string;
}) {
  const textRef = useRef<HTMLSpanElement>(null);
  const [position, setPosition] = useState<TooltipPosition | null>(null);

  function showTooltip(event: FocusEvent<HTMLSpanElement> | MouseEvent<HTMLSpanElement>) {
    const textElement = textRef.current;
    if (
      !textElement ||
      (tooltipText === text && textElement.scrollWidth <= textElement.clientWidth)
    )
      return;

    const rect = event.currentTarget.getBoundingClientRect();
    const maxLeft = Math.max(12, window.innerWidth - 36 * 16 - 12);
    const above = rect.bottom > window.innerHeight * 0.68;
    setPosition({
      left: Math.min(Math.max(rect.left, 12), maxLeft),
      top: above ? rect.top - 8 : rect.bottom + 8,
      above,
    });
  }

  return (
    <span
      aria-label={tooltipText}
      className="cell-tooltip"
      onBlur={() => setPosition(null)}
      onFocus={showTooltip}
      onMouseEnter={showTooltip}
      onMouseLeave={() => setPosition(null)}
      tabIndex={0}
    >
      <span className="cell-tooltip__text" ref={textRef}>
        {text}
      </span>
      {position && typeof document !== "undefined"
        ? createPortal(
            <span
              className={`cell-tooltip-popover${position.above ? " is-above" : ""}`}
              role="tooltip"
              style={{ left: position.left, top: position.top }}
            >
              {tooltipText}
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}
