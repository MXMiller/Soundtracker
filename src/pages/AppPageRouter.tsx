import type {
  Leitmotif,
  BoardNodeKind,
  BoardPositions,
  Soundtrack,
  SoundtrackEntity,
  SoundtrackSection,
  StoryItem,
  Track,
  ViewPage,
} from "../types";
import ExplorePage from "./ExplorePage";
import FavoritesPage from "./FavoritesPage";
import MyLibraryPage from "./MyLibraryPage";
import SharedWithMePage from "./SharedWithMePage";
import SoundtrackPage from "./SoundtrackPage";
import StoryItemPage from "./StoryItemPage";
import LeitmotifPage from "./LeitmotifPage";
import TrackPage from "./TrackPage";
import type { CollectionPageProps } from "./CollectionPage";
import type { UserProfile } from "../types/supabase";

export interface AppPageRouterProps {
  page: ViewPage;
  popularCounts: Record<string, number>;
  offlineMode: boolean;
  active: Soundtrack | null;
  detail: SoundtrackEntity | null;
  trackDetailOrder: string[];
  trackDetailOrderMode: "albums" | "chronological";
  section: SoundtrackSection;
  soundtracks: Soundtrack[];
  visibleSoundtracks: Soundtrack[];
  favoriteIds: string[];
  query: string;
  isMine: (item: Soundtrack) => boolean;
  canEdit: (item: Soundtrack) => boolean;
  canDelete: (item: Soundtrack) => boolean;
  onQueryChange: (value: string) => void;
  onOpenSoundtrack: (item: Soundtrack) => void;
  onFavorite: (item: Soundtrack) => void;
  onCreate: () => void;
  onImport: () => void;
  onBackToList: () => void;
  onBackFromEntity: () => void;
  backLabel: string;
  backLabelColor?: string;
  onToggleFavorite: (item: Soundtrack) => void;
  onEditSoundtrack: (item: Soundtrack) => void;
  onCopyLink: () => void;
  onShare: () => void;
  onDeleteSoundtrack: (item: Soundtrack) => void;
  onChangeSection: (section: SoundtrackSection) => void;
  onOpenEntity: (entity: SoundtrackEntity, orderedTrackIds?: string[], orderMode?: "albums" | "chronological") => void;
  onStepTrackDetail: (direction: -1 | 1) => void;
  onNavigateEntity: (entity: SoundtrackEntity) => void;
  onEditEntity: (section: SoundtrackSection, entity: SoundtrackEntity) => void;
  onEditTrackMotif: (motifId: string) => void;
  onDeleteEntity: (section: SoundtrackSection, id: string) => void;
  onAddEntity: (section: SoundtrackSection) => void;
  canImportPlaylistTracks: boolean;
  onAddAlbum: (name: string, playlistUrl: string, order: number, composers: string[], description: string, importTracks?: boolean, textEdited?: boolean) => boolean | Promise<boolean>;
  onEditAlbum: (id: string, name: string, playlistUrl: string, order: number, composers: string[], description: string, textEdited?: boolean) => boolean;
  onDeleteAlbum: (id: string, name: string) => void;
  onReorderAlbums: (orderedAlbumIds: string[]) => void;
  currentUserId: string;
  signedIn: boolean;
  profiles: UserProfile[];
  onSignIn: () => void;
  onNotify: (message: string) => void;
  onReport: (targetType: "user" | "soundtrack" | "comment", targetId: string) => void;
  onOpenProfile: (userId: string) => void;
  onReorderTracks: (orderedTrackIds: string[], albumId: string, draggedTrackId: string) => void;
  onReorderChronologicalTracks: (orderedTrackIds: string[]) => void;
  onReorderSoundtracks: (orderedSoundtrackIds: string[]) => void;
  onReorderStoryItems: (orderedStoryItemIds: string[]) => void;
  onReorderLeitmotifs: (orderedLeitmotifIds: string[]) => void;
  onAssociateBoardNodes: (source: { id: string; kind: BoardNodeKind }, target: { id: string; kind: BoardNodeKind }) => boolean;
  onSaveBoardPositions: (positions: BoardPositions) => void;
  onSetBoardEdgeLabel: (edgeKey: string, label: string) => void;
}

