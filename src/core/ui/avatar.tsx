import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/core/lib/cn";

const PALETTE = ["#0a84ff", "#30d158", "#ff9f0a", "#bf5af2", "#ff375f", "#64d2ff", "#ffd60a"];

function colorFor(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export const avatarVariants = cva("inline-flex shrink-0 items-center justify-center rounded-md font-semibold text-black/80", {
  variants: {
    size: { sm: "size-6 text-[11px]", md: "size-9 text-sm", lg: "size-16 text-2xl" },
  },
  defaultVariants: { size: "md" },
});

export function Avatar({ name, size, className }: { name: string; className?: string } & VariantProps<typeof avatarVariants>) {
  const initial = name.trim().charAt(0).toLocaleUpperCase("tr-TR") || "?";
  return (
    <span className={cn(avatarVariants({ size }), className)} style={{ backgroundColor: colorFor(name) }} aria-hidden>
      {initial}
    </span>
  );
}
