"use client";

import React from "react";

interface MarqueeProps {
  children: React.ReactNode;
  className?: string;
  reverse?: boolean;
  pauseOnHover?: boolean;
  speed?: number; // in seconds
}

/**
 * Modern hardware-accelerated infinite marquee (Magic UI style).
 * Seamlessly loops two duplicate tracks at 60/120fps with pause-on-hover.
 */
export function Marquee({
  children,
  className = "",
  reverse = false,
  pauseOnHover = true,
  speed = 30,
}: MarqueeProps) {
  return (
    <div
      className={`overflow-hidden py-1 [--gap:16px] ${
        pauseOnHover ? "marquee-pause-on-hover" : ""
      } ${className}`}
    >
      <div
        className="flex w-max items-center animate-marquee motion-reduce:animate-none"
        style={{
          animationDuration: `${speed}s`,
          animationDirection: reverse ? "reverse" : "normal",
        }}
      >
        <div className="flex shrink-0 items-center [gap:var(--gap)] pr-[var(--gap)]">
          {children}
        </div>
        <div
          aria-hidden="true"
          className="flex shrink-0 items-center [gap:var(--gap)] pr-[var(--gap)]"
        >
          {children}
        </div>
      </div>
    </div>
  );
}
