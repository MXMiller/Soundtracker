import { EntityDetailContent } from "./EntityDetailContent";
import type { Soundtrack, SoundtrackEntity, Track } from "../types";
import type { UserProfile } from "../types/supabase";

export interface TrackPageProps {
  item: Track;
  soundtrack: Soundtrack;
  canEdit: boolean;
  onBack: () => void;
  backLabel: string;
  onEdit: () => void;
  onCopyLink: () => void;
  onDelete: () => void;
  onNavigate: (entity: SoundtrackEntity) => void;
  onEditTrackMotif: (motifId: string) => void;
  canNavigateTracks: boolean;
  trackOrderMode: "albums" | "chronological";
  onStepTrack: (direction: -1 | 1) => void;
  profiles: UserProfile[];
  userId: string;
  signedIn: boolean;
  offlineMode: boolean;
  onSignIn: () => void;
  onNotify: (message: string) => void;
  onOpenProfile: (id: string) => void;
  onReport: (targetId: string) => void;
}

export default function TrackPage({
  item,
  soundtrack,
  ...actions
}: TrackPageProps) {
  return (
    <EntityDetailContent
      entity={item}
      active={soundtrack}
      section="tracks"
      {...actions}
    />
  );
}
