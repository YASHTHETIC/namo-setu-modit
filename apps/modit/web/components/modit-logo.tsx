/**
 * MODIT wordmark — inline SVG text logo.
 * Vector-crisp at every size (replaces the 2714px PNG): Inter 900,
 * tight tracking, signature green O. Scales via viewBox, so existing
 * h-[Npx] call-site classes keep working at every breakpoint.
 */
export function ModitLogo({
  className = "h-[42px] w-auto",
  dark = true,
  light = false,
}: {
  className?: string;
  dark?: boolean;
  light?: boolean;
}) {
  const wordFill = light ? "#FFFFFF" : "#150726";
  const subFill = light ? "#C9B8E8" : "#6B5B83";
  return (
    <svg
      viewBox="0 0 280 92"
      className={className}
      role="img"
      aria-label="MODIT — Materials On Door"
      style={{ fontFamily: "inherit" }}
    >
      <text
        x="0"
        y="54"
        fontSize="58"
        fontWeight={900}
        letterSpacing="-2"
        fill={wordFill}
      >
        M<tspan fill="#7CB518">O</tspan>DIT
      </text>
      <text
        x="2"
        y="80"
        fontSize="15"
        fontWeight={700}
        letterSpacing="4"
        fill={subFill}
      >
        MATERIALS <tspan fill="#7CB518">ON</tspan> DOOR
      </text>
    </svg>
  );
}
