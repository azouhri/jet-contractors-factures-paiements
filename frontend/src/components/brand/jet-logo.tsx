/**
 * Jet Contractors wordmark, drawn after the company logo (jet-contractors.com):
 * "JET" in gold crossed by thin horizontal rules, "CONTRACTORS" spaced underneath.
 * tone="light" for dark backgrounds, tone="dark" for light ones.
 */
interface JetLogoProps {
  tone?: 'light' | 'dark';
  className?: string;
  /** Hide "CONTRACTORS" (small sizes). */
  compact?: boolean;
}

export function JetLogo({ tone = 'dark', className, compact = false }: JetLogoProps) {
  const rules = tone === 'light' ? 'rgba(255,255,255,0.28)' : 'rgba(15,36,64,0.22)';
  const caption = tone === 'light' ? 'rgba(255,255,255,0.78)' : '#51607a';
  const height = compact ? 40 : 56;

  return (
    <svg
      viewBox={`0 0 132 ${height}`}
      className={className}
      role="img"
      aria-label="Jet Contractors"
      xmlns="http://www.w3.org/2000/svg">
      {[9, 17, 25, 33].map((y) => (
        <rect key={y} x="0" y={y} width="132" height="2" rx="1" fill={rules} />
      ))}
      <text
        x="66"
        y="37"
        textAnchor="middle"
        fontFamily="var(--font-lato), Lato, Arial, sans-serif"
        fontWeight="900"
        fontSize="40"
        letterSpacing="1"
        fill="var(--brand)">
        JET
      </text>
      {!compact && (
        <text
          x="66"
          y="53"
          textAnchor="middle"
          fontFamily="var(--font-lato), Lato, Arial, sans-serif"
          fontWeight="700"
          fontSize="9.5"
          letterSpacing="4.2"
          fill={caption}>
          CONTRACTORS
        </text>
      )}
    </svg>
  );
}
