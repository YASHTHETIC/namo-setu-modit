"use client";

import React from "react";

interface BorderBeamProps {
  className?: string;
  size?: number;
  duration?: number;
  borderWidth?: number;
  colorFrom?: string;
  colorTo?: string;
  reverse?: boolean;
  delay?: number;
}

/**
 * Modern Border Beam (Magic UI style).
 * Traveling laser glow along card perimeters using GPU-accelerated conic-gradient & CSS mask.
 */
export function BorderBeam({
  className = "",
  duration = 8,
  borderWidth = 2,
  colorFrom = "#7CB518",
  colorTo = "#00BCD4",
  reverse = false,
  delay = 0,
}: BorderBeamProps) {
  const strokePx = Math.max(2, Math.round(borderWidth));
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden flex items-center justify-center rounded-[inherit] z-20 transform-gpu ${className}`}
      style={{
        padding: `${strokePx}px`,
        maskImage: "linear-gradient(black, black), linear-gradient(black, black)",
        WebkitMaskImage: "linear-gradient(black, black), linear-gradient(black, black)",
        maskClip: "content-box, border-box",
        WebkitMaskClip: "content-box, border-box",
        maskComposite: "exclude",
        WebkitMaskComposite: "xor",
      }}
    >
      <div
        className="w-[max(220%,42rem)] aspect-square shrink-0 animate-[spin_8s_linear_infinite] motion-reduce:animate-none transform-gpu"
        style={{
          animationDuration: `${duration}s`,
          animationDelay: `${delay}s`,
          animationDirection: reverse ? "reverse" : "normal",
          background: `conic-gradient(from 0deg at 50% 50%, transparent 0deg, transparent 285deg, ${colorFrom} 330deg, ${colorTo} 360deg)`,
        }}
      />
    </div>
  );
}
