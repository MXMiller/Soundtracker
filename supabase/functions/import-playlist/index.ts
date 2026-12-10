// Keep this Edge Function's Deno globals typed when the app's TypeScript
// project opens the file without loading Deno's language-server definitions.
export {};
declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Response | Promise<Response>): void;
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

type ImportedTrack = { name: string; composers: string[]; listeningUrl: string; trackNumber: number };
type ImportedAlbum = { name: string; playlistUrl: string; composers: string[] };

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function spotifyId(url: URL) {
  if (!url.hostname.endsWith("spotify.com")) return null;
  const match = url.pathname.match(/^\/(playlist|album)\/([A-Za-z0-9]+)/);
  return match ? { kind: match[1], id: match[2] } : null;
}

function spotifyTrackId(url: URL) {
  if (url.hostname !== "open.spotify.com") return null;
  return url.pathname.match(/^\/track\/([A-Za-z0-9]+)/)?.[1] || null;
}

function youtubePlaylistId(url: URL) {
  if (url.hostname !== "youtube.com" && url.hostname !== "www.youtube.com" && url.hostname !== "music.youtube.com") return null;
  return url.searchParams.get("list");
}

function appleAlbumId(url: URL) {
  if (!url.hostname.endsWith("apple.com") || !url.hostname.includes("music.apple.com")) return null;
  const match = url.pathname.match(/\/album\/[^/]+\/(\d+)/);
  return match?.[1] || null;
}

function appleSongId(url: URL) {
  if (!url.hostname.includes("music.apple.com")) return null;
  return url.searchParams.get("i") || url.pathname.match(/\/song\/[^/]+\/(\d+)/)?.[1] || null;
}

async function getSpotifyToken() {
  const clientId = Deno.env.get("SPOTIFY_CLIENT_ID");
  const clientSecret = Deno.env.get("SPOTIFY_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    throw new Error("Spotify track import is not configured yet. Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET to the Supabase function secrets.");
  }
  const tokenResponse = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const tokenData = await tokenResponse.json();
  if (!tokenResponse.ok) throw new Error("Spotify could not authorize the track import.");
  return tokenData.access_token as string;
}

async function importSpotify(url: URL): Promise<ImportedTrack[]> {
  const target = spotifyId(url);
  if (!target) throw new Error("Use a Spotify album or playlist link to import its tracks.");
  const token = await getSpotifyToken();
  const tracks: ImportedTrack[] = [];
  let next = target.kind === "playlist"
    ? `https://api.spotify.com/v1/playlists/${target.id}/items?limit=100`
    : `https://api.spotify.com/v1/albums/${target.id}/tracks?limit=50`;

  while (next) {
    const response = await fetch(next, { headers: { Authorization: `Bearer ${token}` } });
    const data = await response.json();
    if (!response.ok) throw new Error("Spotify could not read that album or playlist. Check that it is public and available.");
    const items = Array.isArray(data.items) ? data.items : [];
    for (const [itemIndex, entry] of items.entries()) {
      const track = target.kind === "playlist" ? (entry.item || entry.track) : entry;
      if (!track?.name || track.is_local || (track.type && track.type !== "track")) continue;
      tracks.push({
        name: track.name,
        composers: Array.isArray(track.artists) ? track.artists.map((artist: { name: string }) => artist.name).filter(Boolean) : [],
        listeningUrl: track.external_urls?.spotify || `https://open.spotify.com/track/${track.id}`,
        trackNumber: (Number(data.offset) || 0) + itemIndex + 1,
      });
    }
    next = typeof data.next === "string" ? data.next : "";
  }
  return tracks;
}

