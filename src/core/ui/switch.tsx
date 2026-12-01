import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/core/lib/cn";

export type SwitchProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange"> & {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
};

/** iOS-style toggle, squared to the 6px system radius. */
export function Switch({ checked, onCheckedChange, className, disabled, ...props }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative h-6 w-10 shrink-0 cursor-pointer rounded-md transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40",
        checked ? "bg-success" : "bg-surface-3",
        className,
      )}
      {...props}
    >
      <span
        className={cn(
          "absolute top-0.5 left-0.5 size-5 rounded-[4px] bg-white shadow-sm transition-transform duration-200",
          checked && "translate-x-4",
        )}
      />
    </button>
  );
}
