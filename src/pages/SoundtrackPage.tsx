import {
  ArrowLeft,
  AudioLines,
  BookOpen,
  CalendarDays,
  Clock3,
  Copy,
  FileDown,
  Flag,
  Heart,
  Music2,
  Pencil,
  Workflow,
  Plus,
  Share2,
  Trash2,
} from "lucide-react";
import { useState, type CSSProperties } from "react";
import { useLinkArtwork } from "../components/useLinkArtwork";
import type { BoardNodeKind, BoardPositions, Soundtrack, SoundtrackEntity, SoundtrackSection } from "../types";
import { contrastingInk, getSoundtrackAlbums, niceDate, exportMarkdown } from "../utils";
import StoryItemsPage from "./StoryItemsPage";
import LeitmotifsPage from "./LeitmotifsPage";
import TracksPage from "./TracksPage";
import WhiteboardPage from "./WhiteboardPage";
import SoundtrackDiscussion from "../components/SoundtrackDiscussion";
import SoundtrackActivity from "../components/SoundtrackActivity";
import type { UserProfile } from "../types/supabase";

interface SoundtrackPageProps {
  soundtrack: Soundtrack;
  offlineMode: boolean;
  section: SoundtrackSection;
  canEdit: boolean;
  canDelete: boolean;
  canManageAccess: boolean;
  isFavorite: boolean;
  onBack: () => void;
  backLabel: string;
  onToggleFavorite: () => void;
  onEditSoundtrack: () => void;
  onCopyLink: () => void;
  onShare: () => void;
  onDeleteSoundtrack: () => void;
  onChangeSection: (section: SoundtrackSection) => void;
  onOpenEntity: (entity: SoundtrackEntity, orderedTrackIds?: string[], orderMode?: "albums" | "chronological") => void;
  onEditEntity: (section: SoundtrackSection, entity: SoundtrackEntity) => void;
  onDeleteEntity: (section: SoundtrackSection, id: string) => void;
  onAddEntity: (section: SoundtrackSection) => void;
  canImportPlaylistTracks: boolean;
  onAddAlbum: (name: string, playlistUrl: string, order: number, composers: string[], description: string, importTracks?: boolean, textEdited?: boolean) => boolean | Promise<boolean>;
  onEditAlbum: (id: string, name: string, playlistUrl: string, order: number, composers: string[], description: string, textEdited?: boolean) => boolean;
  onDeleteAlbum: (id: string, name: string) => void;
  onReorderAlbums: (orderedAlbumIds: string[]) => void;
  onOpenProfile: (userId: string) => void;
  onReorderTracks: (orderedTrackIds: string[], albumId: string, draggedTrackId: string) => void;
  onReorderChronologicalTracks: (orderedTrackIds: string[]) => void;
  onReorderStoryItems: (orderedStoryItemIds: string[]) => void;
  onReorderLeitmotifs: (orderedLeitmotifIds: string[]) => void;
  onAssociateBoardNodes: (source: { id: string; kind: BoardNodeKind }, target: { id: string; kind: BoardNodeKind }) => boolean;
  onSaveBoardPositions: (positions: BoardPositions) => void;
  onSetBoardEdgeLabel: (edgeKey: string, label: string) => void;
  currentUserId: string;
  signedIn: boolean;
  profiles: UserProfile[];
  onSignIn: () => void;
  onNotify: (message: string) => void;
  onReport: (targetType: "user" | "soundtrack" | "comment", targetId: string) => void;
}

const sectionHeading: Record<
  SoundtrackSection,
  { eyebrow: string; title: string; description: string; addLabel: string }
