"use client";

import { useId } from "react";
import { Avatar } from "@/core/ui/avatar";
import { BrandBand, IconBadge, type Tint } from "@/core/ui/brand-band";
import { Button } from "@/core/ui/button";
import { Dialog } from "@/core/ui/dialog";
import { UserPlus } from "@/core/ui/icons";
import { Wordmark } from "@/core/ui/wordmark";
import { useRoomActions, useRoomState } from "../room-context";

/** Same colours as the tour's invite step. */
const TINT: Tint = ["#30d158", "#ffd60a"];

/** Host-only: approve or reject someone who opened the invite link. */
export function JoinRequestDialog() {
  const { pendingRequest, role } = useRoomState();
  const { accept, reject } = useRoomActions();
  const titleId = useId();
  const open = role === "host" && !!pendingRequest;

  return (
    <Dialog open={open} dismissible={false} labelledBy={titleId} className="max-w-xs text-center">
      {pendingRequest && (
        <>
          <BrandBand tint={TINT} height={92} hero soft>
            <Wordmark size="sm" className="absolute top-5 left-1/2 -translate-x-1/2" />
          </BrandBand>

          {/* The guest's picture half over the band, with a small "joining" tile on its corner. */}
          <div className="relative -mt-9 flex flex-col items-center px-5">
            <div className="relative">
              <Avatar name={pendingRequest.name} size="lg" className="rounded-[20px] ring-4 ring-surface" />
              <IconBadge icon={UserPlus} tint={TINT} size="sm" className="absolute -right-2 -bottom-1.5" />
            </div>
            <h2 id={titleId} className="mt-3.5 text-[15px] font-semibold text-fg">
              {pendingRequest.name} katılmak istiyor
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
              Kabul edersen izlediklerini görür, seninle konuşabilir. Sonraki girişlerinde tekrar sorulmaz.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 p-4 pt-5">
            <Button size="lg" onClick={reject}>
              Reddet
            </Button>
            <Button variant="primary" size="lg" onClick={accept} autoFocus>
              Kabul et
            </Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
