import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";

type PlayerSource =
  | { kind: "iframe"; src: string; title: string; height: number; playerClass: string; aspectRatio?: string }
  | { kind: "spotify"; uri: string; height: number; startAt?: number }
  | { kind: "audio"; src: string; title: string }
  | { kind: "link"; src: string; title: string };

type SpotifyPlaybackUpdate = {
  data: { position: number; duration: number; isPaused: boolean };
};
type SpotifyEmbedController = {
  play: () => void;
  destroy: () => void;
  loadEntity: (uri: string, preferVideo?: boolean, startAt?: number) => void;
  addListener: (event: "playback_update", listener: (update: SpotifyPlaybackUpdate) => void) => void;
};
type SpotifyIframeApi = {
  createController: (
    element: HTMLElement,
    options: { uri: string; width: string; height: string },
    callback: (controller: SpotifyEmbedController) => void,
  ) => void;
};

declare global {
  interface Window {
    SpotifyIframeApi?: SpotifyIframeApi;
    onSpotifyIframeApiReady?: (api: SpotifyIframeApi) => void;
  }
}

let spotifyApiPromise: Promise<SpotifyIframeApi> | null = null;

function loadSpotifyIframeApi(): Promise<SpotifyIframeApi> {
  if (window.SpotifyIframeApi) return Promise.resolve(window.SpotifyIframeApi);
  if (!spotifyApiPromise) {
    spotifyApiPromise = new Promise((resolve, reject) => {
      window.onSpotifyIframeApiReady = (api) => {
        window.SpotifyIframeApi = api;
        resolve(api);
      };
      let script = document.querySelector<HTMLScriptElement>('script[src="https://open.spotify.com/embed/iframe-api/v1"]');
      if (!script) {
        script = document.createElement("script");
        script.src = "https://open.spotify.com/embed/iframe-api/v1";
        script.async = true;
      }
      script.addEventListener("error", () => reject(new Error("Spotify player API could not load.")), { once: true });
      if (!script.isConnected) document.body.appendChild(script);
    });
  }
  return spotifyApiPromise;
}

