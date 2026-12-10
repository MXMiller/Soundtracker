import { useEffect, useMemo, useRef } from "react";

type PlayerSource =
  | { kind: "iframe"; src: string; title: string; height: number; playerClass: string; aspectRatio?: string }
  | { kind: "spotify"; uri: string; height: number }
  | { kind: "audio"; src: string; title: string }
  | { kind: "link"; src: string; title: string };

type SpotifyEmbedController = { play: () => void; destroy: () => void };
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
        document.body.appendChild(script);
      }
      script.addEventListener("error", () => reject(new Error("Spotify player API could not load.")), { once: true });
    });
  }
  return spotifyApiPromise;
}

function SpotifyAutoPlayer({ uri, height }: { uri: string; height: number }) {
  const containerRef = useRef<HTMLDivElement>(null);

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
            void embedController.play();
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
  }, [height, uri]);

  return <div className="track-player track-player-spotify" ref={containerRef} />;
}

function hostMatches(host: string, domain: string) {
  return host === domain || host.endsWith(`.${domain}`);
}

function getPlayerSource(rawUrl: string, autoPlay: boolean): PlayerSource {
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
      const embedUrl = new URL("https://www.youtube-nocookie.com/embed/videoseries");
      embedUrl.searchParams.set("list", playlistId);
      embedUrl.searchParams.set("playsinline", "1");
      if (autoPlay) embedUrl.searchParams.set("autoplay", "1");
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
      if (autoPlay) embedUrl.searchParams.set("autoplay", "1");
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
      };
    }
  }

  if (hostMatches(host, "soundcloud.com")) {
    if (host === "w.soundcloud.com" && url.pathname === "/player/") {
      if (autoPlay) url.searchParams.set("auto_play", "true");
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

export default function TrackPlayer({
  url,
  autoPlay = false,
}: {
  url: string;
  autoPlay?: boolean;
}) {
  const source = useMemo(() => getPlayerSource(url, autoPlay), [url, autoPlay]);

  if (source.kind === "audio") {
    return (
      <div className="track-player track-player-audio">
        <audio controls autoPlay={autoPlay} preload="none" src={source.src}>
          Your browser does not support audio playback.
        </audio>
      </div>
    );
  }

  if (source.kind === "spotify") {
    if (autoPlay) return <SpotifyAutoPlayer uri={source.uri} height={source.height} />;
    return (
      <div className="track-player">
        <iframe
          title="Spotify player"
          src={`https://open.spotify.com/embed/${source.uri.replace("spotify:", "").replace(":", "/")}`}
          height={source.height}
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture; web-share"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    );
  }

  if (source.kind === "iframe") {
    return (
      <div className={`track-player ${source.playerClass}${source.aspectRatio ? " track-player-video" : ""}`}>
        <iframe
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
      {source.src && <a href={source.src} target="_blank" rel="noreferrer">Open listening link</a>}
    </div>
  );
}
