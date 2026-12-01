import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "@/core/lib/cn";

export const cardVariants = cva("rounded-md", {
  variants: {
    tone: {
      /** GitHub "Box" */
      default: "border border-line bg-surface",
      raised: "border border-line bg-surface shadow-float",
      /** iOS material, for things floating over video */
      material: "material shadow-float",
      ghost: "",
    },
    padding: { none: "", sm: "p-3", md: "p-4", lg: "p-6" },
  },
  defaultVariants: { tone: "default", padding: "md" },
});

export type CardProps = HTMLAttributes<HTMLDivElement> & VariantProps<typeof cardVariants>;

export function Card({ className, tone, padding, ...props }: CardProps) {
  return <div className={cn(cardVariants({ tone, padding }), className)} {...props} />;
}

/** GitHub "Box-header" style row. */
export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("flex h-11 shrink-0 items-center justify-between gap-2 border-b border-line px-3", className)}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn("text-[13px] font-semibold text-fg", className)} {...props} />;
}
