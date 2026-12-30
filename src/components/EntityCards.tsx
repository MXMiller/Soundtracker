import {
  ArrowRight,
  AudioLines,
  BookOpen,
  Heart,
  Music2,
  Pencil,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { CSSProperties } from "react";
import type {
  Leitmotif,
  Soundtrack,
  SoundtrackEntity,
  StoryItem,
  Track,
  ViewPage,
} from "../types";
import { contrastingInk, contrastingStaffLine, getSoundtrackAlbums, getStoryItemIcon, niceDate } from "../utils";
import { Fragment } from "react";
import { MidiBannerPreview } from "./MidiVisualizer";
import TrackPlayer from "./TrackPlayer";
import { useLinkArtwork } from "./useLinkArtwork";
type Entity = SoundtrackEntity;
type Page = ViewPage;

function firstDescriptionLine(description: string): string {
  return description.split(/\r?\n/, 1)[0].trim();
}

export function PageSearch({
  page,
  query,
  onChange,
}: {
  page: Page;
  query: string;
  onChange: (value: string) => void;
}) {
  const placeholder =
    page === "explore"
      ? "Search public soundtracks…"
      : page === "favorites"
        ? "Search favorites…"
        : page === "shared"
          ? "Search shared soundtracks…"
          : "Search your library…";
  return (
    <label className="page-search">
      <Search size={15} />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={query}
        onChange={(event) => onChange(event.target.value)}
      />
      {query && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
        >
          <X size={14} />
        </button>
      )}
    </label>
  );
}