function formatPlayerTime(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function SpotifyEmbedPlayer({
  uri,
  height,
  autoPlay,
  startAt,
  id,
  showElapsedTime,
}: {
  uri: string;
  height: number;
  autoPlay: boolean;
  startAt?: number;
  id?: string;
  showElapsedTime: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [playbackTime, setPlaybackTime] = useState<{ position: number; duration: number }>();

  useEffect(() => {
    let cancelled = false;
    let controller: SpotifyEmbedController | null = null;
    void loadSpotifyIframeApi()
      .then((api) => {
        if (!containerRef.current || cancelled) return;
        api.createController(
          containerRef.current,
          { uri, width: "100%", height: String(height) },
          (embedController) => {
            if (cancelled) {
              embedController.destroy();
              return;
            }
            controller = embedController;
            if (showElapsedTime) {
              embedController.addListener("playback_update", ({ data }) => {
                setPlaybackTime({ position: data.position, duration: data.duration });
              });
            }
            if (startAt !== undefined) embedController.loadEntity(uri, false, startAt);
            if (autoPlay || startAt !== undefined) void embedController.play();
          },
        );
      })
      .catch(() => {
        if (!cancelled && containerRef.current) {
          containerRef.current.innerHTML = "Spotify could not load its embedded player.";
        }
      });
    return () => {
      cancelled = true;
      controller?.destroy();
    };
  }, [autoPlay, height, showElapsedTime, startAt, uri]);

  return (
    <div className="track-player track-player-spotify" id={id}>
      <div ref={containerRef} />
      {showElapsedTime && playbackTime && playbackTime.duration > 0 && (
        <div className="spotify-elapsed-time" aria-live="polite">
          Current time {formatPlayerTime(playbackTime.position)}
          <span> / {formatPlayerTime(playbackTime.duration)}</span>
        </div>
      )}
    </div>
  );
}

type SoundCloudWidget = {
  bind: (event: string, callback: () => void) => void;
  seekTo: (milliseconds: number) => void;
  play: () => void;
  getDuration: (callback: (milliseconds: number) => void) => void;
};
type SoundCloudWidgetApi = ((iframe: HTMLIFrameElement) => SoundCloudWidget) & {
  Events: { READY: string };
};
type SoundCloudApi = { Widget: SoundCloudWidgetApi };

declare global {
  interface Window {
    SC?: SoundCloudApi;
  }
}

let soundCloudApiPromise: Promise<SoundCloudApi> | null = null;

function loadSoundCloudApi(): Promise<SoundCloudApi> {
  if (window.SC?.Widget) return Promise.resolve(window.SC);
  if (!soundCloudApiPromise) {
    soundCloudApiPromise = new Promise((resolve, reject) => {
      let script = document.querySelector<HTMLScriptElement>('script[src="https://w.soundcloud.com/player/api.js"]');
      const onLoad = () => {
        if (window.SC?.Widget) resolve(window.SC);
        else reject(new Error("SoundCloud player API could not load."));
      };
      if (!script) {
        script = document.createElement("script");
        script.src = "https://w.soundcloud.com/player/api.js";
        script.async = true;
      }
      script.addEventListener("load", onLoad, { once: true });
      script.addEventListener("error", () => reject(new Error("SoundCloud player API could not load.")), { once: true });
      if (!script.isConnected) document.body.appendChild(script);
    });
  }
  return soundCloudApiPromise;
}

function hostMatches(host: string, domain: string) {
  return host === domain || host.endsWith(`.${domain}`);
}

type SeekRequest = { seconds: number; id: number };

function getPlayerSource(rawUrl: string, autoPlay: boolean, seekRequest?: SeekRequest): PlayerSource {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { kind: "link", src: "", title: "Open listening link" };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { kind: "link", src: "", title: "Open listening link" };
  }

  const host = url.hostname.toLowerCase();
  if (hostMatches(host, "youtube.com") || host === "youtu.be" || hostMatches(host, "youtube-nocookie.com")) {
    const parts = url.pathname.split("/").filter(Boolean);
    const videoId = host === "youtu.be"
      ? parts[0]
      : url.searchParams.get("v") || (parts[0] === "embed" || parts[0] === "shorts" || parts[0] === "live" ? parts[1] : "");
    const playlistId = url.searchParams.get("list");
    if (playlistId) {
      const embedUrl = new URL(`https://www.youtube-nocookie.com/embed/${videoId ? encodeURIComponent(videoId) : "videoseries"}`);
      embedUrl.searchParams.set("list", playlistId);
      embedUrl.searchParams.set("playsinline", "1");
      if (autoPlay || seekRequest) embedUrl.searchParams.set("autoplay", "1");
      if (seekRequest) embedUrl.searchParams.set("start", String(seekRequest.seconds));
      return {
        kind: "iframe",
        src: embedUrl.toString(),
        title: "YouTube playlist player",
        height: 315,
        playerClass: "track-player-youtube",
        aspectRatio: "16 / 9",
      };
    }
    if (videoId) {
      const embedUrl = new URL(`https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}`);
      embedUrl.searchParams.set("playsinline", "1");
      if (autoPlay || seekRequest) embedUrl.searchParams.set("autoplay", "1");
      if (seekRequest) embedUrl.searchParams.set("start", String(seekRequest.seconds));
      return {
        kind: "iframe",
        src: embedUrl.toString(),
        title: "YouTube player",
        height: 315,
        playerClass: "track-player-youtube",
        aspectRatio: "16 / 9",
      };
    }
  }

  if (hostMatches(host, "spotify.com")) {
    const match = url.pathname.match(/\/(track|album|playlist|episode|show)\/([A-Za-z0-9]+)/);
    if (match) {
      const [, type, id] = match;
      const height = type === "album" || type === "playlist" ? 352 : 152;
      return {
        kind: "spotify",
        uri: `spotify:${type}:${id}`,
        height,
        startAt: seekRequest?.seconds,
      };
    }
  }

  if (hostMatches(host, "soundcloud.com")) {
    if (host === "w.soundcloud.com" && url.pathname === "/player/") {
      if (autoPlay || seekRequest) url.searchParams.set("auto_play", "true");
      return {
        kind: "iframe",
        src: url.toString(),
        title: "SoundCloud player",
        height: url.pathname.includes("/sets/") ? 450 : 166,
        playerClass: "track-player-soundcloud",
      };
    }
    const embedUrl = new URL("https://w.soundcloud.com/player/");
    embedUrl.searchParams.set("url", url.toString());
    embedUrl.searchParams.set("auto_play", autoPlay ? "true" : "false");
    embedUrl.searchParams.set("visual", "false");
    embedUrl.searchParams.set("show_comments", "false");
    embedUrl.searchParams.set("hide_related", "true");
    return {
      kind: "iframe",
      src: embedUrl.toString(),
      title: "SoundCloud player",
      height: url.pathname.includes("/sets/") ? 450 : 166,
      playerClass: "track-player-soundcloud",
    };
  }

  if (hostMatches(host, "mixcloud.com")) {
    const embedUrl = new URL("https://www.mixcloud.com/widget/iframe/");
    embedUrl.searchParams.set("hide_cover", "1");
    embedUrl.searchParams.set("feed", url.pathname);
    if (autoPlay) embedUrl.searchParams.set("autoplay", "1");
    return { kind: "iframe", src: embedUrl.toString(), title: "Mixcloud player", height: 180, playerClass: "track-player-mixcloud" };
  }

  if (hostMatches(host, "apple.com") && (host.includes("music.apple.com") || host.includes("podcasts.apple.com"))) {
    url.hostname = host.startsWith("embed.") ? host : `embed.${host}`;
    const video = url.pathname.includes("/music-video/");
    const compact = /\/(song|music-video|podcast)\//.test(url.pathname) || url.searchParams.has("i");
    return {
      kind: "iframe",
      src: url.toString(),
      title: "Apple Music player",
      height: video ? 315 : compact ? 175 : 450,
      playerClass: "track-player-apple-music",
      aspectRatio: video ? "16 / 9" : undefined,
    };
  }

  if (hostMatches(host, "tidal.com")) {
    if (host === "embed.tidal.com") {
      const collection = /\/(albums|playlists)\//.test(url.pathname);
      const video = /\/videos\//.test(url.pathname);
      return {
        kind: "iframe",
        src: url.toString(),
        title: "TIDAL player",
        height: collection ? 352 : video ? 315 : 166,
        playerClass: "track-player-tidal",
        aspectRatio: video ? "16 / 9" : undefined,
      };
    }
    const match = url.pathname.match(/\/(?:browse\/)?(track|album|playlist|video)s?\/([^/?]+)/);
    if (match) {
      const [, type, id] = match;
      return {
        kind: "iframe",
        src: `https://embed.tidal.com/${type}s/${encodeURIComponent(id)}`,
        title: "TIDAL player",
        height: type === "album" || type === "playlist" ? 352 : type === "video" ? 315 : 166,
        playerClass: "track-player-tidal",
        aspectRatio: type === "video" ? "16 / 9" : undefined,
      };
    }
  }

  if (hostMatches(host, "deezer.com")) {
    const match = url.pathname.match(/\/(track|album|playlist|podcast)s?\/([^/?]+)/);
    if (match) {
      const [, type, id] = match;
      return {
        kind: "iframe",
        src: `https://widget.deezer.com/widget/dark/${type}/${encodeURIComponent(id)}`,
        title: "Deezer player",
        height: type === "track" ? 90 : 300,
        playerClass: "track-player-deezer",
      };
    }
  }

  if (host.startsWith("music.amazon.")) {
    if (url.pathname.startsWith("/embed/")) {
      const collection = /\/(album|playlist)/i.test(url.pathname);
      return {
        kind: "iframe",
        src: url.toString(),
        title: "Amazon Music player",
        height: collection ? 380 : 250,
        playerClass: "track-player-amazon",
      };
    }
    const match = url.pathname.match(/\/(albums|tracks|playlists)\/([^/?]+)/);
    if (match) {
      const [, type, id] = match;
      const embedUrl = new URL(`https://music.amazon.com/embed/${encodeURIComponent(id)}`);
      embedUrl.searchParams.set("type", type);
      return {
        kind: "iframe",
        src: embedUrl.toString(),
        title: "Amazon Music player",
        height: type === "albums" || type === "playlists" ? 380 : 250,
        playerClass: "track-player-amazon",
      };
    }
  }

  if (/\.(mp3|m4a|mp4|ogg|oga|wav|aac|opus|flac)$/i.test(url.pathname)) {
    return { kind: "audio", src: url.toString(), title: "Audio player" };
  }

  return { kind: "link", src: url.toString(), title: "Open listening link" };
}

export function supportsTrackTimestampSeeking(rawUrl: string): boolean {
  const source = getPlayerSource(rawUrl, false);
  return source.kind === "audio" || source.kind === "spotify" || (
    source.kind === "iframe" &&
    (source.playerClass === "track-player-youtube" || source.playerClass === "track-player-soundcloud")
  );
}

export default function TrackPlayer({
  url,
  autoPlay = false,
  seekRequest,
  id,
  showElapsedTime = false,
}: {
  url: string;
  autoPlay?: boolean;
  seekRequest?: SeekRequest;
  id?: string;
  showElapsedTime?: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const soundCloudWidgetRef = useRef<SoundCloudWidget | null>(null);
  const soundCloudReadyRef = useRef(false);
  const latestSeekRequestRef = useRef(seekRequest);
  latestSeekRequestRef.current = seekRequest;
  const source = useMemo(() => getPlayerSource(url, autoPlay, seekRequest), [url, autoPlay, seekRequest?.id]);

  useEffect(() => {
    if (source.kind !== "audio" || !seekRequest || !audioRef.current) return;
    const audio = audioRef.current;
    const seekAndPlay = () => {
      audio.currentTime = seekRequest.seconds;
      void audio.play().catch(() => undefined);
    };
    if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
      seekAndPlay();
      return;
    }
    audio.addEventListener("loadedmetadata", seekAndPlay, { once: true });
    return () => audio.removeEventListener("loadedmetadata", seekAndPlay);
  }, [seekRequest?.id, source]);

  useEffect(() => {
    if (source.kind !== "iframe" || source.playerClass !== "track-player-soundcloud" || !iframeRef.current) return;
    const iframe = iframeRef.current;
    let cancelled = false;
    void loadSoundCloudApi()
      .then((api) => {
        if (cancelled) return;
        const widget = api.Widget(iframe);
        soundCloudWidgetRef.current = widget;
        const seekToLatestAppearance = () => {
          const request = latestSeekRequestRef.current;
          if (!request) return;
          widget.seekTo(request.seconds * 1000);
          widget.play();
        };
        widget.bind(api.Widget.Events.READY, () => {
          if (cancelled) return;
          soundCloudReadyRef.current = true;
          seekToLatestAppearance();
        });
        widget.getDuration((duration) => {
          if (cancelled || duration <= 0) return;
          soundCloudReadyRef.current = true;
          seekToLatestAppearance();
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      soundCloudReadyRef.current = false;
      soundCloudWidgetRef.current = null;
    };
  }, [url]);

  useEffect(() => {
    if (
      source.kind !== "iframe" ||
      source.playerClass !== "track-player-soundcloud" ||
      !seekRequest ||
      !soundCloudReadyRef.current ||
      !soundCloudWidgetRef.current
    ) return;
    soundCloudWidgetRef.current.seekTo(seekRequest.seconds * 1000);
    soundCloudWidgetRef.current.play();
  }, [seekRequest?.id, source]);

  if (source.kind === "audio") {
    return (
      <div className="track-player track-player-audio" id={id}>
        <audio ref={audioRef} controls autoPlay={autoPlay} preload="none" src={source.src}>
          Your browser does not support audio playback.
        </audio>
      </div>
    );
  }

  if (source.kind === "spotify") {
    return (
      <SpotifyEmbedPlayer
        key={seekRequest?.id}
        id={id}
        uri={source.uri}
        height={source.height}
        autoPlay={autoPlay}
        startAt={source.startAt}
        showElapsedTime={showElapsedTime}
      />
    );
  }

  if (source.kind === "iframe") {
    return (
      <div className={`track-player ${source.playerClass}${source.aspectRatio ? " track-player-video" : ""}`} id={id} key={source.playerClass === "track-player-soundcloud" ? undefined : seekRequest?.id}>
        <iframe
          ref={iframeRef}
          title={source.title}
          src={source.src}
          height={source.height}
          style={source.aspectRatio ? { aspectRatio: source.aspectRatio } : undefined}
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture; web-share"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    );
  }

  return (
    <div className="track-player track-player-unavailable">
      <span>This source does not provide an embeddable player.</span>
      {source.src && (
        <a className="button button-outline track-player-unavailable-link" href={source.src} target="_blank" rel="noreferrer">
          <ExternalLink size={14} /> Open track
        </a>
      )}
    </div>
  );
}
