import { EntityDetailContent } from "./EntityDetailContent";
import type { Soundtrack, StoryItem, SoundtrackEntity } from "../types";
import type { UserProfile } from "../types/supabase";

export interface StoryItemPageProps {
  item: StoryItem;
  soundtrack: Soundtrack;
  canEdit: boolean;
  onBack: () => void;
  backLabel: string;
  onEdit: () => void;
  onCopyLink: () => void;
  onDelete: () => void;
  onNavigate: (entity: SoundtrackEntity) => void;
  profiles: UserProfile[];
  userId: string;
  signedIn: boolean;
  offlineMode: boolean;
  onSignIn: () => void;
  onNotify: (message: string) => void;
  onOpenProfile: (id: string) => void;
  onReport: (targetId: string) => void;
}

export default function StoryItemPage({
  item,
  soundtrack,
  ...actions
}: StoryItemPageProps) {
  return (
    <EntityDetailContent
      entity={item}
      active={soundtrack}
      section="story"
      {...actions}
    />
  );
}
