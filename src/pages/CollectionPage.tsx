import { useMemo, useState } from "react";
import {
  FileUp,
  Heart,
  Music2,
  Plus,
  Search,
  Share2,
  SlidersHorizontal,
} from "lucide-react";
import type { Soundtrack, ViewPage } from "../types";
import { PageSearch, SoundtrackCard } from "../components/EntityCards";

export interface CollectionPageProps {
  page: ViewPage;
  soundtracks: Soundtrack[];
  visibleSoundtracks: Soundtrack[];
  favoriteIds: string[];
  query: string;
  isMine: (item: Soundtrack) => boolean;
  currentUserId: string;
  onQueryChange: (value: string) => void;
  onOpen: (item: Soundtrack) => void;
  onFavorite: (item: Soundtrack) => void;
  onCreate: () => void;
  onImport: () => void;
  onOpenProfile: (userId: string) => void;
  onReorderSoundtracks: (orderedSoundtrackIds: string[]) => void;
  popularCounts?: Record<string, number>;
}

const pageCopy: Record<ViewPage, { title: string; description: string }> = {
  library: {
    title: "Your Library",
    description: "A little space for all the music in your head.",
  },
  explore: {
    title: "Find your next inspiration",
    description: "Explore the musical worlds others have created.",
  },
  favorites: {
    title: "Your saved soundtracks",
    description: "A little collection of music you want to return to.",
  },
  shared: {
    title: "Made together",
    description: "Soundtracks others have invited you to work on.",
  },
};

const pageTitle: Record<ViewPage, string> = {
  library: "Your soundtracks",
  explore: "Explore",
  favorites: "Favorites",
  shared: "Shared with me",
};

