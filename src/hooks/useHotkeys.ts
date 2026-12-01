import { useEffect, useRef } from "react";

export type HotkeyActions = {
  toggle: () => void;
  next: () => void;
  prev: () => void;
  volumeDelta: (delta: number) => void;
  playSfx: (index: number) => void;
  stopSfx: () => void;
};

const NON_TEXT_INPUTS = ["range", "checkbox", "radio", "button", "file"];

export function useHotkeys(actions: HotkeyActions) {
  const latest = useRef(actions);

  useEffect(() => {
    latest.current = actions;
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      const isRange = target instanceof HTMLInputElement && target.type === "range";
      const isTextField =
        (target instanceof HTMLInputElement && !NON_TEXT_INPUTS.includes(target.type)) ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable);
      if (isTextField) return;
      const isButton = target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement;
      const actions = latest.current;

      switch (event.key) {
        case " ":
          if (isButton) return;
          event.preventDefault();
          actions.toggle();
          break;
        case "ArrowRight":
          if (isRange) return;
          event.preventDefault();
          actions.next();
          break;
        case "ArrowLeft":
          if (isRange) return;
          event.preventDefault();
          actions.prev();
          break;
        case "ArrowUp":
          if (isRange) return;
          event.preventDefault();
          actions.volumeDelta(0.05);
          break;
        case "ArrowDown":
          if (isRange) return;
          event.preventDefault();
          actions.volumeDelta(-0.05);
          break;
        case "Escape":
          actions.stopSfx();
          break;
        default:
          if (/^[1-9]$/.test(event.key)) actions.playSfx(Number(event.key) - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
