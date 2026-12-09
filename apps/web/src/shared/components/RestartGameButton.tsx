"use client";

interface RestartGameButtonProps {
  onClick: () => void;
  className?: string;
  ref?: React.Ref<HTMLButtonElement>;
  /** Optional word shown beside the arrow, so a kid can tell what it does. */
  label?: string;
}

export function RestartGameButton({ onClick, className = "", ref, label }: RestartGameButtonProps) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      className={`min-w-[44px] min-h-[44px] flex items-center justify-center text-2xl hover:scale-110 transition-transform active:scale-95 ${className}`}
      aria-label="Restart game"
      title="Restart game"
    >
      ↻
      {label && <span className="ml-1 text-base font-bold">{label}</span>}
    </button>
  );
}
