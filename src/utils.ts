import { currentUser, initialSoundtracks } from "./data";
import { BookOpen, Lightbulb, MapPin, UserRound, type LucideIcon } from "lucide-react";
import type {
  Leitmotif,
  BoardPositions,
  SoundtrackAlbum,
  Soundtrack,
  StoryType,
  Track,
  TrackMotif,
  TrackMotifAppearance,
} from "./types";

export function placeImportedTracksOnBoard(
  soundtrack: Pick<Soundtrack, "storyItems" | "leitmotifs" | "tracks" | "boardPositions">,
  importedTracks: Track[],
): BoardPositions {
  const positions = { ...(soundtrack.boardPositions || {}) };
  if (!importedTracks.length || !Object.keys(positions).length) return positions;

  const existingPoints = [
    ...soundtrack.storyItems.map((item) => positions[`story:${item.id}`]),
    ...soundtrack.leitmotifs.map((item) => positions[`motif:${item.id}`]),
    ...soundtrack.tracks.map((item) => positions[`track:${item.id}`]),
  ].filter((point): point is { x: number; y: number } => Boolean(point));
  if (!existingPoints.length) return positions;

  const nodeWidth = 320;
  const nodeHeight = 120;
  const centers = existingPoints.map((point) => ({
    x: point.x + nodeWidth / 2,
    y: point.y + nodeHeight / 2,
  }));
  const center = centers.reduce(
    (total, point) => ({ x: total.x + point.x / centers.length, y: total.y + point.y / centers.length }),
    { x: 0, y: 0 },
  );
  const outerRadius = Math.max(
    260,
    ...centers.map((point) => Math.hypot(point.x - center.x, point.y - center.y) + nodeWidth * 0.7),
  );
  const radius = Math.max(outerRadius, importedTracks.length * (nodeWidth + 100) / (2 * Math.PI));
  importedTracks.forEach((track, index) => {
    const angle = -Math.PI / 2 + 2 * Math.PI * index / importedTracks.length;
    positions[`track:${track.id}`] = {
      x: center.x + radius * Math.cos(angle) - nodeWidth / 2,
      y: center.y + radius * Math.sin(angle) - nodeHeight / 2,
    };
  });
  return positions;
}

export const STORE_KEY = "soundtracker-local-v1";

export function getStoryItemIcon(type: StoryType): LucideIcon {
  if (type === "Character") return UserRound;
  if (type === "Setting") return MapPin;
  if (type === "Theme") return Lightbulb;
  return BookOpen;
}

export function listeningLinkName(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    const queryName = url.searchParams.get("title") || url.searchParams.get("name");
    if (queryName?.trim()) return queryName.trim();

    const fileName = decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() || "");
    if (/\.(mp3|m4a|mp4|ogg|oga|wav|aac|opus|flac)$/i.test(fileName)) {
      return fileName
        .replace(/\.(mp3|m4a|mp4|ogg|oga|wav|aac|opus|flac)$/i, "")
        .replace(/[-_]+/g, " ");
    }

    const host = url.hostname.toLowerCase();
    if (
      host === "soundcloud.com" || host.endsWith(".soundcloud.com") ||
      host === "mixcloud.com" || host.endsWith(".mixcloud.com")
    ) {
      const slug = fileName.replace(/[-_]+/g, " ").trim();
      if (slug && !/^[a-z0-9]{11,}$/i.test(slug.replace(/\s/g, ""))) return slug;
    }
  } catch {
    // Keep the generic label for invalid or unsupported URLs.
  }
  return "Open listening link";
}

export function getListeningLinkTitle(rawUrl: string): Promise<string | null> {
  const cached = listeningLinkTitleCache.get(rawUrl);
  if (cached) return cached;
  const request = fetchListeningLinkTitle(rawUrl);
  listeningLinkTitleCache.set(rawUrl, request);
  return request;
}

export interface ListeningLinkMetadata {
  title: string;
  composers: string[];
  imageUrl?: string;
  album?: { name: string; url: string; composers: string[]; trackNumber?: number };
}

const listeningLinkMetadataCache = new Map<string, Promise<ListeningLinkMetadata | null>>();

