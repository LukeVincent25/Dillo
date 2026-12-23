"use client";

import { useEffect, useRef } from "react";

export function GameRoot() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void import("@/game/engine").then(({ startGame }) => {
      if (cancelled || !ref.current) return;
      stop = startGame(ref.current);
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);

  return <main ref={ref} className="game-shell" />;
}
