"use client";

import { Reorder, motion, useDragControls } from "framer-motion";
import { useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/core/ui/button";
import { Dialog } from "@/core/ui/dialog";
import { Close, DragHandle, FileVideo, Globe, Play, Queue, ScreenShare, SkipForward, YoutubeLogo } from "@/core/ui/icons";
import { useLinkInfo, type LinkInfo } from "../link-info";
import type { QueueItem } from "../queue";
import type { VideoSource } from "../source";
import type { WatchQueue } from "../use-watch-queue";
import { LinkBar } from "./link-bar";

/**
 * The shared "up next" list: what's playing, what comes after it (drag to reorder, both see the
 * same order), and a box to add links. When a YouTube or video-file link ends, the next one starts by itself.
 */
export function QueueDialog({
  open,
  onClose,
  queue,
  current,
  sharingNote,
  myName,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  queue: WatchQueue;
  /** What's on the stage now. */
  current: VideoSource | null;
  /** Set while a screen share covers the stage, e.g. "Koray ekranını paylaşıyor". */
  sharingNote?: string;
  myName: string;
  /** Adds a link (with its own feedback); true when it went in. */
  onAdd: (input: string) => boolean;
}) {
  // While dragging, the order lives here; the friend gets it once, when the item is let go.
  const [draft, setDraft] = useState<QueueItem[] | null>(null);
  const draftRef = useRef<QueueItem[] | null>(null);
  const list = draft ?? queue.items;

  const setOrder = (next: QueueItem[]) => {
    draftRef.current = next;
    setDraft(next);
  };
  const commitOrder = () => {
    const order = draftRef.current;
    draftRef.current = null;
    setDraft(null);
    if (order) queue.reorder(order.map((i) => i.id));
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= queue.items.length) return;
    const ids = queue.items.map((i) => i.id);
    const [id] = ids.splice(from, 1);
    ids.splice(to, 0, id);
    queue.reorder(ids);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Sıra"
      description="İkiniz de aynı sırayı görürsünüz; sürükleyerek düzenleyebilirsin."
      icon={Queue}
      tint={["#bf5af2", "#ff375f"]}
      className="sm:max-w-lg"
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <NowPlaying current={current} sharingNote={sharingNote} />

        <div className="flex h-11 shrink-0 items-center justify-between gap-2 px-4">
          <h3 className="text-[13px] font-semibold">
            Sıradaki <span className="font-normal text-subtle tabular-nums">{queue.items.length || ""}</span>
          </h3>
          {queue.items.length > 0 && (
            <div className="flex items-center gap-1.5">
              <Button variant="ghost" size="sm" onClick={queue.clear}>
                Temizle
              </Button>
              <Button variant="tinted" size="sm" onClick={queue.playNext}>
                <SkipForward weight="fill" /> Sıradakini oynat
              </Button>
            </div>
          )}
        </div>

        <motion.div layoutScroll className="min-h-28 flex-1 overflow-y-auto px-3 pb-3">
          {list.length === 0 ? (
            <div className="flex h-full min-h-28 flex-col items-center justify-center gap-2.5 rounded-[12px] border border-dashed border-line px-6 py-6 text-center">
              <span className="flex size-9 items-center justify-center rounded-[11px] bg-surface-2 text-subtle">
                <Queue className="size-[18px]" />
              </span>
              <p className="max-w-xs text-[13px] text-muted">
                Sıra boş. Sohbetteki linklerin altındaki <b className="font-medium text-fg">Sıraya ekle</b> ile ya da aşağıdan link ekle.
              </p>
            </div>
          ) : (
            <Reorder.Group axis="y" values={list} onReorder={setOrder} className="flex flex-col gap-1.5">
              {list.map((item, index) => (
                <QueueRow
                  key={item.id}
                  item={item}
                  index={index}
                  mine={item.by === myName}
                  onDragEnd={commitOrder}
                  onMove={(dir) => move(index, index + dir)}
                  onPlay={() => queue.play(item.id)}
                  onRemove={() => queue.remove(item.id)}
                />
              ))}
            </Reorder.Group>
          )}
        </motion.div>

        <div className="shrink-0 border-t border-line p-3">
          <LinkBar onOpen={onAdd} submitLabel="Sıraya ekle" className="h-10" />
          <p className="mt-2 text-xs text-subtle">YouTube ve video dosyası bitince sıradaki kendiliğinden başlar.</p>
        </div>
      </div>
    </Dialog>
  );
}

