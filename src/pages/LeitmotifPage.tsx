import { EntityDetailContent } from "./EntityDetailContent";
import type { Leitmotif, Soundtrack, SoundtrackEntity } from "../types";
import type { UserProfile } from "../types/supabase";

export interface LeitmotifPageProps {
  item: Leitmotif;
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

export default function LeitmotifPage({
  item,
  soundtrack,
  ...actions
}: LeitmotifPageProps) {
  return (
    <EntityDetailContent
      entity={item}
      active={soundtrack}
      section="motifs"
      {...actions}
    />
  );
}
