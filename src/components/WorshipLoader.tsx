import collaboratingWorshipIcon from "@/assets/collaborating-worship-icon.webp";
import { cn } from "@/lib/utils";

interface WorshipLoaderProps {
  size?: "sm" | "md" | "lg";
  label?: string;
  srLabel?: string;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<WorshipLoaderProps["size"]>, string> = {
  sm: "w-14 h-14",
  md: "w-20 h-20",
  lg: "w-24 h-24",
};

export function WorshipLoader({
  size = "md",
  label,
  srLabel = "Loading",
  className,
}: WorshipLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn("inline-flex flex-col items-center justify-center gap-3", className)}
    >
      <span className="sr-only">{srLabel}</span>
      <div
        aria-hidden="true"
        className={cn(
          "relative inline-flex items-center justify-center select-none",
          SIZE_CLASSES[size],
        )}
      >
        <svg
          viewBox="0 0 100 100"
          className="absolute inset-0 h-full w-full pointer-events-none"
        >
          <defs>
            <linearGradient id="worship-loader-stroke" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="hsl(var(--gold))" stopOpacity="0" />
              <stop offset="55%" stopColor="hsl(var(--gold-light))" stopOpacity="0.85" />
              <stop offset="100%" stopColor="hsl(var(--gold))" stopOpacity="0.95" />
            </linearGradient>
          </defs>
          <circle
            cx="50"
            cy="50"
            r="46"
            fill="none"
            stroke="hsl(var(--gold))"
            strokeOpacity="0.14"
            strokeWidth="1"
          />
          <circle
            cx="50"
            cy="50"
            r="46"
            fill="none"
            stroke="url(#worship-loader-stroke)"
            strokeWidth="1.35"
            strokeLinecap="round"
            strokeDasharray="68 221"
            className="origin-center animate-[spin_1.6s_linear_infinite] motion-reduce:animate-none"
          />
        </svg>
        <img
          src={collaboratingWorshipIcon}
          alt=""
          aria-hidden="true"
          decoding="async"
          className="w-[58%] h-[58%] object-contain pointer-events-none drop-shadow-[0_2px_10px_hsl(var(--gold)/0.25)]"
        />
      </div>
      {label && (
        <p className="font-body text-xs uppercase tracking-[0.2em] text-gold/85">
          {label}
        </p>
      )}
    </div>
  );
}

export default WorshipLoader;
