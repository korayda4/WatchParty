import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/core/lib/cn";

export const buttonVariants = cva(
  "inline-flex shrink-0 select-none items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-[background-color,border-color,color,opacity] duration-150 disabled:pointer-events-none disabled:opacity-40 cursor-pointer [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        /** Dark-theme filled: light on dark, no hue (the only colour in the UI is the "Party" wordmark). */
        primary: "bg-fg text-bg hover:bg-white",
        /** GitHub default button */
        secondary: "border border-line bg-surface-2 text-fg hover:border-subtle/60 hover:bg-surface-3",
        ghost: "text-muted hover:bg-surface-2 hover:text-fg",
        /** iOS tinted, neutral: soft light wash */
        tinted: "bg-fg/10 text-fg hover:bg-fg/15",
        danger: "bg-danger text-white hover:brightness-110",
        /** Barely-there red: for exits that must not shout */
        "danger-soft": "bg-danger/10 text-danger/90 hover:bg-danger/20 hover:text-danger",
        "danger-tinted": "bg-danger/15 text-danger hover:bg-danger/25",
        success: "bg-success text-black hover:brightness-110",
        /** Floating over video */
        material: "material text-white hover:bg-white/15",
      },
      size: {
        sm: "h-7 px-2.5 text-[13px]",
        md: "h-8 px-3 text-[13px]",
        lg: "h-10 px-4 text-sm",
        icon: "size-8",
        "icon-lg": "size-10 [&_svg]:size-[18px]",
      },
      pressed: {
        true: "",
        false: "",
      },
    },
    compoundVariants: [{ variant: "secondary", pressed: true, className: "border-fg/25 bg-fg/12 text-fg" }],
    defaultVariants: { variant: "secondary", size: "md", pressed: false },
  },
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, pressed, type = "button", ...props }: ButtonProps) {
  return (
    <button
      type={type}
      aria-pressed={pressed ?? undefined}
      className={cn(buttonVariants({ variant, size, pressed }), className)}
      {...props}
    />
  );
}
