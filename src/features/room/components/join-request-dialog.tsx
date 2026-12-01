"use client";

import { Avatar } from "@/core/ui/avatar";
import { Dialog } from "@/core/ui/dialog";
import { useRoomActions, useRoomState } from "../room-context";

/** Host-only: approve or reject someone who opened the invite link. */
export function JoinRequestDialog() {
  const { pendingRequest, role } = useRoomState();
  const { accept, reject } = useRoomActions();
  const open = role === "host" && !!pendingRequest;

  return (
    <Dialog open={open} dismissible={false} className="max-w-xs text-center">
      {pendingRequest && (
        <>
          <div className="flex flex-col items-center gap-3 px-5 pt-6 pb-5">
            <Avatar name={pendingRequest.name} size="lg" />
            <div>
              <p className="text-[15px] font-semibold">{pendingRequest.name} katılmak istiyor</p>
              <p className="mt-1 text-[13px] text-muted">
                Kabul edersen izlediklerini görür, seninle konuşabilir. Sonraki girişlerinde tekrar sorulmaz.
              </p>
            </div>
          </div>
          {/* iOS alert-style button row */}
          <div className="grid grid-cols-2 border-t border-line">
            <button type="button" onClick={reject} className="h-11 cursor-pointer text-[15px] text-danger transition-colors hover:bg-surface-2">
              Reddet
            </button>
            <button
              type="button"
              onClick={accept}
              autoFocus
              className="h-11 cursor-pointer border-l border-line text-[15px] font-semibold text-accent transition-colors hover:bg-surface-2"
            >
              Kabul et
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
