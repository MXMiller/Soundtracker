import { ExternalLink, Pencil, Plus, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { TrackCard } from "../components/EntityCards";
import type { Soundtrack, SoundtrackAlbum, Track } from "../types";
import {
  getListeningLinkTitle,
  getListeningLinkMetadata,
  getSoundtrackAlbums,
  getSoundtrackPlaylistLinks,
  getTrackAlbumId,
  listeningLinkName,
  sortTracksByNumber,
} from "../utils";

interface TracksPageProps {
  soundtrack: Soundtrack;
  heading: { eyebrow: string; title: string; description: string };
  canEdit: boolean;
  onOpen: (item: Track) => void;
  onEdit: (item: Track) => void;
  onDelete: (id: string) => void;
  onAddTrack: () => void;
  onAddAlbum: (name: string, playlistUrl: string, order: number, composers: string[], description: string) => boolean;
  onEditAlbum: (id: string, name: string, playlistUrl: string, order: number, composers: string[], description: string) => boolean;
  onDeleteAlbum: (id: string, name: string) => void;
  onReorderAlbums: (orderedAlbumIds: string[]) => void;
  onReorder: (orderedTrackIds: string[], albumId: string, draggedTrackId: string) => void;
}

type TrackDropTarget = { albumId: string; trackId: string | null; position: "before" | "after" };
type AlbumDropTarget = { albumId: string; position: "before" | "after" };

export default function TracksPage({
  soundtrack,
  heading,
  canEdit,
  onOpen,
  onEdit,
  onDelete,
  onAddTrack,
  onAddAlbum,
  onEditAlbum,
  onDeleteAlbum,
  onReorderAlbums,
  onReorder,
}: TracksPageProps) {
  const [draggedTrackId, setDraggedTrackId] = useState<string | null>(null);
  const [draggedAlbumId, setDraggedAlbumId] = useState<string | null>(null);
  const [trackDropTarget, setTrackDropTarget] = useState<TrackDropTarget | null>(null);
  const [albumDropTarget, setAlbumDropTarget] = useState<AlbumDropTarget | null>(null);
  const [albumForm, setAlbumForm] = useState<{ id: string | null; name: string; playlistUrl: string; order: string; composers: string; description: string } | null>(null);
  const [albumMetadataPrompt, setAlbumMetadataPrompt] = useState<{ url: string; title: string; composers: string[] } | null>(null);
  const [loadingAlbumMetadata, setLoadingAlbumMetadata] = useState(false);
  const [linkTitles, setLinkTitles] = useState<Record<string, string>>({});
  const albums = getSoundtrackAlbums(soundtrack);
  const playlistLinks = getSoundtrackPlaylistLinks(soundtrack);
  const playlistLinksKey = playlistLinks.join("\n");

  useEffect(() => {
    let cancelled = false;
    void Promise.all(playlistLinks.map(async (url) => [url, await getListeningLinkTitle(url) || ""] as const))
      .then((entries) => {
        if (!cancelled) setLinkTitles(Object.fromEntries(entries.filter(([, title]) => title)));
      });
    return () => {
      cancelled = true;
    };
  }, [playlistLinksKey]);

  const trackAlbumId = (track: Track) => getTrackAlbumId(track, albums, playlistLinks);
  const albumTracks = new Map<string, Track[]>(albums.map((album): [string, Track[]] => [
    album.id,
    sortTracksByNumber(soundtrack.tracks.filter((track) => trackAlbumId(track) === album.id)),
  ]));
  const unassignedTracks = sortTracksByNumber(soundtrack.tracks.filter((track) => !albums.some((album) => album.id === trackAlbumId(track))));
  const groupTracks = (albumId: string) => albumId ? albumTracks.get(albumId) || [] : unassignedTracks;
  const albumTitle = (album: SoundtrackAlbum, index: number) => {
    const hasSavedName = soundtrack.albums?.some((savedAlbum) => savedAlbum.id === album.id);
    return album.playlistUrl && !hasSavedName
      ? linkTitles[album.playlistUrl] || (() => {
        const inferred = listeningLinkName(album.playlistUrl);
        return inferred === "Open listening link" ? `Album / playlist ${index + 1}` : inferred;
      })()
      : album.name;
  };

  function openAlbumEditor(album?: SoundtrackAlbum) {
    const currentIndex = album ? albums.findIndex((item) => item.id === album.id) : -1;
    setAlbumForm({
      id: album?.id || null,
      name: album ? albumTitle(album, currentIndex) : "",
      playlistUrl: album?.playlistUrl || "",
      order: String(currentIndex >= 0 ? currentIndex + 1 : albums.length + 1),
      composers: album?.composers?.join(", ") || "",
      description: album?.description || "",
    });
    setAlbumMetadataPrompt(null);
  }

  async function checkAlbumLinkMetadata(url: string) {
    const cleanUrl = url.trim();
    if (!cleanUrl || albumForm?.id || albumMetadataPrompt?.url === cleanUrl) return;
    setLoadingAlbumMetadata(true);
    const metadata = await getListeningLinkMetadata(cleanUrl);
    setLoadingAlbumMetadata(false);
    if (metadata && (metadata.title || metadata.composers.length)) {
      setAlbumMetadataPrompt({ url: cleanUrl, title: metadata.title, composers: metadata.composers });
    }
  }

  function applyAlbumMetadata() {
    if (!albumForm || !albumMetadataPrompt || albumForm.playlistUrl.trim() !== albumMetadataPrompt.url) return;
    setAlbumForm((current) => current ? {
      ...current,
      name: albumMetadataPrompt.title || current.name,
      composers: albumMetadataPrompt.composers.join(", ") || current.composers,
    } : current);
    setAlbumMetadataPrompt(null);
  }

  function saveAlbumForm(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!albumForm?.name.trim()) return;
    const parsedOrder = Number(albumForm.order);
    const order = Number.isFinite(parsedOrder) && parsedOrder > 0 ? Math.floor(parsedOrder) : albums.length + 1;
    const saved = albumForm.id
      ? onEditAlbum(albumForm.id, albumForm.name, albumForm.playlistUrl, order, albumForm.composers.split(",").map((name) => name.trim()).filter(Boolean), albumForm.description.trim())
      : onAddAlbum(albumForm.name, albumForm.playlistUrl, order, albumForm.composers.split(",").map((name) => name.trim()).filter(Boolean), albumForm.description.trim());
    if (saved) setAlbumForm(null);
  }

  function positionFromPointer(event: React.DragEvent<HTMLElement>): "before" | "after" {
    const bounds = event.currentTarget.getBoundingClientRect();
    return event.clientY >= bounds.top + bounds.height / 2 ? "after" : "before";
  }

  function finishTrackDrop(event: React.DragEvent<HTMLElement>, albumId: string, trackId: string | null, position: "before" | "after") {
    event.preventDefault();
    event.stopPropagation();
    const sourceId = event.dataTransfer.getData("text/plain") || draggedTrackId;
    if (!sourceId) return;
    const destinationTracks = groupTracks(albumId).filter((track) => track.id !== sourceId);
    let targetIndex = trackId ? destinationTracks.findIndex((track) => track.id === trackId) : destinationTracks.length;
    if (targetIndex < 0) return;
    if (trackId && position === "after") targetIndex += 1;
    const draggedTrack = soundtrack.tracks.find((track) => track.id === sourceId);
    if (!draggedTrack) return;
    destinationTracks.splice(targetIndex, 0, draggedTrack);
    onReorder(destinationTracks.map((track) => track.id), albumId, sourceId);
    setDraggedTrackId(null);
    setTrackDropTarget(null);
  }

  function finishAlbumDrop(event: React.DragEvent<HTMLElement>, albumId: string, position: "before" | "after") {
    event.preventDefault();
    event.stopPropagation();
    const sourceId = event.dataTransfer.getData("text/plain") || draggedAlbumId;
    if (!sourceId || sourceId === albumId) return;
    const withoutSource = albums.filter((album) => album.id !== sourceId);
    const targetIndex = withoutSource.findIndex((album) => album.id === albumId);
    if (targetIndex < 0) return;
    const draggedAlbum = albums.find((album) => album.id === sourceId);
    if (!draggedAlbum) return;
    withoutSource.splice(targetIndex + (position === "after" ? 1 : 0), 0, draggedAlbum);
    onReorderAlbums(withoutSource.map((album) => album.id));
    setDraggedAlbumId(null);
    setAlbumDropTarget(null);
  }

  return (
    <div className="tracklist-album-groups">
      <div className="section-heading tracklist-heading">
        <div>
          <div className="eyebrow muted-eyebrow">{heading.eyebrow}</div>
          <h2>{heading.title}</h2>
          <p>{heading.description}</p>
        </div>
        {canEdit && (
          <div className="tracklist-create-actions">
          <button className="button button-primary" type="button" onClick={onAddTrack}>
            <Plus size={15} /> Add track
          </button>
          <button className="button button-primary" type="button" onClick={() => openAlbumEditor()}>
            <Plus size={15} /> Add album
          </button>
          </div>
        )}
      </div>

      {albums.map((album, albumIndex) => {
        const tracks = groupTracks(album.id);
        return (
          <section className="tracklist-album-group" key={album.id}>
            <header
              className={`tracklist-album-heading${draggedAlbumId === album.id ? " is-album-dragging" : ""}${albumDropTarget?.albumId === album.id && draggedAlbumId !== album.id ? " is-drop-target" : ""}`}
              draggable={canEdit}
              onDragStart={(event) => {
                if (!canEdit) return;
                setDraggedAlbumId(album.id);
                setAlbumDropTarget(null);
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", album.id);
              }}
              onDragOver={(event) => {
                if (!canEdit || !draggedAlbumId || draggedAlbumId === album.id) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setAlbumDropTarget({ albumId: album.id, position: positionFromPointer(event) });
              }}
              onDrop={(event) => {
                if (canEdit && draggedAlbumId) finishAlbumDrop(event, album.id, positionFromPointer(event));
              }}
              onDragEnd={() => {
                setDraggedAlbumId(null);
                setAlbumDropTarget(null);
              }}
            >
              <div className="tracklist-album-heading-copy">
                <div className="tracklist-album-heading-main">
                  <h3>{albumTitle(album, albumIndex)}</h3>
                  {album.description?.trim() && <p className="tracklist-album-description">{album.description}</p>}
                </div>
                {album.playlistUrl && (
                  <a
                    className="button button-outline tracklist-album-link"
                    href={album.playlistUrl}
                    target="_blank"
                    rel="noreferrer"
                    title="Open album or playlist in a new tab"
                    draggable={false}
                    onDragStart={(event) => event.stopPropagation()}
                  >
                    <ExternalLink size={14} /> Open album / playlist
                  </a>
                )}
              </div>
              {canEdit && (
                <div className="tracklist-album-actions">
                  <button
                    className="icon-button"
                    type="button"
                    aria-label={`Edit ${albumTitle(album, albumIndex)}`}
                    title="Edit album"
                    draggable={false}
                    onClick={() => openAlbumEditor(album)}
                    onDragStart={(event) => event.stopPropagation()}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    className="icon-button"
                    type="button"
                    aria-label={`Delete ${albumTitle(album, albumIndex)}`}
                    title="Delete album"
                    draggable={false}
                    onClick={() => onDeleteAlbum(album.id, albumTitle(album, albumIndex))}
                    onDragStart={(event) => event.stopPropagation()}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              )}
            </header>
            {tracks.length ? tracks.map((item) => (
              <TrackCard
                key={item.id}
                item={item}
                active={soundtrack}
                canEdit={canEdit}
                onOpen={() => onOpen(item)}
                onEdit={() => onEdit(item)}
                onDelete={() => onDelete(item.id)}
                onDragStart={(event) => {
                  setDraggedTrackId(item.id);
                  setTrackDropTarget(null);
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", item.id);
                }}
                onDragOver={(event) => {
                  if (!canEdit || !draggedTrackId) return;
                  event.preventDefault();
                  event.stopPropagation();
                  event.dataTransfer.dropEffect = "move";
                  setTrackDropTarget({ albumId: album.id, trackId: item.id, position: positionFromPointer(event) });
                }}
                onDrop={(event) => finishTrackDrop(event, album.id, item.id, positionFromPointer(event))}
                onDragEnd={() => {
                  setDraggedTrackId(null);
                  setTrackDropTarget(null);
                }}
                isDragging={draggedTrackId === item.id}
                dropPosition={trackDropTarget?.albumId === album.id && trackDropTarget.trackId === item.id && draggedTrackId !== item.id ? trackDropTarget.position : undefined}
              />
            )) : (
              <p className="tracklist-album-empty">No tracks in this album or playlist yet.</p>
            )}
            <div
              className={`tracklist-album-drop-end${draggedTrackId && trackDropTarget?.albumId === album.id && trackDropTarget.trackId === null ? " is-drop-target" : ""}`}
              onDragOver={(event) => {
                if (!canEdit || !draggedTrackId) return;
                event.preventDefault();
                event.stopPropagation();
                setTrackDropTarget({ albumId: album.id, trackId: null, position: "after" });
              }}
              onDrop={(event) => finishTrackDrop(event, album.id, null, "after")}
            >
              {draggedTrackId && trackDropTarget?.albumId === album.id && trackDropTarget.trackId === null
                ? "Drop here to move the track to the end"
                : ""}
            </div>
          </section>
        );
      })}

      {(unassignedTracks.length > 0 || albums.length === 0) && (
        <section className="tracklist-album-group" key="unassigned">
          <header className="tracklist-album-heading"><h3>{albums.length ? "Unassigned tracks" : "Tracks"}</h3></header>
          {unassignedTracks.map((item) => (
            <TrackCard
              key={item.id}
              item={item}
              active={soundtrack}
              canEdit={canEdit}
              onOpen={() => onOpen(item)}
              onEdit={() => onEdit(item)}
              onDelete={() => onDelete(item.id)}
              onDragStart={(event) => {
                setDraggedTrackId(item.id);
                setTrackDropTarget(null);
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", item.id);
              }}
              onDragOver={(event) => {
                if (!canEdit || !draggedTrackId) return;
                event.preventDefault();
                event.stopPropagation();
                setTrackDropTarget({ albumId: "", trackId: item.id, position: positionFromPointer(event) });
              }}
              onDrop={(event) => finishTrackDrop(event, "", item.id, positionFromPointer(event))}
              onDragEnd={() => {
                setDraggedTrackId(null);
                setTrackDropTarget(null);
              }}
              isDragging={draggedTrackId === item.id}
              dropPosition={trackDropTarget?.albumId === "" && trackDropTarget.trackId === item.id && draggedTrackId !== item.id ? trackDropTarget.position : undefined}
            />
          ))}
          {!unassignedTracks.length && <p className="tracklist-album-empty">No tracks added yet.</p>}
          <div
            className={`tracklist-album-drop-end${draggedTrackId && trackDropTarget?.albumId === "" && trackDropTarget.trackId === null ? " is-drop-target" : ""}`}
            onDragOver={(event) => {
              if (!canEdit || !draggedTrackId) return;
              event.preventDefault();
              event.stopPropagation();
              setTrackDropTarget({ albumId: "", trackId: null, position: "after" });
            }}
            onDrop={(event) => finishTrackDrop(event, "", null, "after")}
          >
            {draggedTrackId && trackDropTarget?.albumId === "" && trackDropTarget.trackId === null
              ? "Drop here to move the track to the end"
              : ""}
          </div>
        </section>
      )}
      {albumForm && (
        <div className="modal-backdrop" onClick={() => setAlbumForm(null)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="album-editor-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-head">
              <div>
                <div className="eyebrow muted-eyebrow">SOUNDTRACK ALBUM</div>
                <h2 id="album-editor-title">{albumForm.id ? "Edit album" : "New album"}</h2>
              </div>
              <button className="icon-button" type="button" onClick={() => setAlbumForm(null)} aria-label="Close">
                <X size={20} />
              </button>
            </div>
            <form className="modal-form" onSubmit={saveAlbumForm}>
              <label className="field">
                <span>Album name *</span>
                <input
                  autoFocus
                  value={albumForm.name}
                  onChange={(event) => setAlbumForm((current) => current ? { ...current, name: event.target.value } : current)}
                  placeholder="e.g. Original soundtrack"
                  required
                />
              </label>
              <label className="field">
                <span>Listening link</span>
                <input
                  type="url"
                  value={albumForm.playlistUrl}
                  onChange={(event) => {
                    setAlbumMetadataPrompt(null);
                    setAlbumForm((current) => current ? { ...current, playlistUrl: event.target.value } : current);
                  }}
                  onBlur={(event) => void checkAlbumLinkMetadata(event.target.value)}
                  placeholder="Link to an album or playlist (optional)"
                />
              </label>
              {!albumForm.id && (loadingAlbumMetadata || albumMetadataPrompt) && (
                <div className="link-import-prompt">
                  {loadingAlbumMetadata ? <p>Checking this link for album details…</p> : (
                    <>
                      <p>Import the album name and composer(s) from this link?</p>
                      <div className="link-import-actions">
                        <button className="button button-primary" type="button" onClick={applyAlbumMetadata}>Import details</button>
                        <button className="button button-ghost" type="button" onClick={() => setAlbumMetadataPrompt(null)}>Keep current details</button>
                      </div>
                    </>
                  )}
                </div>
              )}
              <label className="field">
                <span>Composer(s)</span>
                <input
                  value={albumForm.composers}
                  onChange={(event) => setAlbumForm((current) => current ? { ...current, composers: event.target.value } : current)}
                  placeholder="Separate names with commas"
                />
              </label>
              <label className="field">
                <span>Description</span>
                <textarea
                  value={albumForm.description}
                  onChange={(event) => setAlbumForm((current) => current ? { ...current, description: event.target.value } : current)}
                  placeholder="A short description of this album or playlist (optional)"
                  rows={3}
                />
              </label>
              <label className="field album-editor-order">
                <span>Order in tracklist</span>
                <input
                  type="number"
                  min={1}
                  max={albumForm.id ? albums.length : albums.length + 1}
                  step={1}
                  value={albumForm.order}
                  onChange={(event) => setAlbumForm((current) => current ? { ...current, order: event.target.value } : current)}
                />
              </label>
              <div className="modal-footer">
                <button className="button button-ghost" type="button" onClick={() => setAlbumForm(null)}>Cancel</button>
                <button className="button button-primary" type="submit" disabled={!albumForm.name.trim()}>
                  {albumForm.id ? "Save album" : "Create album"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