export function SoundtrackCard({
  item,
  isMine,
  isFavorite,
  onOpen,
  onFavorite,
  onOpenProfile,
  canReorder = false,
  isDragging,
  isDropTarget,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: {
  item: Soundtrack;
  isMine: boolean;
  isFavorite: boolean;
  onOpen: () => void;
  onFavorite: () => void;
  onOpenProfile?: (ownerId: string) => void;
  canReorder?: boolean;
  isDragging?: boolean;
  isDropTarget?: boolean;
  onDragStart?: (event: React.DragEvent<HTMLElement>) => void;
  onDragOver?: (event: React.DragEvent<HTMLElement>) => void;
  onDrop?: (event: React.DragEvent<HTMLElement>) => void;
  onDragEnd?: () => void;
}) {
  const bannerColor = item.nameColor || "#292929";
  const firstAlbum = getSoundtrackAlbums(item)[0];
  const artwork = useLinkArtwork(firstAlbum?.playlistUrl);
  const descriptionPreview = firstDescriptionLine(item.description);
  return (
    <article
      className={`soundtrack-card${isDragging ? " is-dragging" : ""}${isDropTarget ? " is-drop-target" : ""}`}
      draggable={canReorder}
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      title={canReorder ? "Drag to reorder your soundtracks" : undefined}
    >
      <button
        className="card-cover music-staff-banner"
        style={{
          "--staff-background": bannerColor,
          "--staff-line": contrastingInk(bannerColor),
        } as CSSProperties}
      >
        {artwork && <img className="link-artwork-image" src={artwork} alt={`${firstAlbum?.name || item.name} cover art`} />}
      </button>
      <div className="card-main">
        <div className="card-topline">
          <span className={`visibility-pill ${item.visibility}`}>
            <i />
            {item.visibility}
          </span>
          <button
            className={`icon-button tiny-heart ${isFavorite ? "is-favorite" : ""}`}
            onClick={(event) => {
              event.stopPropagation();
              onFavorite();
            }}
            aria-label="Toggle favorite"
          >
            <Heart size={16} fill={isFavorite ? "currentColor" : "none"} />
          </button>
        </div>
        <button
          className="card-name"
          style={{ color: item.nameColor }}
          onClick={(event) => {
            event.stopPropagation();
            onOpen();
          }}
        >
          {item.name}
        </button>
        <div className="card-byline">
          {item.composers.length
            ? `Written by: ${item.composers.join(", ")}`
            : "Composer not listed"}
          {!isMine && (
            <>
              <span>·</span> Shared by <button className="inline-profile-link" onClick={(event) => {
                event.stopPropagation();
                onOpenProfile?.(item.ownerId);
              }}>{item.ownerName}</button>
            </>
          )}
        </div>
        <p className="card-description">{descriptionPreview}</p>
        <div className="soundtrack-tags">
          {[...(item.genreTags || []).map((tag) => `Genre: ${tag}`), ...(item.mediumTags || []).map((tag) => `Medium: ${tag}`), ...(item.moodTags || []).map((tag) => `Mood: ${tag}`), ...(item.tags || []).map((tag) => `#${tag}`)].slice(0, 5).map((tag) => <span key={tag}>{tag}</span>)}
        </div>
        <div className="card-bottom">
          <span>
            <AudioLines size={14} style={{ color: bannerColor }} />
            {item.tracks.length} tracks
          </span>
          <span>
            <Music2 size={14} style={{ color: bannerColor }} />
            {item.leitmotifs.length} leitmotifs
          </span>
          <span>
            <BookOpen size={14} style={{ color: bannerColor }} />
            {item.storyItems.length} story items
          </span>
          <span className="card-updated">{niceDate(item.updatedAt)}</span>
        </div>
      </div>
    </article>
  );
}

export function StoryCard({
  item,
  active,
  canEdit,
  onOpen,
  onEdit,
  onDelete,
  canReorder = false,
  isDragging,
  isDropTarget,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: {
  item: StoryItem;
  active: Soundtrack;
  canEdit: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
  canReorder?: boolean;
  isDragging?: boolean;
  isDropTarget?: boolean;
  onDragStart?: (event: React.DragEvent<HTMLElement>) => void;
  onDragOver?: (event: React.DragEvent<HTMLElement>) => void;
  onDrop?: (event: React.DragEvent<HTMLElement>) => void;
  onDragEnd?: () => void;
}) {
  const descriptionPreview = firstDescriptionLine(item.description);
  return (
    <article
      className={`entity-card${isDragging ? " is-dragging" : ""}${isDropTarget ? " is-drop-target" : ""}`}
      style={{ "--entity-hover-color": item.nameColor || "#292929" } as CSSProperties}
      onClick={onOpen}
      draggable={canReorder}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      title={canReorder ? "Drag to reorder story items" : undefined}
    >
      <div
        className="entity-art music-staff-banner"
        style={{
          "--staff-background": item.nameColor || "#292929",
          "--staff-line": contrastingStaffLine(item.nameColor || "#292929"),
        } as CSSProperties}
      />
      <div className="entity-body">
        <div className="entity-card-top">
          <span className="type-label">{item.type}</span>
          {canEdit && (
            <EntityMenu itemType="story item" customColor={item.nameColor || active.nameColor} onEdit={onEdit} onDelete={onDelete} />
          )}
        </div>
        <button
          className="entity-name"
          style={{ color: item.nameColor }}
          onClick={(event) => {
            event.stopPropagation();
            onOpen();
          }}
        >
          {item.name}
        </button>
        <p className="entity-card-description">{descriptionPreview}</p>
        <div className="entity-tags">
          {item.musicalKey && (
            <span>
              <Music2 size={12} />
              {item.musicalKey}
            </span>
          )}
          {item.motifIds.slice(0, 2).map((id) => {
            const motif = active.leitmotifs.find((m) => m.id === id);
            return <span key={id} style={{ color: motif?.nameColor }}>
              <Music2 size={12} />
              {motif?.name || "Leitmotif"}
            </span>;
          })}
          {item.instruments.slice(0, 1).map((inst) => (
            <span key={inst}>{inst}</span>
          ))}
        </div>
        <button
          className="view-details"
          onClick={(event) => {
            event.stopPropagation();
            onOpen();
          }}
        >
          View {item.type.toLowerCase()} <ArrowRight size={14} />
        </button>
      </div>
    </article>
  );
}

export function MotifCard({
  item,
  active,
  canEdit,
  onOpen,
  onEdit,
  onDelete,
  canReorder = false,
  isDragging,
  isDropTarget,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: {
  item: Leitmotif;
  active: Soundtrack;
  canEdit: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
  canReorder?: boolean;
  isDragging?: boolean;
  isDropTarget?: boolean;
  onDragStart?: (event: React.DragEvent<HTMLElement>) => void;
  onDragOver?: (event: React.DragEvent<HTMLElement>) => void;
  onDrop?: (event: React.DragEvent<HTMLElement>) => void;
  onDragEnd?: () => void;
}) {
  const descriptionPreview = firstDescriptionLine(item.description);
  return (
    <article
      className={`entity-card motif-card${isDragging ? " is-dragging" : ""}${isDropTarget ? " is-drop-target" : ""}`}
      style={{ "--entity-hover-color": item.nameColor || "#292929" } as CSSProperties}
      onClick={onOpen}
      draggable={canReorder}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      title={canReorder ? "Drag to reorder leitmotifs" : undefined}
    >
      <div
        className={`motif-visual music-staff-banner${item.midiUrl ? " has-midi-preview" : ""}`}
        style={{
          "--staff-line": item.nameColor || "#292929",
        } as CSSProperties}
      >
        {item.midiUrl && (
          <MidiBannerPreview
            url={item.midiUrl}
            noteColor={item.nameColor}
            barCount={item.midiBarCount || 4}
            beatsPerBar={item.midiTimeNumerator || 4}
          />
        )}
      </div>
      <div className="entity-body">
        <div className="entity-card-top">
          <span className="type-label motif-label">LEITMOTIF</span>
          {canEdit && (
            <EntityMenu itemType="leitmotif" customColor={item.nameColor || active.nameColor} onEdit={onEdit} onDelete={onDelete} />
          )}
        </div>
        <button
          className="entity-name"
          style={{ color: item.nameColor }}
          onClick={(event) => {
            event.stopPropagation();
            onOpen();
          }}
        >
          {item.name}
        </button>
        <p className="entity-card-description">{descriptionPreview}</p>
        <div className="entity-tags">
          {item.musicalKey && (
            <span>
              <Music2 size={12} />
              {item.musicalKey}
            </span>
          )}
          {item.instruments?.slice(0, 1).map((instrument) => (
            <span key={instrument}>{instrument}</span>
          ))}
          {item.storyItemIds.slice(0, 2).map((id) => {
            const story = active.storyItems.find((s) => s.id === id);
            const StoryIcon = story ? getStoryItemIcon(story.type) : BookOpen;
            return <span key={id} style={{ color: story?.nameColor }}>
              <StoryIcon size={12} />
              {story?.name || "Story item"}
            </span>;
          })}
          {item.derivedFromIds.slice(0, 2).map((id) => {
            const motif = active.leitmotifs.find((entry) => entry.id === id);
            return <span key={`from-${id}`} style={{ color: motif?.nameColor }} title={`References ${motif?.name || "Leitmotif"}`}>
              <Music2 size={12} />
              {motif?.name || "Leitmotif"}
            </span>;
          })}
          {active.leitmotifs
            .filter((motif) => motif.derivedFromIds.includes(item.id))
            .slice(0, 2)
            .map((motif) => (
              <span key={`derived-${motif.id}`} style={{ color: motif.nameColor }} title={`Referenced by ${motif.name}`}>
                <Music2 size={12} />
                {motif.name}
              </span>
            ))}
        </div>
        <button
          className="view-details"
          onClick={(event) => {
            event.stopPropagation();
            onOpen();
          }}
        >
          View leitmotif <ArrowRight size={14} />
        </button>
      </div>
    </article>
  );
}

export function TrackCard({
  item,
  active,
  playerOpen,
  onTogglePlayer,
  chronologicalNumber,
  canEdit,
  onOpen,
  onEdit,
  onDelete,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  isDragging,
  isDropTarget,
  dropPosition,
}: {
  item: Track;
  active: Soundtrack;
  playerOpen: boolean;
  onTogglePlayer: () => void;
  chronologicalNumber?: number;
  canEdit: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onDragStart?: (event: React.DragEvent<HTMLElement>) => void;
  onDragOver?: (event: React.DragEvent<HTMLElement>) => void;
  onDrop?: (event: React.DragEvent<HTMLElement>) => void;
  onDragEnd?: () => void;
  isDragging?: boolean;
  isDropTarget?: boolean;
  dropPosition?: "before" | "after";
}) {
  const descriptionPreview = firstDescriptionLine(item.description);
  const listeningUrl = item.listeningUrl?.trim() || "";
  const features = item.motifAppearances
    .map((appearance) =>
      active.leitmotifs.find((motif) => motif.id === appearance.leitmotifId),
    )
    .filter((motif): motif is Leitmotif => Boolean(motif));

  return (
    <article
      className={`track-row${isDragging ? " is-dragging" : ""}${isDropTarget ? " is-drop-target" : ""}${dropPosition ? ` is-insertion-${dropPosition}` : ""}${playerOpen ? " has-track-player" : ""}`}
      onClick={onOpen}
      draggable={canEdit && !playerOpen}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
    >
      <div className="track-number" title={canEdit ? "Drag this track to reorder" : undefined}>
        {chronologicalNumber !== undefined
          ? String(chronologicalNumber).padStart(2, "0")
          : item.trackNumber ? String(item.trackNumber).padStart(2, "0") : "—"}
      </div>
      <button
        className={`track-play${playerOpen ? " is-open" : ""}`}
        style={{ "--track-play-color": item.nameColor || active.nameColor || "#292929" } as CSSProperties}
        type="button"
        disabled={!listeningUrl}
        aria-label={playerOpen ? `Hide player for ${item.name}` : `Show player for ${item.name}`}
        aria-expanded={playerOpen}
        title={listeningUrl ? (playerOpen ? "Hide embedded player" : "Show embedded player") : "No listening link"}
        onClick={(event) => {
          event.stopPropagation();
          if (listeningUrl) onTogglePlayer();
        }}
      >
        <AudioLines size={18} />
      </button>
      <div className="track-info">
        <button
          className="track-title"
          style={{ color: item.nameColor }}
          onClick={(event) => {
            event.stopPropagation();
            onOpen();
          }}
        >
          {item.name}
        </button>
        <div className="track-composers">
          {item.composers.join(", ") || "Composer not listed"}
        </div>
      </div>
      <div className="track-description-column">
        {descriptionPreview}
      </div>
      <div className="track-features">
        <small>leitmotifs</small>
        {(features.length > 0 || item.musicalKey) && (
          <div className="track-feature-content">
            {features.length > 0 && <span className="track-feature-names">
              {features.map((motif, index) => (
                <Fragment key={motif.id}>
                  <span style={{ color: motif.nameColor }}>{motif.name}</span>
                  {index < features.length - 1 ? ", " : ""}
                </Fragment>
              ))}
            </span>}
            {item.musicalKey && (
              <span className="track-key-signature">
                <Music2 size={12} /> {item.musicalKey}
              </span>
            )}
          </div>
        )}
      </div>
      {canEdit && (
        <div className="track-row-actions">
          <EntityMenu itemType="track" customColor={item.nameColor || active.nameColor} onEdit={onEdit} onDelete={onDelete} />
        </div>
      )}
      {playerOpen && listeningUrl && (
        <div className="track-row-player" onClick={(event) => event.stopPropagation()}>
          <TrackPlayer url={listeningUrl} autoPlay />
        </div>
      )}
    </article>
  );
}

export function EntityMenu({
  itemType,
  customColor,
  onEdit,
  onDelete,
}: {
  itemType: "story item" | "leitmotif" | "track";
  customColor?: string;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      className="entity-menu"
      style={{ "--edit-icon-color": customColor } as CSSProperties}
      onClick={(event) => event.stopPropagation()}
    >
      <button className="icon-button edit-icon-button" aria-label={`Edit ${itemType}`} title={`Edit ${itemType}`} onClick={onEdit}>
        <Pencil className="action-edit-icon" size={15} />
      </button>
      <button className="icon-button delete-icon-button" aria-label={`Delete ${itemType}`} title={`Delete ${itemType}`} onClick={onDelete}>
        <Trash2 size={15} />
      </button>
    </div>
  );
}

export function InfoBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="info-block">
      <small>{label}</small>
      <p>{value}</p>
    </div>
  );
}

export function RelatedBlock({
  title,
  empty,
  rows,
  icon,
  getIcon,
  onClick,
}: {
  title: string;
  empty: string;
  rows: Entity[];
  icon: React.ReactNode;
  getIcon?: (entity: Entity) => React.ReactNode;
  onClick: (entity: Entity) => void;
}) {
  return (
    <div className="related-block">
      <h4>{title}</h4>
      {rows.length ? (
        <div className="related-pills">
          {rows.map((row) => (
            <button
              key={row.id}
              onClick={() => onClick(row)}
              style={{
                color: row.nameColor || "#292929",
                "--related-item-color": row.nameColor || "#292929",
                "--related-item-color-dark": row.nameColor || "#f0f0ec",
              } as CSSProperties}
            >
              {getIcon?.(row) ?? icon}
              {row.name}
              <ArrowRight
                className="related-navigation-arrow"
                size={13}
                style={{ color: row.nameColor, "--related-arrow-color": row.nameColor } as CSSProperties}
              />
            </button>
          ))}
        </div>
      ) : (
        <span className="detail-empty">{empty}</span>
      )}
    </div>
  );
}
