import { useEffect } from "react";
import { player } from "../player";

export function useMediaSession(
  title: string | null,
  artist: string | undefined,
  playing: boolean,
) {
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = title
      ? new MediaMetadata({
          title,
          artist: artist ?? "Trilha Sonora do Tribunal",
          artwork: [{ src: "/icon-512.png", sizes: "512x512", type: "image/png" }],
        })
      : null;
    navigator.mediaSession.playbackState = playing ? "playing" : "paused";
  }, [title, artist, playing]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const session = navigator.mediaSession;
    session.setActionHandler("play", () => {
      if (!player.playing) player.toggle();
    });
    session.setActionHandler("pause", () => player.pause(true));
    session.setActionHandler("previoustrack", () => player.prev());
    session.setActionHandler("nexttrack", () => player.next());
    session.setActionHandler("seekto", (details) => {
      if (details.seekTime !== undefined) player.seek(details.seekTime);
    });
    return () => {
      for (const action of ["play", "pause", "previoustrack", "nexttrack", "seekto"] as const) {
        session.setActionHandler(action, null);
      }
    };
  }, []);
}
