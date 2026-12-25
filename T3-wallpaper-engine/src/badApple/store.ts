import { create } from "zustand";

// [cheesecake] the only part of /bad-apple in the main bundle, with its setting
const STYLE_KEY = "t3code:surprise-me2:style";

/** Characters as dark and bright pixels, or the user's own past messages cut out by the picture. */
export type FilmStyle = "pixels" | "chats";

function readStyle(): FilmStyle {
  try {
    return window.localStorage.getItem(STYLE_KEY) === "chats" ? "chats" : "pixels";
  } catch {
    return "pixels";
  }
}

export const useFilmStore = create<{ readonly open: boolean; readonly style: FilmStyle }>(() => ({
  open: false,
  style: readStyle(),
}));

export function setFilmStyle(style: FilmStyle): void {
  useFilmStore.setState({ style });
  try {
    window.localStorage.setItem(STYLE_KEY, style);
  } catch {
    // The choice still holds until the window closes.
  }
}

export const openFilm = (): void => useFilmStore.setState({ open: true });
export const closeFilm = (): void => useFilmStore.setState({ open: false });
