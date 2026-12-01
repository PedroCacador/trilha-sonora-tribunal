import { useCallback, useRef, useState } from "react";

export type ToastAction = { label: string; run: () => void };

export type Toast = {
  id: number;
  message: string;
  kind: "info" | "error";
  action?: ToastAction;
};

export type NotifyOptions = { kind?: "info" | "error"; action?: ToastAction; durationMs?: number };
export type Notify = (message: string, options?: NotifyOptions) => void;

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((toast) => toast.id !== id));
  }, []);

  const notify: Notify = useCallback(
    (message, options = {}) => {
      const id = nextId.current++;
      setToasts((list) => [
        ...list,
        { id, message, kind: options.kind ?? "info", action: options.action },
      ]);
      window.setTimeout(() => dismiss(id), options.durationMs ?? 6000);
    },
    [dismiss],
  );

  return { toasts, notify, dismiss };
}
