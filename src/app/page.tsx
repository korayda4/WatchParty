"use client";

import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/core/ui/button";
import { ArrowRight, Close } from "@/core/ui/icons";
import { Input } from "@/core/ui/input";
import { FeaturePills } from "@/features/home/feature-pills";
import { HeroTitle } from "@/features/home/hero-title";
import { TvPage, type TvHandle } from "@/features/tv/tv-stage";
import { sessionStore } from "@/features/room/session-store";

/** Room id from a pasted invite link (".../room/<id>") or a bare id. Only safe id characters pass. */
function parseRoomId(input: string): string | null {
  const text = input.trim();
  const fromLink = /\/room\/([A-Za-z0-9-]{8,64})(?:[/?#]|$)/.exec(text)?.[1];
  if (fromLink) return fromLink;
  return /^[A-Za-z0-9-]{8,64}$/.test(text) ? text : null;
}

export default function HomePage() {
  const router = useRouter();
  const [joining, setJoining] = useState(false);
  const [invite, setInvite] = useState("");
  const [invalid, setInvalid] = useState(false);
  const tv = useRef<TvHandle>(null);
  const [leaving, setLeaving] = useState(false);

  // Next.js keeps this page alive (hidden) while you are in a room, so "back" returns to the same
  // state. Unlock the buttons as the page hides, so they work again when you come back.
  useLayoutEffect(
    () => () => {
      setLeaving(false);
    },
    [],
  );

  /** Change channel to the room's lobby: same TV, new picture. The zoom into the room comes after the lobby. */
  const enter = async (href: string) => {
    if (leaving) return;
    setLeaving(true);
    router.prefetch(href);
    await tv.current?.switchOut();
    router.push(href);
  };

  const createRoom = () => {
    const id = crypto.randomUUID();
    sessionStore.createHostRoom(id);
    void enter(`/room/${id}`);
  };

  const join = (e: FormEvent) => {
    e.preventDefault();
    const id = parseRoomId(invite);
    if (!id) {
      setInvalid(true);
      return;
    }
    void enter(`/room/${id}`);
  };

  const cancelJoin = () => {
    setJoining(false);
    setInvite("");
    setInvalid(false);
  };

  return (
    <TvPage ref={tv}>
      <div className="flex w-full max-w-md flex-col items-center text-center">
        <HeroTitle />
        <FeaturePills />

        <motion.div
          className="mt-10 w-full"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 2, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          {joining ? (
            <form onSubmit={join} className="flex flex-col gap-2">
              <div className="flex gap-2">
                <Input
                  size="lg"
                  autoFocus
                  value={invite}
                  invalid={invalid}
                  onChange={(e) => {
                    setInvite(e.target.value);
                    setInvalid(false);
                  }}
                  placeholder="Davet linkini yapıştır"
                  aria-label="Davet linki"
                  spellCheck={false}
                  autoComplete="off"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  disabled={!invite.trim() || leaving}
                >
                  Katıl <ArrowRight />
                </Button>
              </div>
              <div className="flex min-h-7 items-center justify-between gap-2 text-left text-xs">
                <span className={invalid ? "text-danger" : "text-subtle"}>
                  {invalid
                    ? "Bu bir davet linkine benzemiyor."
                    : "Arkadaşının gönderdiği linki ya da oda kodunu gir."}
                </span>
                <Button variant="ghost" size="sm" onClick={cancelJoin}>
                  <Close /> Vazgeç
                </Button>
              </div>
            </form>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Button
                variant="primary"
                size="lg"
                onClick={createRoom}
                disabled={leaving}
              >
                Oda oluştur
              </Button>
              <Button
                variant="secondary"
                size="lg"
                onClick={() => setJoining(true)}
                disabled={leaving}
              >
                Odaya katıl
              </Button>
            </div>
          )}
        </motion.div>
      </div>
    </TvPage>
  );
}
