import { useCallback, useEffect, useRef, useState } from "react";

/** True after `ms` without pointer activity on the returned handlers' element. */
export function useIdle(ms = 2500) {
  const [idle, setIdle] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const poke = useCallback(() => {
    setIdle(false);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setIdle(true), ms);
  }, [ms]);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  return { idle, handlers: { onPointerMove: poke, onPointerDown: poke, onKeyDown: poke } };
}
