type BrandMarkProps = {
  className?: string;
};

export function BrandMark({ className }: BrandMarkProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      focusable="false"
      viewBox="0 0 48 48"
      fill="none"
    >
      <rect x="2" y="2" width="44" height="44" rx="13" fill="var(--pf-accent)" />
      <path
        d="M12 16h11M12 24h8M12 32h6M22 24h14m-5-5 5 5-5 5"
        stroke="var(--pf-accent-contrast)"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="3"
      />
    </svg>
  );
}
