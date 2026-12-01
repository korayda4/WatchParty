import { cva, type VariantProps } from "class-variance-authority";
import type { InputHTMLAttributes } from "react";
import { cn } from "@/core/lib/cn";

export const inputVariants = cva(
  "w-full min-w-0 rounded-md border bg-surface text-fg placeholder:text-subtle outline-none transition-colors focus:border-accent focus:ring-3 focus:ring-accent/20 disabled:opacity-50",
  {
    variants: {
      size: {
        sm: "h-7 px-2.5 text-[13px]",
        md: "h-8 px-3 text-[13px]",
        lg: "h-10 px-3 text-sm",
      },
      invalid: {
        true: "border-danger focus:border-danger focus:ring-danger/20",
        false: "border-line",
      },
    },
    defaultVariants: { size: "md", invalid: false },
  },
);

export type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "size"> & VariantProps<typeof inputVariants>;

export function Input({ className, size, invalid, ...props }: InputProps) {
  return <input aria-invalid={invalid ?? undefined} className={cn(inputVariants({ size, invalid }), className)} {...props} />;
}
