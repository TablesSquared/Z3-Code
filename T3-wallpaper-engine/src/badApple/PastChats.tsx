/** Reads one conversation for each chapter of the film, one after another to keep the load low. */
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useEffect, useState } from "react";

import { useStableCallback } from "../../../hooks/useStableCallback";
import { useQuietThreadShells, useThreadVisibleTurnItems } from "../../../state/entities";
import { plainWords, spread, type Session } from "./letters";

const WAIT_MS = 4000;

function PastChat({
  threadRef,
  onText,
}: {
  threadRef: ScopedThreadRef;
  onText: (text: string) => void;
}) {
  const items = useThreadVisibleTurnItems(threadRef);
  const read = useStableCallback(onText);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the loaded messages to the player, or goes on when the thread does not load
  useEffect(() => {
    if (items.length === 0) {
      const timer = setTimeout(() => read(""), WAIT_MS);
      return () => clearTimeout(timer);
    }
    const texts = items.flatMap(({ item }) =>
      item.type === "user_message" || item.type === "assistant_message" ? [item.text] : [],
    );
    read(plainWords(texts.join(" ")));
    return undefined;
  }, [items, read]);
  return null;
}

/** `onSessions` hears the list again with each conversation read, newest first. */
export function PastChats({
  most,
  onSessions,
}: {
  most: number;
  onSessions: (sessions: readonly Session[]) => void;
}) {
  const shells = useQuietThreadShells();
  const [threads] = useState(() =>
    spread(
      shells
        .flatMap((shell) =>
          shell.latestUserMessageAt === null || shell.lineage.parentThreadId !== null
            ? []
            : [
                {
                  title: shell.title,
                  at: Date.parse(shell.latestUserMessageAt),
                  ref: { environmentId: shell.environmentId, threadId: shell.id },
                },
              ],
        )
        .sort((a, b) => b.at - a.at),
      most,
    ),
  );
  const [read, setRead] = useState<{ next: number; sessions: readonly Session[] }>({
    next: 0,
    sessions: [],
  });
  const thread = threads[read.next];
  if (!thread) return null;
  return (
    <PastChat
      key={read.next}
      threadRef={thread.ref}
      onText={(words) => {
        const { title, at } = thread;
        const sessions =
          words === "" ? read.sessions : [...read.sessions, { title, at, words: `${words} ` }];
        if (sessions !== read.sessions) onSessions(sessions);
        setRead({ next: read.next + 1, sessions });
      }}
    />
  );
}
