export function CellTooltip({ text, tooltipText = text }: { text: string; tooltipText?: string }) {
  return (
    <span className="cell-tooltip" title={tooltipText}>
      <span className="cell-tooltip-text">{text}</span>
    </span>
  );
}
