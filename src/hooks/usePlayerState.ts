import { useSyncExternalStore } from "react";
import { player } from "../player";

export function usePlayerState() {
  return useSyncExternalStore(player.subscribe, player.getSnapshot);
}