> = {
  story: {
    eyebrow: "THE WORLD BEHIND THE MUSIC",
    title: "Story & characters",
    description:
      "Explore the people, places, and ideas that give this music meaning.",
    addLabel: "story item",
  },
  motifs: {
    eyebrow: "RECURRING MUSICAL IDEAS",
    title: "Leitmotifs",
    description: "Themes that transform, return, and connect the story.",
    addLabel: "leitmotif",
  },
  tracks: {
    eyebrow: "THE SOUNDTRACK, TRACK BY TRACK",
    title: "Tracklist",
    description: "Follow each track and discover the themes woven through it.",
    addLabel: "track",
  },
  board: {
    eyebrow: "SOUNDTRACK RELATIONSHIP MAP",
    title: "Whiteboard",
    description: "Arrange the soundtrack's items and map how they connect.",
    addLabel: "item",
  },
  activity: {
    eyebrow: "SOUNDTRACK HISTORY",
    title: "Recent contributions",
    description: "See who added or changed items in this soundtrack.",
    addLabel: "item",
  },
};

export default function SoundtrackPage({
  soundtrack,
  offlineMode,
  section,
  canEdit,
  canDelete,
  canManageAccess,
  isFavorite,
  onBack,
  backLabel,
  onToggleFavorite,
  onEditSoundtrack,
  onCopyLink,
  onShare,
  onDeleteSoundtrack,
  onChangeSection,
  onOpenEntity,
  onEditEntity,
  onDeleteEntity,
  onAddEntity,
  canImportPlaylistTracks,
  onAddAlbum,
  onEditAlbum,
  onDeleteAlbum,
  onReorderAlbums,
  onOpenProfile,
  onReorderTracks,
  onReorderChronologicalTracks,
  onReorderStoryItems,
  onReorderLeitmotifs,
  onAssociateBoardNodes,
  onSaveBoardPositions,
  onSetBoardEdgeLabel,
  currentUserId,
  signedIn,
  profiles,
  onSignIn,
  onNotify,
  onReport,
}: SoundtrackPageProps) {
  const [trackSearches, setTrackSearches] = useState<Record<string, string>>({});
  const [tracklistViews, setTracklistViews] = useState<Record<string, "albums" | "chronological">>({});
  const heading = sectionHeading[section];
  const firstAlbum = getSoundtrackAlbums(soundtrack)[0];
  const soundtrackArtwork = useLinkArtwork(firstAlbum?.playlistUrl);
  const playlistLinks = (soundtrack.playlistLinks || []).filter(Boolean);
  if (!playlistLinks.length && soundtrack.listeningUrl) playlistLinks.push(soundtrack.listeningUrl);

  return (
    <div className="content soundtrack-page">
      <button className="back-link" onClick={onBack}>
        <ArrowLeft size={15} /> Back to {backLabel}
      </button>

      <section
        className="soundtrack-hero"
        style={{ borderLeftColor: soundtrack.nameColor || "#292929" }}
      >
        <div
          className={`hero-art${soundtrackArtwork ? " has-cover-art" : ""}`}
          style={{
            "--staff-background": soundtrack.nameColor || "#292929",
            "--staff-line": contrastingInk(soundtrack.nameColor || "#292929"),
          } as CSSProperties}
        >
          {soundtrackArtwork && <img className="link-artwork-image" src={soundtrackArtwork} alt={`${firstAlbum?.name || soundtrack.name} cover art`} />}
          <div className="orb orb-one" />
          <div className="orb orb-two" />
          <div className="hero-lines" />
        </div>
        <div className={`hero-info${!soundtrack.description.trim() && playlistLinks.length ? " no-description-with-listening-link" : ""}${!soundtrack.description.trim() && !playlistLinks.length ? " no-description-no-listening-link" : ""}`}>
          <div className="eyebrow">
            <span className={`visibility-dot ${soundtrack.visibility}`} />
            {soundtrack.visibility} soundtrack{" "}
            <span className="separator">·</span> by <button className="inline-profile-link" onClick={() => onOpenProfile(soundtrack.ownerId)}>{soundtrack.ownerName}</button>
          </div>
          <h1 style={{ color: soundtrack.nameColor }}>{soundtrack.name}</h1>
          <div className="hero-composers">
            {soundtrack.composers.length
              ? `By ${soundtrack.composers.join(", ")}`
              : "Composer not listed"}
          </div>
          {soundtrack.description.trim() && <p>{soundtrack.description}</p>}
          <div className="hero-meta">
            {soundtrack.createdAt && !Number.isNaN(Date.parse(soundtrack.createdAt)) && (
              <span><CalendarDays size={14} /> Created on {niceDate(soundtrack.createdAt)}</span>
            )}
            <span>
              <Clock3 size={14} /> Updated {niceDate(soundtrack.updatedAt)}
            </span>
            <span>
              <AudioLines size={14} /> {soundtrack.tracks.length} tracks
            </span>
            <span>
              <Music2 size={14} /> {soundtrack.leitmotifs.length} leitmotifs
            </span>
            <span>
              <BookOpen size={14} /> {soundtrack.storyItems.length} story items
            </span>
          </div>
        </div>
        <div className="hero-menu">
          <button
            className={`icon-button heart-button ${isFavorite ? "is-favorite" : ""}`}
            onClick={onToggleFavorite}
            aria-label="Toggle favorite"
          >
            <Heart size={19} fill={isFavorite ? "currentColor" : "none"} />
          </button>
          {canEdit && (
            <button
              className="icon-button edit-icon-button"
              style={{ "--edit-icon-color": soundtrack.nameColor } as CSSProperties}
              aria-label="Edit soundtrack details"
              title="Edit soundtrack details"
              onClick={onEditSoundtrack}
            >
              <Pencil className="action-edit-icon" size={16} />
            </button>
          )}
          <button
            className="icon-button edit-icon-button copy-link-button"
            style={{ "--edit-icon-color": soundtrack.nameColor } as CSSProperties}
            type="button"
            onClick={onCopyLink}
            aria-label="Copy link to this soundtrack"
            title="Copy link to this soundtrack"
          >
            <Copy size={16} />
          </button>
          <button className="icon-button" aria-label="Export Markdown" title="Export Markdown" onClick={() => exportMarkdown(soundtrack)}>
            <FileDown size={16} />
          </button>
          {canManageAccess && !offlineMode && (
            <button
              className="icon-button"
              aria-label="Share access"
              title="Share access"
              onClick={onShare}
            >
              <Share2 size={16} />
            </button>
          )}
          {signedIn && <button className="icon-button" aria-label="Report soundtrack" title="Report soundtrack" onClick={() => onReport("soundtrack", soundtrack.id)}><Flag size={16}/></button>}
          {canDelete && (
            <button className="icon-button delete-icon-button" aria-label="Delete soundtrack" title="Delete soundtrack" onClick={onDeleteSoundtrack}>
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </section>

      {Object.keys(soundtrack.collaborators || {}).length > 0 && <section className="soundtrack-contributors" aria-label="People with access">
        <strong>People with access</strong>
        <button onClick={() => onOpenProfile(soundtrack.ownerId)}>{soundtrack.ownerName} <small>Owner</small></button>
        {Object.entries(soundtrack.collaborators).map(([userId, permission]) => <button key={userId} onClick={() => onOpenProfile(userId)}>
          {profiles.find((profile) => profile.id === userId)?.username || "Collaborator"}<small>{permission === "edit" ? "Editor" : permission === "comment" ? "Commenter" : "Viewer"}</small>
        </button>)}
      </section>}

      <div className="workspace-tabs">
        <button
          className={section === "tracks" ? "active" : ""}
          onClick={() => onChangeSection("tracks")}
        >
          <AudioLines size={16} /> Tracklist
        </button>
        <button
          className={section === "motifs" ? "active" : ""}
          onClick={() => onChangeSection("motifs")}
        >
          <Music2 size={16} /> Leitmotifs
        </button>
        <button
          className={section === "story" ? "active" : ""}
          onClick={() => onChangeSection("story")}
        >
          <BookOpen size={16} /> Story Items
        </button>
        <button
          className={section === "board" ? "active" : ""}
          onClick={() => onChangeSection("board")}
        >
          <Workflow size={16} /> Whiteboard
        </button>
        <button
          className={section === "activity" ? "active" : ""}
          onClick={() => onChangeSection("activity")}
        >
          <Clock3 size={16} /> Recent contributions
        </button>
      </div>

      {section !== "tracks" && <div className="section-heading">
        <div>
          <div className="eyebrow muted-eyebrow">{heading.eyebrow}</div>
          <h2>{heading.title}</h2>
          <p>{heading.description}</p>
        </div>
        {canEdit && section !== "board" && section !== "activity" && (
          <button
            className="button button-primary"
            onClick={() => onAddEntity(section)}
          >
            <Plus size={16} /> Add {heading.addLabel}
          </button>
        )}
      </div>}

      {section === "activity" ? (
        <SoundtrackActivity
          soundtrack={soundtrack}
          profiles={profiles}
          signedIn={signedIn && !offlineMode}
          offlineMode={offlineMode}
          onOpenEntity={onOpenEntity}
          onChangeSection={onChangeSection}
          onNotify={onNotify}
        />
      ) : section === "board" ? (
        <WhiteboardPage
          soundtrack={soundtrack}
          canEdit={canEdit}
          onOpenEntity={onOpenEntity}
          onAssociate={onAssociateBoardNodes}
          onSavePositions={onSaveBoardPositions}
          onSetEdgeLabel={onSetBoardEdgeLabel}
        />
      ) : <section className="entity-grid">
        {section === "story" && (
          <StoryItemsPage
            soundtrack={soundtrack}
            canEdit={canEdit}
            onOpen={onOpenEntity}
            onEdit={(entity) => onEditEntity("story", entity)}
            onDelete={(id) => onDeleteEntity("story", id)}
            onAdd={() => onAddEntity("story")}
            onReorder={onReorderStoryItems}
          />
        )}
        {section === "motifs" && (
          <LeitmotifsPage
            soundtrack={soundtrack}
            canEdit={canEdit}
            onOpen={onOpenEntity}
            onEdit={(entity) => onEditEntity("motifs", entity)}
            onDelete={(id) => onDeleteEntity("motifs", id)}
            onAdd={() => onAddEntity("motifs")}
            onReorder={onReorderLeitmotifs}
          />
        )}
        {section === "tracks" && (
          <TracksPage
            soundtrack={soundtrack}
            heading={heading}
            canEdit={canEdit}
            onOpen={onOpenEntity}
            onEdit={(entity) => onEditEntity("tracks", entity)}
            onDelete={(id) => onDeleteEntity("tracks", id)}
            onAddTrack={() => onAddEntity("tracks")}
            onAddAlbum={onAddAlbum}
            canImportPlaylistTracks={canImportPlaylistTracks}
            onEditAlbum={onEditAlbum}
            onDeleteAlbum={onDeleteAlbum}
            onReorderAlbums={onReorderAlbums}
            onReorder={onReorderTracks}
            onReorderChronological={onReorderChronologicalTracks}
            searchQuery={trackSearches[soundtrack.id] || ""}
            onSearchChange={(query) => setTrackSearches((all) => ({ ...all, [soundtrack.id]: query }))}
            view={tracklistViews[soundtrack.id] || "albums"}
            onViewChange={(view) => setTracklistViews((all) => ({ ...all, [soundtrack.id]: view }))}
          />
        )}
      </section>}

      {section !== "activity" && <SoundtrackDiscussion
        soundtrackId={soundtrack.id}
        soundtrackName={soundtrack.name}
        ownerId={soundtrack.ownerId}
        ownerName={soundtrack.ownerName}
        userId={currentUserId}
        signedIn={signedIn}
        profiles={profiles}
        offlineMode={offlineMode}
        commentsEnabled={soundtrack.commentsEnabled !== false}
        canCommentByPermission={soundtrack.collaborators[currentUserId] === "comment" || soundtrack.collaborators[currentUserId] === "edit"}
        onSignIn={onSignIn}
        onOpenProfile={onOpenProfile}
        onReport={(id) => onReport("comment", id)}
      />}

      <footer className="page-footer">
        Soundtracker
      </footer>
    </div>
  );
}