export default function AppPageRouter(props: AppPageRouterProps) {
  const collectionProps: Omit<CollectionPageProps, "page"> = {
    soundtracks: props.soundtracks,
    popularCounts: props.popularCounts,
    visibleSoundtracks: props.visibleSoundtracks,
    favoriteIds: props.favoriteIds,
    query: props.query,
    isMine: props.isMine,
    currentUserId: props.currentUserId,
    onOpenProfile: props.onOpenProfile,
    onReorderSoundtracks: props.onReorderSoundtracks,
    onQueryChange: props.onQueryChange,
    onOpen: props.onOpenSoundtrack,
    onFavorite: props.onFavorite,
    onCreate: props.onCreate,
    onImport: props.onImport,
  };

  if (!props.active) {
    switch (props.page) {
      case "explore":
        return <ExplorePage {...collectionProps} />;
      case "favorites":
        return <FavoritesPage {...collectionProps} />;
      case "shared":
        return <SharedWithMePage {...collectionProps} />;
      default:
        return <MyLibraryPage {...collectionProps} />;
    }
  }

  const soundtrack = props.active;
  const canEdit = props.canEdit(soundtrack);
  if (props.detail) {
    const detailProps = {
      soundtrack,
      canEdit,
      onBack: props.onBackFromEntity,
      backLabel: props.backLabel,
      backLabelColor: props.backLabelColor,
      onEdit: () => props.onEditEntity(props.section, props.detail!),
      onCopyLink: props.onCopyLink,
      onDelete: () => props.onDeleteEntity(props.section, props.detail!.id),
      onNavigate: props.onNavigateEntity,
      profiles: props.profiles,
      userId: props.currentUserId,
      signedIn: props.signedIn,
      offlineMode: props.offlineMode,
      onSignIn: props.onSignIn,
      onNotify: props.onNotify,
      onOpenProfile: props.onOpenProfile,
      onReport: (targetId: string) => props.onReport("comment", targetId),
    };
    if ("type" in props.detail) {
      return (
        <StoryItemPage item={props.detail as StoryItem} {...detailProps} />
      );
    }
    if ("storyItemIds" in props.detail) {
      return (
        <LeitmotifPage item={props.detail as Leitmotif} {...detailProps} />
      );
    }
    return (
      <TrackPage
        item={props.detail as Track}
        {...detailProps}
        onEditTrackMotif={props.onEditTrackMotif}
        canNavigateTracks={props.trackDetailOrder.length > 1}
        trackOrderMode={props.trackDetailOrderMode}
        onStepTrack={props.onStepTrackDetail}
      />
    );
  }

  return (
    <SoundtrackPage
      offlineMode={props.offlineMode}
      soundtrack={soundtrack}
      section={props.section}
      canEdit={canEdit}
      canDelete={props.canDelete(soundtrack)}
      canManageAccess={soundtrack.ownerId === props.currentUserId}
      isFavorite={props.favoriteIds.includes(soundtrack.id)}
      onBack={props.onBackToList}
      backLabel={props.page === "explore" ? "explore" : "library"}
      onToggleFavorite={() => props.onToggleFavorite(soundtrack)}
      onEditSoundtrack={() => props.onEditSoundtrack(soundtrack)}
      onCopyLink={props.onCopyLink}
      onShare={props.onShare}
      onDeleteSoundtrack={() => props.onDeleteSoundtrack(soundtrack)}
      onChangeSection={props.onChangeSection}
      onOpenEntity={props.onOpenEntity}
      onEditEntity={props.onEditEntity}
      onDeleteEntity={props.onDeleteEntity}
      onAddEntity={props.onAddEntity}
      onAddAlbum={props.onAddAlbum}
      canImportPlaylistTracks={props.canImportPlaylistTracks}
      onEditAlbum={props.onEditAlbum}
      onDeleteAlbum={props.onDeleteAlbum}
      onReorderAlbums={props.onReorderAlbums}
      onOpenProfile={props.onOpenProfile}
      currentUserId={props.currentUserId}
      signedIn={props.signedIn}
      profiles={props.profiles}
      onSignIn={props.onSignIn}
      onNotify={props.onNotify}
      onReport={props.onReport}
      onReorderTracks={props.onReorderTracks}
      onReorderChronologicalTracks={props.onReorderChronologicalTracks}
      onReorderStoryItems={props.onReorderStoryItems}
      onReorderLeitmotifs={props.onReorderLeitmotifs}
      onAssociateBoardNodes={props.onAssociateBoardNodes}
      onSaveBoardPositions={props.onSaveBoardPositions}
      onSetBoardEdgeLabel={props.onSetBoardEdgeLabel}
    />
  );
}
