import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Music2,
  Pencil,
  Trash2,
} from "lucide-react";
import { useState, type CSSProperties, type ReactNode } from "react";
import MidiVisualizer from "../components/MidiVisualizer";
import TrackPlayer, { supportsTrackTimestampSeeking } from "../components/TrackPlayer";
import EntityHistory from "../components/EntityHistory";
import SoundtrackDiscussion from "../components/SoundtrackDiscussion";
import { useLinkArtwork } from "../components/useLinkArtwork";
import type {
  Soundtrack,
  SoundtrackEntity,
  SoundtrackSection,
  StoryItem,
  Leitmotif,
  Track,
} from "../types";
import type { UserProfile } from "../types/supabase";
import { InfoBlock, RelatedBlock } from "../components/EntityCards";
import {
  contrastingInk,
  contrastingStaffLine,
  getSoundtrackAlbums,
  getSoundtrackPlaylistLinks,
  getChronologicalTracks,
  getTrackAlbumId,
  getStoryItemIcon,
  getTrackMotifAppearances,
} from "../utils";
type Entity = SoundtrackEntity;
type Section = SoundtrackSection;

function timestampSeconds(timestamp: string): number | null {
  const parts = timestamp.split(":").map(Number);
  if (parts.length === 2 && parts.every(Number.isFinite) && parts[1] < 60) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3 && parts.every(Number.isFinite) && parts[1] < 60 && parts[2] < 60) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return null;
}

function firstAppearanceTime(connection: Track["motifAppearances"][number]): number | null {
  let earliest: number | null = null;
  for (const appearance of getTrackMotifAppearances(connection)) {
    const timestamps = appearance.appearanceInTrack?.match(/\b(?:\d+:)?\d{1,3}:\d{2}\b/g) || [];
    for (const timestamp of timestamps) {
      const seconds = timestampSeconds(timestamp);
      if (seconds !== null && (earliest === null || seconds < earliest)) earliest = seconds;
    }
  }
  return earliest;
}

function renderTrackTimestampText(
  text: string,
  onSeek?: (seconds: number) => void,
): ReactNode {
  const timestampLink = (timestamp: string, seconds: number, key?: string) => onSeek ? (
    <a
      className="track-appearance-time-link"
      href="#track-player"
      key={key}
      title={`Seek built-in player to ${timestamp}`}
      onClick={(event) => {
        event.preventDefault();
        onSeek(seconds);
      }}
    >
      {timestamp}
    </a>
  ) : timestamp;

  const exactTimestamp = text.trim();
  const exactSeconds = timestampSeconds(exactTimestamp);
  if (exactSeconds !== null) {
    return timestampLink(text, exactSeconds);
  }

  const timestampPattern = /\b(?:\d+:)?\d{1,3}:\d{2}\b/g;
  const segments: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = timestampPattern.exec(text))) {
    const seconds = timestampSeconds(match[0]);
    if (seconds === null) continue;
    if (match.index > lastIndex) segments.push(text.slice(lastIndex, match.index));
    segments.push(timestampLink(match[0], seconds, `${match.index}-${match[0]}`));
    lastIndex = match.index + match[0].length;
  }
  if (!segments.length) return text;
  if (lastIndex < text.length) segments.push(text.slice(lastIndex));
  return segments;
}

