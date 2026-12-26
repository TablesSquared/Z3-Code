import { useGT } from "gt-react";

import { Button } from "../../../components/ui/button";
import { setFilmStyle, useFilmStore } from "./store";

export function FilmStyleControl() {
  const gt = useGT();
  const style = useFilmStore((state) => state.style);
  const names = { pixels: gt`Pixel ASCII`, chats: gt`Past chats` };
  return (
    <div role="group" aria-label={gt`Film drawing style`} className="flex gap-1">
      {(["pixels", "chats"] as const).map((each) => (
        <Button
          key={each}
          size="xs"
          variant={style === each ? "outline" : "ghost"}
          aria-pressed={style === each}
          onClick={() => setFilmStyle(each)}
        >
          {names[each]}
        </Button>
      ))}
    </div>
  );
}