function NowPlaying({ current, sharingNote }: { current: VideoSource | null; sharingNote?: string }) {
  const info = useLinkInfo(current);
  if (!info && !sharingNote) return null;
  return (
    <div className="mx-3 flex shrink-0 items-center gap-3 rounded-[12px] border border-line bg-surface-2/60 p-2.5">
      {sharingNote ? (
        <span className="flex aspect-video w-24 shrink-0 items-center justify-center rounded-[4px] bg-surface-3 text-muted [&_svg]:size-5">
          <ScreenShare />
        </span>
      ) : (
        <Thumb info={info!} />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium tracking-wide text-subtle uppercase">Şimdi oynatılıyor</p>
        <p className="truncate text-[13px] font-medium">{sharingNote ?? info!.title}</p>
        {!sharingNote && <p className="truncate text-xs text-muted">{info!.site}</p>}
      </div>
    </div>
  );
}

const KIND_ICON: Record<LinkInfo["kind"], React.ReactNode> = {
  youtube: <YoutubeLogo weight="fill" />,
  file: <FileVideo />,
  iframe: <Globe />,
};

function Thumb({ info }: { info: LinkInfo }) {
  return (
    <span className="relative flex aspect-video w-24 shrink-0 items-center justify-center overflow-hidden rounded-[4px] bg-surface-3 text-subtle [&_svg]:size-5">
      {KIND_ICON[info.kind]}
      {info.thumb && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={info.thumb} alt="" draggable={false} loading="lazy" className="absolute inset-0 size-full object-cover" />
      )}
    </span>
  );
}

function QueueRow({
  item,
  index,
  mine,
  onDragEnd,
  onMove,
  onPlay,
  onRemove,
}: {
  item: QueueItem;
  index: number;
  mine: boolean;
  onDragEnd: () => void;
  onMove: (dir: -1 | 1) => void;
  onPlay: () => void;
  onRemove: () => void;
}) {
  const controls = useDragControls();
  const info = useLinkInfo(item.url);
  if (!info) return null;

  const onHandleKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowUp") onMove(-1);
    else if (e.key === "ArrowDown") onMove(1);
    else return;
    e.preventDefault();
  };

  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDragEnd}
      whileDrag={{ scale: 1.015, boxShadow: "0 12px 32px rgba(0,0,0,0.45)" }}
      className="group relative flex items-center gap-2 rounded-[10px] bg-surface-2 py-1.5 pr-1.5 pl-1 select-none"
    >
      <button
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          controls.start(e);
        }}
        onKeyDown={onHandleKey}
        title="Sürükleyerek taşı (ok tuşlarıyla da olur)"
        aria-label={`${index + 1}. sıradaki: taşı`}
        className="flex h-10 w-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-[4px] text-subtle transition-colors hover:bg-surface-3 hover:text-fg active:cursor-grabbing"
      >
        <DragHandle weight="bold" className="size-4" />
      </button>
      <Thumb info={info} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium" title={info.title}>
          <span className="mr-1.5 text-subtle tabular-nums">{index + 1}</span>
          {info.title}
        </p>
        <p className="truncate text-xs text-muted">
          {info.site}
          {item.by && <> · {mine ? "Sen ekledin" : `${item.by} ekledi`}</>}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        <Button variant="ghost" size="icon" onClick={onPlay} title="Şimdi oynat" aria-label="Şimdi oynat">
          <Play weight="fill" />
        </Button>
        <Button variant="ghost" size="icon" onClick={onRemove} title="Sıradan çıkar" aria-label="Sıradan çıkar">
          <Close />
        </Button>
      </div>
    </Reorder.Item>
  );
}
