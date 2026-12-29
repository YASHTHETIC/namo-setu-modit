import Image from "next/image";

export function ModitLogo({ className = "h-[42px] w-auto", light = false, priority = false }: { className?: string; dark?: boolean; light?: boolean; priority?: boolean }) {
  return (
    <Image
      src={light ? "/modit-logo-light.png" : "/modit-logo.png"}
      alt="MODIT — Materials On Door"
      width={2714}
      height={901}
      // Above-the-fold instances (header/hero) pass priority so the logo —
      // often the LCP element — loads eagerly instead of lazy. Below-fold
      // instances (footer) keep the lazy default.
      priority={priority}
      className={className}
    />
  );
}