export function CollectionPage({
  page,
  soundtracks,
  visibleSoundtracks,
  favoriteIds,
  query,
  isMine,
  currentUserId,
  onQueryChange,
  onOpen,
  onFavorite,
  onCreate,
  onImport,
  onOpenProfile,
  onReorderSoundtracks,
  popularCounts = {},
}: CollectionPageProps) {
  const [draggedSoundtrackId, setDraggedSoundtrackId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; position: "before" | "after" } | null>(null);
  const [tagFilter, setTagFilter] = useState("");
  const [genreFilter, setGenreFilter] = useState("");
  const [mediumFilter, setMediumFilter] = useState("");
  const [moodFilter, setMoodFilter] = useState("");
  const [visibilityFilter, setVisibilityFilter] = useState<"all" | "open" | "public">("all");
  const [projectStatusFilter, setProjectStatusFilter] = useState<"all" | "in-progress" | "complete">("all");
  const [exploreSort, setExploreSort] = useState<"recent" | "popular">("recent");
  const copy = pageCopy[page];
  const sharedCount = useMemo(
    () =>
      soundtracks.filter(
        (item) => item.collaborators[currentUserId] && !isMine(item),
      ).length,
    [currentUserId, isMine, soundtracks],
  );
  const displaySoundtracks = useMemo(() => {
    if (page !== "explore") return visibleSoundtracks;
    const hasExploreSearch = Boolean(query.trim() || tagFilter.trim() || genreFilter.trim() || mediumFilter.trim() || moodFilter.trim());
    if (!hasExploreSearch) return [];
    return visibleSoundtracks.filter((item) =>
      (visibilityFilter === "all" || item.visibility === visibilityFilter) &&
      (projectStatusFilter === "all" || (item.projectStatus || "in-progress") === projectStatusFilter) &&
      (!tagFilter.trim() || (item.tags || []).some((tag) => tag.toLowerCase().includes(tagFilter.trim().toLowerCase().replace(/^#/, "")))) &&
      (!genreFilter.trim() || (item.genreTags || []).some((tag) => tag.toLowerCase().includes(genreFilter.trim().toLowerCase()))) &&
      (!mediumFilter.trim() || (item.mediumTags || []).some((tag) => tag.toLowerCase().includes(mediumFilter.trim().toLowerCase()))) &&
      (!moodFilter.trim() || (item.moodTags || []).some((tag) => tag.toLowerCase().includes(moodFilter.trim().toLowerCase())))
    ).sort((first, second) => exploreSort === "popular"
      ? (popularCounts[second.id] || 0) - (popularCounts[first.id] || 0) || second.updatedAt.localeCompare(first.updatedAt)
      : second.updatedAt.localeCompare(first.updatedAt));
  }, [exploreSort, genreFilter, mediumFilter, moodFilter, page, popularCounts, projectStatusFilter, query, tagFilter, visibilityFilter, visibleSoundtracks]);

  function dropSoundtrack(event: React.DragEvent<HTMLElement>, targetId: string, position: "before" | "after") {
    event.preventDefault();
    const sourceId = event.dataTransfer.getData("text/plain") || draggedSoundtrackId;
    if (!sourceId || sourceId === targetId) return;
    const ordered = visibleSoundtracks.map((item) => item.id).filter((id) => id !== sourceId);
    const targetIndex = ordered.indexOf(targetId);
    if (!visibleSoundtracks.some((item) => item.id === sourceId) || targetIndex < 0) return;
    ordered.splice(targetIndex + (position === "after" ? 1 : 0), 0, sourceId);
    onReorderSoundtracks(ordered);
    setDraggedSoundtrackId(null);
    setDropTarget(null);
  }

  return (
    <div className="content library-page">
      <div className="welcome-row">
        <div>
          <h1>{copy.title}</h1>
          <p>{copy.description}</p>
        </div>
        {page === "library" && (
          <div className="welcome-actions">
            <button className="button button-outline" onClick={onImport}>
              <FileUp size={16} /> Import .md
            </button>
            <button className="button button-primary" onClick={onCreate}>
              <Plus size={16} /> New soundtrack
            </button>
          </div>
        )}
      </div>

      {page === "library" && (
        <div className="stats-strip">
          <div>
            <span className="stat-icon rose">
              <Music2 size={17} />
            </span>
            <div>
              <strong>{soundtracks.filter(isMine).length}</strong>
              <small>Soundtracks</small>
            </div>
          </div>
          <div>
            <span className="stat-icon lavender">
              <Heart size={17} />
            </span>
            <div>
              <strong>{favoriteIds.length}</strong>
              <small>Favorites</small>
            </div>
          </div>
          <div>
            <span className="stat-icon sage">
              <Share2 size={17} />
            </span>
            <div>
              <strong>{sharedCount}</strong>
              <small>Shared with you</small>
            </div>
          </div>
        </div>
      )}

      <div className="section-toolbar">
        <div className="list-title">
          <h2>{pageTitle[page]}</h2>
        </div>
        <div className={page === "library" ? "section-tools" : undefined}>
          <PageSearch page={page} query={query} onChange={onQueryChange} />
        </div>
      </div>

      {page === "explore" && <div className="explore-filters">
        <label><SlidersHorizontal size={15}/><span>Tags</span><input value={tagFilter} onChange={(event) => setTagFilter(event.target.value)} placeholder="Filter by tag" /></label>
        <label><span>Genre</span><input value={genreFilter} onChange={(event) => setGenreFilter(event.target.value)} placeholder="e.g. fantasy" /></label>
        <label><span>Medium</span><input value={mediumFilter} onChange={(event) => setMediumFilter(event.target.value)} placeholder="e.g. film" /></label>
        <label><span>Mood</span><input value={moodFilter} onChange={(event) => setMoodFilter(event.target.value)} placeholder="e.g. hopeful" /></label>
        <label><span>Status</span><select value={visibilityFilter} onChange={(event) => setVisibilityFilter(event.target.value as typeof visibilityFilter)}><option value="all">Open and public</option><option value="open">Open</option><option value="public">Public</option></select></label>
        <label><span>Progress</span><select value={projectStatusFilter} onChange={(event) => setProjectStatusFilter(event.target.value as typeof projectStatusFilter)}><option value="all">Any</option><option value="in-progress">In progress</option><option value="complete">Complete</option></select></label>
        <label><span>Sort</span><select value={exploreSort} onChange={(event) => setExploreSort(event.target.value as typeof exploreSort)}><option value="recent">Recently updated</option><option value="popular">Most favorited</option></select></label>
      </div>}

      {displaySoundtracks.length > 0 ? (
        <div className="library-grid">
          {displaySoundtracks.map((item) => (
            <SoundtrackCard
              key={item.id}
              item={item}
              isMine={isMine(item)}
              isFavorite={favoriteIds.includes(item.id)}
              onOpen={() => onOpen(item)}
              onFavorite={() => onFavorite(item)}
              onOpenProfile={onOpenProfile}
              canReorder={page === "library" && !query}
              isDragging={draggedSoundtrackId === item.id}
              isDropTarget={dropTarget?.id === item.id && draggedSoundtrackId !== item.id}
              onDragStart={(event) => {
                if (page !== "library" || query) return;
                setDraggedSoundtrackId(item.id);
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", item.id);
                setDropTarget(null);
              }}
              onDragOver={(event) => {
                if (page !== "library" || query) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                const bounds = event.currentTarget.getBoundingClientRect();
                setDropTarget({ id: item.id, position: event.clientY >= bounds.top + bounds.height / 2 ? "after" : "before" });
              }}
              onDrop={(event) => {
                const bounds = event.currentTarget.getBoundingClientRect();
                dropSoundtrack(event, item.id, event.clientY >= bounds.top + bounds.height / 2 ? "after" : "before");
              }}
              onDragEnd={() => {
                setDraggedSoundtrackId(null);
                setDropTarget(null);
              }}
            />
          ))}
        </div>
      ) : (
        <div className="empty-library">
          <div className="empty-icon">
            <Search size={21} />
          </div>
          <h3>
            {page === "explore" && !query.trim() && !tagFilter.trim() && !genreFilter.trim() && !mediumFilter.trim() && !moodFilter.trim()
              ? "Search to explore soundtracks"
              : query
              ? "Nothing matched your search"
              : page === "favorites"
                ? "No favorites just yet"
                : "Nothing here yet"}
          </h3>
          <p>
            {page === "explore" && !query.trim() && !tagFilter.trim() && !genreFilter.trim() && !mediumFilter.trim() && !moodFilter.trim()
              ? "Search by soundtrack name, creator, genre, medium, mood, or tag to see matching soundtracks."
              : query
              ? "Try a different title or composer."
              : page === "explore"
                ? "Public and open soundtracks from the community will appear here."
                : page === "shared"
                  ? "Invitations to collaborate will show up here."
                  : "Create a soundtrack or import one to get started."}
          </p>
          {page === "library" && !query && (
            <div className="empty-actions">
              <button className="button button-primary" onClick={onCreate}>
                <Plus size={16} /> Create a soundtrack
              </button>
              <button className="button button-outline" onClick={onImport}>
                <FileUp size={16} /> Import Markdown
              </button>
            </div>
          )}
        </div>
      )}

      {page === "library" && visibleSoundtracks.length > 0 && (
        <button className="create-card" onClick={onCreate}>
          <span>
            <Plus size={19} />
          </span>
          <strong>Create a new soundtrack</strong>
          <small>Start building a musical world</small>
        </button>
      )}
      <footer className="page-footer">
        Soundtracker
      </footer>
    </div>
  );
}
