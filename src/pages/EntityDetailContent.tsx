import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  BookOpen,
  ExternalLink,
  Music2,
  Pencil,
  Trash2,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import MidiVisualizer from "../components/MidiVisualizer";
import TrackPlayer from "../components/TrackPlayer";
import type {
  Soundtrack,
  SoundtrackEntity,
  SoundtrackSection,
  StoryItem,
  Leitmotif,
  Track,
} from "../types";
import { InfoBlock, RelatedBlock } from "../components/EntityCards";
import {
  contrastingInk,
  contrastingStaffLine,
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

function getTimestampLink(mediaUrl: string, seconds: number): string | null {
  try {
    const url = new URL(mediaUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const host = url.hostname.toLowerCase();

    if (host === "youtu.be" || host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtube-nocookie.com" || host.endsWith(".youtube-nocookie.com")) {
      const isEmbedUrl = host.includes("youtube-nocookie.com") || url.pathname.split("/").includes("embed");
      url.searchParams.delete("t");
      url.searchParams.set(isEmbedUrl ? "start" : "t", String(seconds));
    } else if (host === "soundcloud.com" || host.endsWith(".soundcloud.com")) {
      if (host === "w.soundcloud.com" && url.searchParams.has("url")) {
        const soundUrl = new URL(url.searchParams.get("url") || "");
        soundUrl.hash = `t=${seconds}s`;
        return soundUrl.toString();
      }
      url.hash = `t=${seconds}s`;
    } else if (/\.(mp3|m4a|mp4|ogg|oga|wav|aac|opus|flac)$/i.test(url.pathname)) {
      url.hash = `t=${seconds}`;
    } else {
      // Spotify supports timestamp links for episodes; other providers may ignore
      // this parameter but still open the linked track.
      url.searchParams.set("t", String(seconds));
    }
    return url.toString();
  } catch {
    return null;
  }
}

function renderTrackTimestampText(text: string, mediaUrl: string): ReactNode {
  const exactTimestamp = text.trim();
  const exactSeconds = timestampSeconds(exactTimestamp);
  if (exactSeconds !== null) {
    const link = getTimestampLink(mediaUrl, exactSeconds);
    return link ? (
      <a
        className="track-appearance-time-link"
        href={link}
        target="_blank"
        rel="noreferrer"
        title={`Open track at ${exactTimestamp}`}
      >
        {text}
      </a>
    ) : text;
  }

  const timestampPattern = /\b(?:\d+:)?\d{1,3}:\d{2}\b/g;
  const segments: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = timestampPattern.exec(text))) {
    const seconds = timestampSeconds(match[0]);
    if (seconds === null) continue;
    if (match.index > lastIndex) segments.push(text.slice(lastIndex, match.index));
    const link = getTimestampLink(mediaUrl, seconds);
    segments.push(link ? (
      <a
        className="track-appearance-time-link"
        href={link}
        key={`${match.index}-${match[0]}`}
        target="_blank"
        rel="noreferrer"
        title={`Open track at ${match[0]}`}
      >
        {match[0]}
      </a>
    ) : match[0]);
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
  onDelete,
  onNavigate,
  onEditTrackMotif,
}: {
  entity: Entity;
  active: Soundtrack;
  section: Section;
  canEdit: boolean;
  onBack: () => void;
  backLabel: string;
  backLabelColor?: string;
  onEdit: () => void;
  onDelete: () => void;
  onNavigate: (entity: Entity) => void;
  onEditTrackMotif?: (motifId: string) => void;
}) {
  const isStory = section === "story",
    isMotif = section === "motifs";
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
  const trackListeningUrl = !isStory && !isMotif
    ? (entity as Track).listeningUrl?.trim() || ""
    : "";
  const entityAccent = isStory || isMotif
    ? entity.nameColor || "#292929"
    : active.nameColor || "#292929";
  const bannerBackground = isStory
    ? entity.nameColor || "#292929"
    : isMotif
      ? "#ffffff"
      : entity.nameColor || active.nameColor || "#292929";
  const bannerLine = isStory
    ? contrastingStaffLine(bannerBackground)
    : isMotif
      ? entity.nameColor || "#292929"
      : contrastingInk(bannerBackground);
  return (
    <div
      className="content entity-page"
      style={{ "--entity-accent": entityAccent } as CSSProperties}
    >
      <button className="back-link" onClick={onBack}>
        <ArrowLeft size={15} /> Back to <span style={{ color: backLabelColor }}>{backLabel}</span>
      </button>
      <section className="entity-page-hero">
        <div
          className={`detail-banner music-staff-banner ${isStory ? "detail-story" : isMotif ? "detail-motif" : "detail-track"}`}
          style={{
            "--staff-background": bannerBackground,
            "--staff-line": bannerLine,
          } as CSSProperties}
        >
          {isStory ? (
            <StoryIcon size={34} style={{ color: bannerLine }} />
          ) : isMotif ? (
            <Music2 size={34} style={{ color: bannerLine }} />
          ) : (
            <AudioLines size={34} style={{ color: bannerLine }} />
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
                    <InfoBlock label="Track number" value={String((entity as Track).trackNumber)} />
                  )}
                  <InfoBlock label="Track type" value={(entity as Track).trackType || "Score"} />
                  {(entity as Track).musicalKey && (
                    <InfoBlock label="Key" value={(entity as Track).musicalKey || ""} />
                  )}
                </div>
              </>
            )}
          </div>
          {entity.description.trim() && <p>{entity.description}</p>}
        </div>
        {canEdit && (
          <div className="entity-page-actions">
            <button className="button button-outline" onClick={onEdit}>
              Edit page
            </button>
            <button
              className="icon-button entity-page-delete-button"
              onClick={onDelete}
              aria-label="Delete page"
            >
              <Trash2 size={17} />
            </button>
          </div>
        )}
      </section>
      <div className="entity-page-body">
        {isStory && (
          <div className="entity-page-links">
            <RelatedBlock
              title="Associated leitmotifs"
              empty="No leitmotifs linked yet"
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
              title="Connected story items"
              empty="No story items linked yet"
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
              title="Appears in tracks"
              empty="Not associated with any tracks yet"
              rows={tracksWithMotif}
              icon={<AudioLines size={15} />}
              onClick={onNavigate}
            />
          </div>
        )}
        {!isStory && !isMotif && (
          <div className="entity-page-links track-page-links">
            <div className="related-block track-motif-connections">
              <h4>Leitmotifs in this track</h4>
              {(entity as Track).motifAppearances.length ? (
                <div className="track-connection-list">
                  {(entity as Track).motifAppearances.map((association) => {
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
                            style={{ "--related-item-color": motif.nameColor || "#292929" } as CSSProperties}
                            onClick={() => onNavigate(motif)}
                          >
                            <Music2 size={15} />
                            <span style={{ color: motif.nameColor }}>{motif.name}</span>
                            <ArrowRight size={13} />
                          </button>
                        </div>
                        <div className="track-connection-appearances">
                          {canEdit && onEditTrackMotif && (
                            <button
                              className="appearance-edit-button"
                              aria-label="Edit appearances"
                              title="Edit appearances"
                              onClick={() => onEditTrackMotif(association.leitmotifId)}
                            >
                              <Pencil size={13} />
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
                                    (entity as Track).listeningUrl,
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
              title="Related tracks"
              empty="No related tracks yet"
              rows={relatedTracks}
              icon={<AudioLines size={15} />}
              onClick={onNavigate}
            />
          </div>
        )}
        {trackListeningUrl && (
          <TrackPlayer url={trackListeningUrl} />
        )}
        {midiUrl && (
          <MidiVisualizer
            url={midiUrl}
            fileName={(entity as Leitmotif).midiFileName}
            noteColor={(entity as Leitmotif).nameColor || "#292929"}
            barCount={(entity as Leitmotif).midiBarCount || 4}
            beatsPerBar={(entity as Leitmotif).midiTimeNumerator || 4}
            defaultTempoBpm={(entity as Leitmotif).midiTempoBpm}
          />
        )}
      </div>
    </div>
  );
}