export function getListeningLinkMetadata(rawUrl: string): Promise<ListeningLinkMetadata | null> {
  const cached = listeningLinkMetadataCache.get(rawUrl);
  if (cached) return cached;
  const request = fetchListeningLinkMetadata(rawUrl);
  listeningLinkMetadataCache.set(rawUrl, request);
  return request;
}

async function getYoutubeArtworkUrl(thumbnailUrl: string): Promise<string> {
  try {
    const thumbnail = new URL(thumbnailUrl);
    const videoId = thumbnail.pathname.match(/\/vi(?:_webp)?\/([\w-]{11})\//)?.[1];
    if (!videoId || !/(^|\.)ytimg\.com$/i.test(thumbnail.hostname)) return thumbnailUrl;
    const highResolution = `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;
    const widescreen = `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
    // The oEmbed thumbnail is often a 4:3 image with black bars baked in.
    // Prefer a widescreen image before cropping it into the square artwork frame.
    return await new Promise<string>((resolve) => {
      const image = new Image();
      image.onload = () => resolve(image.naturalWidth >= 640 ? highResolution : widescreen);
      image.onerror = () => resolve(widescreen);
      image.src = highResolution;
    });
  } catch {
    return thumbnailUrl;
  }
}

async function fetchListeningLinkMetadata(rawUrl: string): Promise<ListeningLinkMetadata | null> {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.toLowerCase();
    if (host.includes("music.apple.com")) {
      const appleId = url.searchParams.get("i") || url.pathname.match(/\/(?:album|song)\/[^/]+\/(\d+)/)?.[1];
      if (!appleId) return null;
      const endpoint = new URL("https://itunes.apple.com/lookup");
      endpoint.searchParams.set("id", appleId);
      const response = await fetch(endpoint);
      if (!response.ok) return null;
      const data = await response.json() as { results?: Array<{ trackName?: string; collectionName?: string; artistName?: string; collectionViewUrl?: string; trackNumber?: number; artworkUrl100?: string; artworkUrl600?: string }> };
      const item = data.results?.[0];
      const title = item?.trackName || item?.collectionName || "";
      const artist = item?.artistName?.trim() || "";
      return title || artist || item?.artworkUrl600 || item?.artworkUrl100
        ? {
            title,
            composers: artist ? [artist] : [],
            imageUrl: item?.artworkUrl600 || item?.artworkUrl100,
            ...(item?.trackName && item.collectionName && item.collectionViewUrl ? {
              album: {
                name: item.collectionName,
                url: item.collectionViewUrl,
                composers: artist ? [artist] : [],
                trackNumber: item.trackNumber,
              },
            } : {}),
          }
        : null;
    }
    let endpoint: URL | null = null;
    if (host === "open.spotify.com" || host === "spotify.link") endpoint = new URL("https://open.spotify.com/oembed");
    else if (host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtu.be") endpoint = new URL("https://www.youtube.com/oembed");
    else if (host === "soundcloud.com" || host.endsWith(".soundcloud.com")) endpoint = new URL("https://soundcloud.com/oembed");
    else if (host === "mixcloud.com" || host.endsWith(".mixcloud.com")) endpoint = new URL("https://www.mixcloud.com/oembed/");
    if (!endpoint) return null;
    endpoint.searchParams.set("url", url.toString());
    endpoint.searchParams.set("format", "json");
    const response = await fetch(endpoint);
    if (!response.ok) return null;
    const metadata = await response.json() as { title?: unknown; author_name?: unknown; thumbnail_url?: unknown };
    const title = typeof metadata.title === "string" ? metadata.title.trim() : "";
    const author = typeof metadata.author_name === "string" ? metadata.author_name.trim() : "";
    let imageUrl = typeof metadata.thumbnail_url === "string" ? metadata.thumbnail_url : undefined;
    if (imageUrl && (host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtu.be")) {
      imageUrl = await getYoutubeArtworkUrl(imageUrl);
    }
    if (!title && !author && !imageUrl) return null;
    return { title, composers: author ? [author] : [], imageUrl };
  } catch {
    return null;
  }
}

export function getTrackPlaylistUrl(track: Track, playlistLinks: string[]): string {
  return track.playlistUrl !== undefined
    ? track.playlistUrl
    : playlistLinks.length === 1
      ? playlistLinks[0]
      : "";
}

export function getSoundtrackPlaylistLinks(soundtrack: Soundtrack): string[] {
  const savedLinks = (soundtrack.playlistLinks || []).filter(Boolean);
  const legacyLinks = savedLinks.length ? savedLinks : soundtrack.listeningUrl ? [soundtrack.listeningUrl] : [];
  return Array.from(new Set([
    ...legacyLinks,
    ...(soundtrack.albums || []).map((album) => album.playlistUrl || "").filter(Boolean),
  ]));
}

export function getSoundtrackAlbums(soundtrack: Soundtrack): SoundtrackAlbum[] {
  const links = getSoundtrackPlaylistLinks(soundtrack);
  const linkedAlbums = links.map((playlistUrl, index) => {
    const savedAlbum = (soundtrack.albums || []).find((album) => album.playlistUrl === playlistUrl);
    const inferredName = listeningLinkName(playlistUrl);
    return {
      id: savedAlbum?.id || playlistUrl,
      name: savedAlbum?.name || (inferredName === "Open listening link" ? `Album / playlist ${index + 1}` : inferredName),
      playlistUrl,
      composers: savedAlbum?.composers || [],
      description: savedAlbum?.description || "",
    };
  });
  const emptyAlbums = (soundtrack.albums || []).filter((album) => !album.playlistUrl);
  const albums = [...linkedAlbums, ...emptyAlbums];
  const order = new Map<string, number>((soundtrack.albumOrder || []).map((id, index): [string, number] => [id, index]));
  return albums.sort((first, second) =>
    (order.get(first.id) ?? Number.MAX_SAFE_INTEGER) - (order.get(second.id) ?? Number.MAX_SAFE_INTEGER),
  );
}

export function getTrackAlbumId(track: Track, albums: SoundtrackAlbum[], playlistLinks: string[]): string {
  if (track.albumId !== undefined && (track.albumId === "" || albums.some((album) => album.id === track.albumId))) {
    return track.albumId;
  }
  const playlistUrl = getTrackPlaylistUrl(track, playlistLinks);
  return albums.find((album) => album.playlistUrl && album.playlistUrl === playlistUrl)?.id || "";
}

export function sortTracksByNumber(tracks: Track[]): Track[] {
  return [...tracks].sort((first, second) => {
    if (first.trackNumber === null) return second.trackNumber === null ? 0 : 1;
    if (second.trackNumber === null) return -1;
    return first.trackNumber - second.trackNumber;
  });
}

export function getChronologicalTracks(soundtrack: Soundtrack): Track[] {
  const albums = getSoundtrackAlbums(soundtrack);
  const playlistLinks = getSoundtrackPlaylistLinks(soundtrack);
  const albumOrder = new Map(albums.map((album, index) => [album.id, index]));
  const fallback = [...soundtrack.tracks].sort((first, second) => {
    const firstAlbum = albumOrder.get(getTrackAlbumId(first, albums, playlistLinks)) ?? albums.length;
    const secondAlbum = albumOrder.get(getTrackAlbumId(second, albums, playlistLinks)) ?? albums.length;
    if (firstAlbum !== secondAlbum) return firstAlbum - secondAlbum;
    return (first.trackNumber ?? Number.MAX_SAFE_INTEGER) - (second.trackNumber ?? Number.MAX_SAFE_INTEGER);
  });
  const fallbackOrder = new Map(fallback.map((track, index) => [track.id, index]));
  const savedOrder = new Map((soundtrack.trackOrder || []).map((id, index) => [id, index]));
  return [...soundtrack.tracks].sort((first, second) => {
    const firstIndex = savedOrder.get(first.id);
    const secondIndex = savedOrder.get(second.id);
    if (firstIndex !== undefined || secondIndex !== undefined) {
      if (firstIndex === undefined) return 1;
      if (secondIndex === undefined) return -1;
      if (firstIndex !== secondIndex) return firstIndex - secondIndex;
    }
    return (fallbackOrder.get(first.id) ?? 0) - (fallbackOrder.get(second.id) ?? 0);
  });
}

export function renumberTracksByPlaylist(tracks: Track[], playlistLinks: string[]): Track[] {
  const groups = new Map<string, Track[]>();
  for (const track of tracks) {
    const trackPlaylistUrl = getTrackPlaylistUrl(track, playlistLinks);
    const playlistUrl = trackPlaylistUrl && !playlistLinks.includes(trackPlaylistUrl)
      ? ""
      : trackPlaylistUrl;
    const group = groups.get(playlistUrl) || [];
    group.push(track);
    groups.set(playlistUrl, group);
  }
  const orderedKeys = [
    ...playlistLinks.filter((url, index) => playlistLinks.indexOf(url) === index),
    ...(groups.has("") ? [""] : []),
  ];
  return [...groups.keys()]
    .sort((first, second) => {
      const firstIndex = orderedKeys.indexOf(first);
      const secondIndex = orderedKeys.indexOf(second);
      return (firstIndex < 0 ? orderedKeys.length : firstIndex) - (secondIndex < 0 ? orderedKeys.length : secondIndex);
    })
    .flatMap((playlistUrl) => sortTracksByNumber(groups.get(playlistUrl) || [])
      .map((track, index) => ({ ...track, playlistUrl, trackNumber: index + 1 })));
}

export function renumberTracksByAlbum(tracks: Track[], albums: SoundtrackAlbum[], playlistLinks: string[]): Track[] {
  const groups = new Map<string, Track[]>();
  for (const track of tracks) {
    const albumId = getTrackAlbumId(track, albums, playlistLinks);
    const group = groups.get(albumId) || [];
    group.push(track);
    groups.set(albumId, group);
  }
  const orderedAlbumIds = [...albums.map((album) => album.id), ...(groups.has("") ? [""] : [])];
  return [...groups.keys()]
    .sort((first, second) => {
      const firstIndex = orderedAlbumIds.indexOf(first);
      const secondIndex = orderedAlbumIds.indexOf(second);
      return (firstIndex < 0 ? orderedAlbumIds.length : firstIndex) -
        (secondIndex < 0 ? orderedAlbumIds.length : secondIndex);
    })
    .flatMap((albumId) => sortTracksByNumber(groups.get(albumId) || [])
      .map((track, index) => {
        const album = albums.find((item) => item.id === albumId);
        return {
          ...track,
          albumId,
          playlistUrl: album?.playlistUrl || "",
          trackNumber: index + 1,
        };
      }));
}

const listeningLinkTitleCache = new Map<string, Promise<string | null>>();

async function fetchListeningLinkTitle(rawUrl: string): Promise<string | null> {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.toLowerCase();
    let endpoint: URL | null = null;
    if (host === "open.spotify.com" || host === "spotify.link") {
      endpoint = new URL("https://open.spotify.com/oembed");
    } else if (host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtu.be") {
      endpoint = new URL("https://www.youtube.com/oembed");
    } else if (host === "soundcloud.com" || host.endsWith(".soundcloud.com")) {
      endpoint = new URL("https://soundcloud.com/oembed");
    } else if (host === "mixcloud.com" || host.endsWith(".mixcloud.com")) {
      endpoint = new URL("https://www.mixcloud.com/oembed/");
    }
    if (!endpoint) return null;
    endpoint.searchParams.set("url", url.toString());
    endpoint.searchParams.set("format", "json");
    const response = await fetch(endpoint);
    if (!response.ok) return null;
    const metadata = await response.json() as { title?: unknown };
    return typeof metadata.title === "string" && metadata.title.trim()
      ? metadata.title.trim()
      : null;
  } catch {
    return null;
  }
}

function colorLuminance(color: string): number {
  const hex = color.trim().replace(/^#/, "");
  if (!/^(?:[\da-f]{3}|[\da-f]{6})$/i.test(hex)) return 0.18;
  const expanded = hex.length === 3 ? [...hex].map((part) => part + part).join("") : hex;
  const [red, green, blue] = [0, 2, 4].map((offset) => {
    const channel = parseInt(expanded.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrastingInk(color: string): string {
  return colorLuminance(color) > 0.7 ? "#111111" : "#ffffff";
}

export function contrastingStaffLine(color: string): string {
  return colorLuminance(color) > 0.82 ? "#111111" : "#ffffff";
}

export function profileInitials(username: string): string {
  const words = username.trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) {
    return `${Array.from(words[0])[0]}${Array.from(words[words.length - 1])[0]}`.toUpperCase();
  }
  return Array.from(words[0] || "").slice(0, 2).join("").toUpperCase();
}

export function normalizeStoryItemTypes(soundtrack: Soundtrack): Soundtrack {
  return {
    ...soundtrack,
    storyItems: soundtrack.storyItems.map((item) => ({
      ...item,
      type: (item.type as string) === "Idea" ? "Theme" : item.type as StoryType,
    })),
    leitmotifs: soundtrack.leitmotifs.map((item) => {
      const legacyItem = item as Leitmotif & { notationUrl?: string };
      const { notationUrl, ...currentItem } = legacyItem;
      return {
        ...currentItem,
        musicalKey: item.musicalKey || "",
        instruments: item.instruments || [],
        sheetMusicUrl: item.sheetMusicUrl || notationUrl || "",
        midiUrl: item.midiUrl || "",
      };
    }),
    tracks: soundtrack.tracks.map((track) => ({
      ...track,
      musicalKey: track.musicalKey || "",
      relatedTrackIds: track.relatedTrackIds || [],
    })),
  };
}

export function getTrackMotifAppearances(
  connection: TrackMotif,
): TrackMotifAppearance[] {
  if (connection.appearances) return connection.appearances;
  if (!connection.appearanceInTrack && !connection.appearanceInStory) return [];
  return [
    {
      id: `legacy-${connection.leitmotifId}`,
      appearanceInTrack: connection.appearanceInTrack || "",
      appearanceInStory: connection.appearanceInStory || "",
    },
  ];
}

export const niceDate = (value: string) =>
  new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));

export function loadData(): Soundtrack[] {
  try {
    const saved = localStorage.getItem(STORE_KEY);
    return (saved ? JSON.parse(saved) as Soundtrack[] : initialSoundtracks)
      .map(normalizeStoryItemTypes);
  } catch {
    return initialSoundtracks.map(normalizeStoryItemTypes);
  }
}

export function exportMarkdown(soundtrack: Soundtrack) {
  const display = [
    `# ${soundtrack.name}`,
    `**Composer(s):** ${soundtrack.composers.join(", ") || "—"}`,
    `**Visibility:** ${soundtrack.visibility}`,
    "",
    soundtrack.description || "",
    "",
    "## Story items",
    ...(soundtrack.storyItems.length
      ? soundtrack.storyItems.map(
          (item) =>
            `### ${item.name} · ${item.type}\n\n${item.description || ""}`,
        )
      : ["_No story items yet._"]),
    "",
    "## Leitmotifs",
    ...(soundtrack.leitmotifs.length
      ? soundtrack.leitmotifs.map(
          (item) => `### ${item.name}\n\n${item.description || ""}`,
        )
      : ["_No leitmotifs yet._"]),
    "",
    "## Tracklist",
    ...(soundtrack.tracks.length
      ? soundtrack.tracks.map(
          (item) =>
            `### ${item.trackNumber ? `${item.trackNumber}. ` : ""}${item.name}\n\n${item.description || ""}`,
        )
      : ["_No tracks yet._"]),
  ].join("\n");
  const content = `${display}\n\n<!-- soundtracker-data-v1\n${JSON.stringify(soundtrack, null, 2)}\n-->\n`;
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${soundtrack.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "soundtrack"}.md`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function parseMarkdown(text: string): Soundtrack {
  const match = text.match(/<!--\s*soundtracker-data-v1\s*([\s\S]*?)\s*-->/);
  if (!match) {
    throw new Error(
      "This file does not contain Soundtracker import data. Export a soundtrack from Soundtracker and try again.",
    );
  }
  const parsed = JSON.parse(match[1]) as Soundtrack;
  if (
    !parsed.name ||
    !Array.isArray(parsed.storyItems) ||
    !Array.isArray(parsed.leitmotifs) ||
    !Array.isArray(parsed.tracks)
  ) {
    throw new Error(
      "The soundtrack data is incomplete or has an unsupported format.",
    );
  }
  const now = new Date().toISOString();
  return {
    ...normalizeStoryItemTypes(parsed),
    id: `st-${Math.random().toString(36).slice(2, 9)}`,
    ownerId: currentUser.id,
    ownerName: currentUser.name,
    visibility: "private",
    collaborators: {},
    createdAt: now,
    updatedAt: now,
  };
}
