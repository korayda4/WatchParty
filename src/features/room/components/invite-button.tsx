"use client";

import { Check, Link } from "@/core/ui/icons";
import { useState } from "react";
import { Button, type ButtonProps } from "@/core/ui/button";

export function InviteButton({ roomId, label = "Davet linki", ...props }: { roomId: string; label?: string } & ButtonProps) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(`${window.location.origin}/room/${roomId}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Button onClick={copy} {...props}>
      {copied ? <Check className="text-success" /> : <Link />}
      {copied ? "Kopyalandı" : label}
    </Button>
  );
}