export function EntityDetailContent({
  entity,
  active,
  section,
  canEdit,
  onBack,
  backLabel,
  backLabelColor,
  onEdit,
  onCopyLink,
  onDelete,
  onNavigate,
  onEditTrackMotif,
  canNavigateTracks,
  trackOrderMode,
  onStepTrack,
  profiles,
  userId,
  signedIn,
  offlineMode,
  onSignIn,
  onNotify,
  onOpenProfile,
  onReport,
}: {
  entity: Entity;
  active: Soundtrack;
  section: Section;
  canEdit: boolean;
  onBack: () => void;
  backLabel: string;
  backLabelColor?: string;
  onEdit: () => void;
  onCopyLink: () => void;
  onDelete: () => void;
  onNavigate: (entity: Entity) => void;
  onEditTrackMotif?: (motifId: string) => void;
  canNavigateTracks?: boolean;
  trackOrderMode?: "albums" | "chronological";
  onStepTrack?: (direction: -1 | 1) => void;
  profiles: UserProfile[];
  userId: string;
  signedIn: boolean;
  offlineMode: boolean;
  onSignIn: () => void;
  onNotify: (message: string) => void;
  onOpenProfile: (id: string) => void;
  onReport: (targetId: string) => void;
}) {
  const [trackSeekRequest, setTrackSeekRequest] = useState<{ seconds: number; id: number }>();
  const seekTrackPlayer = (seconds: number) => {
    setTrackSeekRequest((previous) => ({ seconds, id: (previous?.id || 0) + 1 }));
    document.getElementById("track-player")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const isStory = section === "story",
    isMotif = section === "motifs";
  const motifOrder = new Map(active.leitmotifs.map((motif, index) => [motif.id, index]));
  const orderedTrackConnections = !isStory && !isMotif
    ? (entity as Track).motifAppearances
        .map((connection) => ({ connection, time: firstAppearanceTime(connection) }))
        .sort((a, b) => {
          if (a.time !== null && b.time !== null && a.time !== b.time) return a.time - b.time;
          if (a.time !== null && b.time === null) return -1;
          if (a.time === null && b.time !== null) return 1;
          return (motifOrder.get(a.connection.leitmotifId) ?? Infinity) - (motifOrder.get(b.connection.leitmotifId) ?? Infinity);
        })
        .map(({ connection }) => connection)
    : [];
  const StoryIcon = isStory ? getStoryItemIcon((entity as StoryItem).type) : BookOpen;
  const relatedMotifs = isStory
    ? (entity as StoryItem).motifIds
        .map((id) => active.leitmotifs.find((m) => m.id === id))
        .filter(Boolean)
    : [];
  const relatedItems = isMotif
    ? (entity as Leitmotif).storyItemIds
        .map((id) => active.storyItems.find((m) => m.id === id))
        .filter(Boolean)
    : [];
  const tracksWithMotif = isMotif
    ? active.tracks.filter((track) =>
        (track.motifAppearances || []).some((item) => item.leitmotifId === entity.id),
      )
    : [];
  const pageType = isStory
    ? (entity as StoryItem).type.toUpperCase()
    : isMotif
      ? "LEITMOTIF"
      : "TRACK";
  const linkedTracks = isStory
    ? ((entity as StoryItem).trackIds
        .map((id) => active.tracks.find((t) => t.id === id))
        .filter(Boolean) as Track[])
    : [];
  const linkedParents = isMotif
    ? ((entity as Leitmotif).derivedFromIds
        .map((id) => active.leitmotifs.find((m) => m.id === id))
        .filter(Boolean) as Leitmotif[])
    : [];
  const linkedChildren = isMotif
    ? active.leitmotifs.filter((motif) =>
        motif.derivedFromIds.includes(entity.id),
      )
    : [];
  const relatedTracks = !isStory && !isMotif
    ? ((entity as Track).relatedTrackIds || [])
        .map((id) => active.tracks.find((track) => track.id === id))
        .filter(Boolean)
        .sort((first, second) => {
          if (first!.trackNumber == null) return second!.trackNumber == null ? 0 : 1;
          if (second!.trackNumber == null) return -1;
          return first!.trackNumber - second!.trackNumber;
        }) as Track[]
    : [];
  const sheetMusicUrl = isMotif
    ? (entity as Leitmotif).sheetMusicUrl || (entity as Leitmotif).notationUrl || ""
    : "";
  const midiUrl = isMotif ? (entity as Leitmotif).midiUrl || "" : "";
  const detailTrack = !isStory && !isMotif ? entity as Track : null;
  const chronologicalNumber = detailTrack
    ? getChronologicalTracks(active).findIndex((track) => track.id === detailTrack.id) + 1
    : null;
  const trackAlbum = detailTrack
    ? getSoundtrackAlbums(active).find((album) => album.id === getTrackAlbumId(detailTrack, getSoundtrackAlbums(active), getSoundtrackPlaylistLinks(active)))
    : undefined;
  const trackArtwork = useLinkArtwork(trackAlbum?.playlistUrl);
  const trackListeningUrl = !isStory && !isMotif
    ? (entity as Track).listeningUrl?.trim() || ""
    : "";
  const canSeekTrack = trackListeningUrl && supportsTrackTimestampSeeking(trackListeningUrl);
  const entityAccent = entity.nameColor || active.nameColor || "#292929";
  const bannerBackground = isMotif ? "#ffffff" : entity.nameColor || undefined;
  const bannerLine = isStory
    ? contrastingStaffLine(entity.nameColor || "#292929")
    : isMotif
      ? entity.nameColor || "#292929"
      : contrastingInk(entity.nameColor || "#292929");
  return (
    <div
      className="content entity-page"
      style={{
        "--entity-accent": entityAccent,
      } as CSSProperties}
    >
      <button className="back-link" onClick={onBack}>
        <ArrowLeft size={15} /> Back to <span style={{ color: backLabelColor }}>{backLabel}</span>
      </button>
      <section className="entity-page-hero">
        <div
          className={`detail-banner music-staff-banner ${isStory ? "detail-story" : isMotif ? "detail-motif" : "detail-track"}${trackArtwork ? " has-cover-art" : ""}`}
          style={{
            "--staff-background": bannerBackground,
            "--staff-line": bannerLine,
          } as CSSProperties}
        >
          {trackArtwork && <img className="link-artwork-image" src={trackArtwork} alt={`${trackAlbum?.name || "Album"} cover art`} />}
          {trackArtwork ? null : isStory ? (
            <StoryIcon size={34} />
          ) : isMotif ? (
            <Music2
              size={34}
              style={{ color: entity.nameColor || "var(--leitmotif-banner-icon-default)" }}
            />
          ) : (
            <AudioLines size={34} />
          )}
        </div>
        <div className="entity-page-intro">
          <div className="eyebrow muted-eyebrow">
            {pageType} <span className="separator">·</span> <span style={{ color: active.nameColor }}>{active.name}</span>
          </div>
          <h1 style={{ color: entity.nameColor }}>{entity.name}</h1>
          <div className={`entity-header-details ${!isStory && !isMotif ? "track-header-details" : ""}`}>
            {isStory && (
              <>
                {(entity as StoryItem).musicalKey && (
                  <InfoBlock
                    label="Associated key"
                    value={(entity as StoryItem).musicalKey}
                  />
                )}
                {(entity as StoryItem).instruments.length > 0 && (
                  <InfoBlock
                    label="Associated instruments"
                    value={(entity as StoryItem).instruments.join(" · ")}
                  />
                )}
              </>
            )}
            {isMotif && (
              <>
                {(entity as Leitmotif).musicalKey && (
                  <InfoBlock label="Associated key" value={(entity as Leitmotif).musicalKey || ""} />
                )}
                {(entity as Leitmotif).instruments?.length ? (
                  <InfoBlock label="Associated instruments" value={(entity as Leitmotif).instruments!.join(" · ")} />
                ) : null}
              </>
            )}
            {isMotif && sheetMusicUrl && (
              <a
                className="external-resource"
                href={sheetMusicUrl}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={15} /> Open sheet music
              </a>
            )}
            {!isStory && !isMotif && (
              <>
                <div className="hero-composers track-detail-composers">
                  By{" "}
                  {(entity as Track).composers.join(", ") || "Unknown composer"}
                </div>
                <div className="track-number-type">
                  {(entity as Track).trackNumber !== null && (
                    <InfoBlock label="Track" value={String((entity as Track).trackNumber)} />
                  )}
                  {chronologicalNumber !== null && chronologicalNumber > 0 && (
                    <InfoBlock label="Chronological" value={String(chronologicalNumber)} />
                  )}
                  <InfoBlock label="Type" value={(entity as Track).trackType || "Score"} />
                  {(entity as Track).musicalKey && (
                    <InfoBlock label="Keys" value={(entity as Track).musicalKey || ""} />
                  )}
                </div>
              </>
            )}
          </div>
          {entity.description.trim() && <p>{entity.description}</p>}
        </div>
        <div className="entity-page-actions">
          {onStepTrack && (
            <>
              <button
                className="button button-outline track-detail-step"
                onClick={() => onStepTrack(-1)}
                disabled={!canNavigateTracks}
                aria-label="Previous track"
                title={`Previous track · ${trackOrderMode === "albums" ? "album order" : "chronological order"}`}
              >
                <ChevronLeft size={15} /> Prev
              </button>
              <button
                className="button button-outline track-detail-step"
                onClick={() => onStepTrack(1)}
                disabled={!canNavigateTracks}
                aria-label="Next track"
                title={`Next track · ${trackOrderMode === "albums" ? "album order" : "chronological order"}`}
              >
                Next <ChevronRight size={15} />
              </button>
            </>
          )}
          {canEdit && <button
            className="icon-button edit-icon-button entity-page-edit-button"
            style={{ "--edit-icon-color": entity.nameColor || active.nameColor } as CSSProperties}
            onClick={onEdit}
            aria-label="Edit page"
            title="Edit page"
          >
            <Pencil className="action-edit-icon" size={15} />
          </button>}
          <button
            className="icon-button edit-icon-button copy-link-button"
            style={{ "--edit-icon-color": entity.nameColor || active.nameColor } as CSSProperties}
            type="button"
            onClick={onCopyLink}
            aria-label="Copy link to this item"
            title="Copy link to this item"
          >
            <Copy size={15} />
          </button>
          {canEdit && <button
            className="icon-button delete-icon-button entity-page-delete-button"
            onClick={onDelete}
            aria-label="Delete page"
          >
            <Trash2 size={17} />
          </button>}
        </div>
      </section>
      <div className="entity-page-body">
        {isStory && (
          <div className="entity-page-links">
            <RelatedBlock
              title="Represented by leitmotifs"
              empty="No leitmotifs represent this story item yet"
              rows={relatedMotifs as Leitmotif[]}
              icon={<Music2 size={15} />}
              onClick={onNavigate}
            />
            <RelatedBlock
              title="Associated tracks"
              empty="No tracks linked yet"
              rows={linkedTracks}
              icon={<AudioLines size={15} />}
              onClick={onNavigate}
            />
          </div>
        )}
        {isMotif && (
          <div className="entity-page-links">
            <RelatedBlock
              title="Represents story items"
              empty="This leitmotif does not represent any story items yet"
              rows={relatedItems as StoryItem[]}
              icon={<BookOpen size={15} />}
              getIcon={(row) => {
                const Icon = getStoryItemIcon((row as StoryItem).type);
                return <Icon size={15} />;
              }}
              onClick={onNavigate}
            />
            <RelatedBlock
              title="References"
              empty="This motif is an original theme"
              rows={linkedParents}
              icon={<Music2 size={15} />}
              onClick={onNavigate}
            />
            <RelatedBlock
              title="Referenced by"
              empty="No other leitmotifs are derived from this one yet"
              rows={linkedChildren}
              icon={<Music2 size={15} />}
              onClick={onNavigate}
            />
            <RelatedBlock
              title="Featured in tracks"
              empty="This leitmotif is not featured in any tracks yet"
              rows={tracksWithMotif}
              icon={<AudioLines size={15} />}
              onClick={onNavigate}
            />
          </div>
        )}
        {!isStory && !isMotif && (
          <div className="entity-page-links track-page-links">
            <div className="related-block track-motif-connections">
              <h4>Features</h4>
              {(entity as Track).motifAppearances.length ? (
                <div className="track-connection-list">
                  {orderedTrackConnections.map((association) => {
                    const motif = active.leitmotifs.find(
                      (item) => item.id === association.leitmotifId,
                    );
                    if (!motif) return null;
                    const appearanceDescriptions = getTrackMotifAppearances(association)
                      .map((appearance) => ({
                        id: appearance.id,
                        appearanceInTrack: appearance.appearanceInTrack,
                        appearanceInStory: appearance.appearanceInStory,
                      }))
                      .filter((appearance) => appearance.appearanceInTrack || appearance.appearanceInStory);

                    return (
                      <div
                        className="track-connection"
                        key={association.leitmotifId}
                      >
                        <div className="track-connection-head">
                          <button
                            className="track-connection-link"
                            style={{
                              "--related-item-color": motif.nameColor || "#292929",
                              "--related-item-color-dark": motif.nameColor || "#f0f0ec",
                            } as CSSProperties}
                            onClick={() => onNavigate(motif)}
                          >
                            <Music2 size={15} />
                            <span style={{ color: motif.nameColor }}>{motif.name}</span>
                            <ArrowRight
                              className="related-navigation-arrow"
                              size={13}
                              style={{ color: motif.nameColor, "--related-arrow-color": motif.nameColor } as CSSProperties}
                            />
                          </button>
                        </div>
                        <div className="track-connection-appearances">
                          {canEdit && onEditTrackMotif && (
                            <button
                              className="appearance-edit-button edit-icon-button"
                              style={{ "--edit-icon-color": motif.nameColor || active.nameColor } as CSSProperties}
                              aria-label="Edit appearances"
                              title="Edit appearances"
                              onClick={() => onEditTrackMotif(association.leitmotifId)}
                            >
                              <Pencil className="action-edit-icon" size={13} />
                            </button>
                          )}
                          {!(canEdit && onEditTrackMotif) && (
                            <span className="appearance-edit-spacer" aria-hidden="true" />
                          )}
                          <div className="track-connection-appearance-list">
                            {appearanceDescriptions.length ? (
                              appearanceDescriptions.map((appearance) => (
                                <p
                                  className="track-connection-description"
                                  key={appearance.id}
                                >
                                  {appearance.appearanceInTrack && renderTrackTimestampText(
                                    appearance.appearanceInTrack,
                                    canSeekTrack ? seekTrackPlayer : undefined,
                                  )}
                                  {appearance.appearanceInTrack && appearance.appearanceInStory && " · "}
                                  {appearance.appearanceInStory}
                                </p>
                              ))
                            ) : (
                              <p className="track-connection-description track-connection-placeholder">
                                Edit appearances
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <span className="detail-empty">No leitmotifs listed yet</span>
              )}
            </div>
            <RelatedBlock
              title="Associated story items"
              empty="No story items linked yet"
              rows={active.storyItems.filter((story) => (story.trackIds || []).includes(entity.id))}
              icon={<BookOpen size={15} />}
              getIcon={(row) => {
                const Icon = getStoryItemIcon((row as StoryItem).type);
                return <Icon size={15} />;
              }}
              onClick={onNavigate}
            />
            <RelatedBlock
              title="Related tracks"
              empty="No related tracks yet"
              rows={relatedTracks}
              icon={<AudioLines size={15} />}
              onClick={onNavigate}
            />
          </div>
        )}
        {trackListeningUrl && (
          <TrackPlayer key={entity.id} id="track-player" url={trackListeningUrl} seekRequest={trackSeekRequest} showElapsedTime />
        )}
        {midiUrl && (
          <MidiVisualizer
            url={midiUrl}
            fileName={(entity as Leitmotif).midiFileName}
            noteColor={(entity as Leitmotif).nameColor}
            barCount={(entity as Leitmotif).midiBarCount || 4}
            beatsPerBar={(entity as Leitmotif).midiTimeNumerator || 4}
            defaultTempoBpm={(entity as Leitmotif).midiTempoBpm}
          />
        )}
      </div>
      <EntityHistory
        key={`${active.id}-${entity.id}`}
        soundtrackId={active.id}
        entity={entity}
        profiles={profiles}
        signedIn={signedIn}
        offlineMode={offlineMode}
        onSignIn={onSignIn}
        onNavigate={onNavigate}
        onNotify={onNotify}
      />
      <SoundtrackDiscussion
        soundtrackId={active.id}
        soundtrackName={active.name}
        ownerId={active.ownerId}
        ownerName={active.ownerName}
        userId={userId}
        signedIn={signedIn}
        profiles={profiles}
        offlineMode={offlineMode}
        commentsEnabled={active.commentsEnabled !== false}
        canCommentByPermission={active.collaborators[userId] === "comment" || active.collaborators[userId] === "edit"}
        target={{
          id: entity.id,
          type: "type" in entity ? "story_item" : "storyItemIds" in entity ? "leitmotif" : "track",
          name: entity.name,
        }}
        onSignIn={onSignIn}
        onOpenProfile={onOpenProfile}
        onReport={onReport}
      />
    </div>
  );
}