async function importSpotifyTrack(url: URL): Promise<{ track: ImportedTrack; album: ImportedAlbum }> {
  const trackId = spotifyTrackId(url);
  if (!trackId) throw new Error("Use a Spotify track link to import a track.");
  const token = await getSpotifyToken();
  const response = await fetch(`https://api.spotify.com/v1/tracks/${encodeURIComponent(trackId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const track = await response.json();
  if (!response.ok || !track?.name) throw new Error("Spotify could not read that track.");
  const composers = Array.isArray(track.artists)
    ? track.artists.map((artist: { name?: string }) => artist.name).filter(Boolean)
    : [];
  const sourceAlbum = track.album;
  const albumUrl = sourceAlbum?.external_urls?.spotify || (sourceAlbum?.id ? `https://open.spotify.com/album/${sourceAlbum.id}` : "");
  return {
    track: {
      name: track.name,
      composers,
      listeningUrl: track.external_urls?.spotify || url.toString(),
      trackNumber: Number(track.track_number) || 1,
    },
    album: {
      name: sourceAlbum?.name || "Single track",
      playlistUrl: albumUrl,
      composers,
    },
  };
}

async function importYouTube(url: URL): Promise<ImportedTrack[]> {
  const playlistId = youtubePlaylistId(url);
  if (!playlistId) throw new Error("Use a YouTube playlist link that contains a list ID to import its videos.");
  const apiKey = Deno.env.get("YOUTUBE_DATA_API_KEY");
  if (!apiKey) throw new Error("YouTube track import is not configured yet. Add YOUTUBE_DATA_API_KEY to the Supabase function secrets.");
  const tracks: ImportedTrack[] = [];
  let pageToken = "";
  do {
    const endpoint = new URL("https://www.googleapis.com/youtube/v3/playlistItems");
    endpoint.searchParams.set("part", "snippet,contentDetails");
    endpoint.searchParams.set("playlistId", playlistId);
    endpoint.searchParams.set("maxResults", "50");
    endpoint.searchParams.set("key", apiKey);
    if (pageToken) endpoint.searchParams.set("pageToken", pageToken);
    const response = await fetch(endpoint);
    const data = await response.json();
    if (!response.ok) throw new Error("YouTube could not read that playlist. Check that it is public and available.");
    for (const item of data.items || []) {
      const snippet = item.snippet;
      const videoId = item.contentDetails?.videoId || snippet?.resourceId?.videoId;
      if (!snippet?.title || !videoId || snippet.title === "Deleted video" || snippet.title === "Private video") continue;
      tracks.push({
        name: snippet.title,
        composers: snippet.videoOwnerChannelTitle ? [snippet.videoOwnerChannelTitle] : [],
        listeningUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
        trackNumber: Number.isInteger(snippet.position) ? snippet.position + 1 : tracks.length + 1,
      });
    }
    pageToken = typeof data.nextPageToken === "string" ? data.nextPageToken : "";
  } while (pageToken);
  return tracks;
}

async function importAppleAlbum(url: URL): Promise<ImportedTrack[]> {
  const albumId = appleAlbumId(url);
  if (!albumId) throw new Error("Use an Apple Music album link to import its tracks. Apple Music playlists are not supported for import yet.");
  const endpoint = new URL("https://itunes.apple.com/lookup");
  endpoint.searchParams.set("id", albumId);
  endpoint.searchParams.set("entity", "song");
  const response = await fetch(endpoint);
  const data = await response.json();
  if (!response.ok || !Array.isArray(data.results)) throw new Error("Apple Music could not read that album.");
  return data.results
    .filter((item: { wrapperType?: string; trackName?: string }) => item.wrapperType === "track" && item.trackName)
    .map((item: { trackName: string; artistName?: string; trackViewUrl?: string; trackNumber?: number }, index: number) => ({
      name: item.trackName,
      composers: item.artistName ? [item.artistName] : [],
      listeningUrl: item.trackViewUrl || url.toString(),
      trackNumber: Number(item.trackNumber) || index + 1,
    }));
}

async function importAppleTrack(url: URL): Promise<{ track: ImportedTrack; album: ImportedAlbum }> {
  const trackId = appleSongId(url);
  if (!trackId) throw new Error("Use an Apple Music song link to import a track.");
  const endpoint = new URL("https://itunes.apple.com/lookup");
  endpoint.searchParams.set("id", trackId);
  const response = await fetch(endpoint);
  const data = await response.json();
  if (!response.ok || !Array.isArray(data.results)) throw new Error("Apple Music could not read that track.");
  const track = data.results.find((item: { wrapperType?: string; trackName?: string }) => item.wrapperType === "track" && item.trackName);
  if (!track) throw new Error("Apple Music could not find that song.");
  const composers = track.artistName ? [track.artistName] : [];
  return {
    track: {
      name: track.trackName,
      composers,
      listeningUrl: track.trackViewUrl || url.toString(),
      trackNumber: Number(track.trackNumber) || 1,
    },
    album: {
      name: track.collectionName || track.trackName,
      playlistUrl: track.collectionViewUrl || (track.collectionId ? `https://music.apple.com/album/${track.collectionId}` : ""),
      composers,
    },
  };
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return respond(405, { error: "Method not allowed." });
  try {
    const { url: rawUrl, mode } = await request.json();
    const url = new URL(String(rawUrl || ""));
    if (url.protocol !== "https:") return respond(400, { error: "Playlist and album links must use HTTPS." });
    if (mode === "track") {
      if (spotifyTrackId(url)) return respond(200, await importSpotifyTrack(url));
      if (appleSongId(url)) return respond(200, await importAppleTrack(url));
      return respond(400, { error: "Track metadata import supports Spotify track links and Apple Music song links." });
    }
    const tracks = spotifyId(url)
      ? await importSpotify(url)
      : youtubePlaylistId(url)
        ? await importYouTube(url)
        : appleAlbumId(url)
          ? await importAppleAlbum(url)
          : null;
    if (!tracks) {
      return respond(400, { error: "Track import currently supports Spotify albums and playlists, YouTube playlists, and Apple Music albums." });
    }
    return respond(200, { tracks });
  } catch (cause) {
    return respond(400, { error: cause instanceof Error ? cause.message : "Could not import tracks from that link." });
  }
});
