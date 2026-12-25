import { expect, it } from "vite-plus/test";

import { parseCharacter } from "./characters";
import { exchangesOf, parseLine } from "./script";

it("joins what was said in answer to each message and leaves tool calls out", () => {
  const items = [
    { type: "user_message", text: "fix it" },
    { type: "assistant_message", text: "Looking." },
    { type: "command_execution" },
    { type: "assistant_message", text: "Fixed." },
    { type: "user_message", text: "and now?" },
  ].map((item) => ({ item }));
  expect(exchangesOf(items)).toEqual([{ asked: "fix it", answered: "Looking.\n\nFixed." }]);
});

it("reads the mood line, and still speaks when the model leaves it out", () => {
  expect(parseLine("Mood: Angry\nIt **broke**.\nAgain.")).toEqual({
    mood: "angry",
    text: "It broke. Again.",
    japanese: null,
    steps: [],
  });
  expect(parseLine("worrying\nOh no.")).toEqual({
    mood: "worried",
    text: "Oh no.",
    japanese: null,
    steps: [],
  });
  expect(parseLine("All tests pass.")).toEqual({
    mood: "calm",
    text: "All tests pass.",
    japanese: null,
    steps: [],
  });
  expect(parseLine("Angry Hmph, it broke.")).toEqual({
    mood: "angry",
    text: "Hmph, it broke.",
    japanese: null,
    steps: [],
  });
  expect(parseLine("smug\nDone.\nJA: 終わったわ。")).toEqual({
    mood: "smug",
    text: "Done.",
    japanese: "終わったわ。",
    steps: [],
  });
  expect(parseLine("smug\nDone.\n終わったわ。", true)).toMatchObject({
    text: "Done.",
    japanese: "終わったわ。",
  });
  expect(parseLine("happy\n")).toBeNull();
});

it("reads the diagram apart from the words", () => {
  expect(parseLine("happy\nIt asks first.\nMAP: Browser > Server -> **Database**")).toMatchObject({
    text: "It asks first.",
    steps: ["Browser", "Server", "Database"],
  });
  expect(parseLine("happy\nDone.\nAsk > Think > Answer")?.steps).toHaveLength(3);
  expect(parseLine("<angry>Baka! Run it now! >fake clock>assert value>done</angry>")).toMatchObject(
    {
      text: "Baka! Run it now!",
      steps: ["fake clock", "assert value", "done"],
    },
  );
  expect(parseLine("happy\nDone.\nMAP: none")?.steps).toEqual([]);
});

it("repairs a character file by hand edits instead of failing", () => {
  const made = parseCharacter(
    "Yuki",
    '{"speed": 99, "look": {"hair": "mohawk", "suitColor": "red"}}',
    null,
  );
  expect(made).toMatchObject({ name: "Yuki", speed: 1.5, look: { hair: "twintails" } });
  expect(parseCharacter("Yuki", "{", null)).toBeNull();
});
