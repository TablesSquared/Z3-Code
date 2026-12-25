const REST_MS = 200;
let timer: ReturnType<typeof setTimeout> | undefined;

/**
 * Turns every transition off until the calls rest. A color picker changes the app's colors many
 * times a second, and each change would start a transition on every element that has one.
 */
export function calmTransitions(): void {
  const { classList } = document.documentElement;
  if (timer === undefined) classList.add("calm-transitions");
  else clearTimeout(timer);
  timer = setTimeout(() => {
    timer = undefined;
    classList.remove("calm-transitions");
  }, REST_MS);
}
