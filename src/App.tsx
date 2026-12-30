import { isValidElement, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  ArrowRight,
  AudioLines,
  Bell,
  Check,
  ChevronRight,
  Download,
  Flag,
  Globe2,
  Heart,
  Info,
  Layers3,
  LogIn,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Share2,
  Users,
  MessageCircle,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  BoardNodeKind,
  BoardPositions,
  Leitmotif,
  ModalType,
  Soundtrack,
  SoundtrackAlbum,
  SoundtrackEntity,
  SoundtrackSection,
  StoryItem,
  StoryType,
  Track,
  TrackMotifAppearance,
  TrackType,
  Visibility,
  ViewPage,
} from "./types";
import AppPageRouter from "./pages/AppPageRouter";
import { getMidiInitialTempoBpm } from "./components/MidiVisualizer";
import {
  getTrackMotifAppearances,
  getListeningLinkMetadata,
  getListeningLinkTitle,
  getSoundtrackAlbums,
  getSoundtrackPlaylistLinks,
  getTrackAlbumId,
  getTrackPlaylistUrl,
  listeningLinkName,
  normalizeStoryItemTypes,
  parseMarkdown,
  contrastingInk,
  profileInitials,
  placeImportedTracksOnBoard,
  renumberTracksByAlbum,
  sortTracksByNumber,
} from "./utils";
import AuthPage, { type AuthCredentials } from "./components/AuthPage";
import ComposerPicker from "./components/ComposerPicker";
import ProfilePage from "./pages/ProfilePage";
import AboutPageCards from "./pages/AboutPageCards";
import SocialPage, { type SocialPageKind } from "./pages/SocialPage";
import DownloadPage from "./pages/DownloadPage";
import PasswordChangePage from "./pages/PasswordChangePage";
import SignupConfirmationPage from "./pages/SignupConfirmationPage";
import { supabase } from "./lib/supabase";
import type { UserProfile } from "./types/supabase";
import type { Session } from "@supabase/supabase-js";

type Section = SoundtrackSection;
type Page = ViewPage;
type Modal = ModalType;
type Entity = SoundtrackEntity;
const STORY_ITEM_DEFAULT_DESCRIPTIONS: Partial<Record<StoryType, string>> = {
  Character: "A person in a story.",
  Setting: "A place in a story.",
  Theme: "A recurring idea in a story.",
};
const LEITMOTIF_DEFAULT_DESCRIPTION = "A musical idea that represents a person, place, or thing in a story.";
const TRACK_DEFAULT_DESCRIPTION = "A score, song, or musical number in a soundtrack.";
function inferTrackTypeFromAlbumName(albumName: string): TrackType {
  const normalized = albumName.toLowerCase();
  if (/\b(score|soundtrack)\b/.test(normalized)) return "Score";
  if (/\bmusical\s+numbers?\b/.test(normalized)) return "Musical Number";
  if (/\bsongs?\b/.test(normalized)) return "Song";
  return "Score";
}
type PendingDeletion =
  | { type: "entity"; section: Section; id: string }
  | { type: "soundtrack"; item: Soundtrack }
  | { type: "album"; soundtrackId: string; id: string; name: string };
type BreadcrumbItem = {
  label: string;
  nameColor?: string;
  kind: string;
  target: "workspace" | "soundtrack" | "section" | "history" | "current";
  section?: Section;
  historyIndex?: number;
};
type OfflineWorkspace = {
  workspaceId?: string;
  soundtracks: Soundtrack[];
  favoriteIds: string[];
  profile: UserProfile;
};
const OFFLINE_USER_ID = "offline-local-user";
const OFFLINE_STORAGE_KEY = "soundtracker-offline-workspace-v1";
const configuredAppUrl = import.meta.env.VITE_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
const appRedirectUrl = () => configuredAppUrl || window.location.origin;
const normalizeListeningUrl = (url: string) => {
  try {
    const parsed = new URL(url.trim());
    parsed.hash = "";
    parsed.hostname = parsed.hostname.toLowerCase();
    return parsed.toString().replace(/\/$/, "");
  } catch {
    return url.trim().toLowerCase();
  }
};
const normalizeAlbumUrl = (url: string) => {
  try {
    const parsed = new URL(url.trim());
    parsed.hash = "";
    parsed.search = "";
    parsed.hostname = parsed.hostname.toLowerCase();
    return parsed.toString().replace(/\/$/, "");
  } catch {
    return normalizeListeningUrl(url);
  }
};
type OfflineWindow = Window & {
  __SOUNDTRACKER_OFFLINE_BOOTSTRAP__?: OfflineWorkspace;
};
type CreatedItemNotice = {
  entity: Entity;
  soundtrackId: string;
  soundtrackName: string;
};
const uid = () => `st-${Math.random().toString(36).slice(2, 9)}`;

const sectionPath: Record<Section, string> = {
  story: "story-items",
  motifs: "leitmotifs",
  tracks: "tracks",
  board: "whiteboard",
  activity: "activity",
};
const pathSection: Record<string, Section> = Object.fromEntries(
  Object.entries(sectionPath).map(([section, path]) => [path, section]),
) as Record<string, Section>;

type ParsedAppRoute = {
  page: Page;
  soundtrackId?: string;
  section?: Section;
  entityId?: string | null;
  profileId?: string;
  about?: boolean;
  download?: boolean;
  socialPage?: SocialPageKind;
};

function parseAppPath(pathname: string): ParsedAppRoute {
  const segments = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (segments[0] === "soundtracks" && segments[1]) {
    const section = pathSection[segments[2]] || "tracks";
    return { page: "library" as Page, soundtrackId: segments[1], section, entityId: segments[3] || null };
  }
  if (segments[0] === "users" && segments[1]) {
    return { page: "explore" as Page, profileId: segments[1] };
  }
  if (segments[0] === "about") return { page: "library" as Page, about: true };
  if (segments[0] === "download") return { page: "library" as Page, download: true };
  if (["following", "notifications", "messages", "moderation"].includes(segments[0] || "")) {
    return { page: "library" as Page, socialPage: segments[0] as SocialPageKind };
  }
  const page = segments[0] as Page | undefined;
  return {
    page: page === "explore" || page === "favorites" || page === "shared" ? page : "library",
  };
}

function makeAppPath(values: {
  page: Page;
  activeId: string | null;
  section: Section;
  detailId: string | null;
  profileId: string | null;
  about: boolean;
  download: boolean;
  socialPage: SocialPageKind | null;
}) {
  if (values.activeId) {
    const base = `/soundtracks/${encodeURIComponent(values.activeId)}/${sectionPath[values.section]}`;
    return values.detailId ? `${base}/${encodeURIComponent(values.detailId)}` : base;
  }
  if (values.profileId) return `/users/${encodeURIComponent(values.profileId)}`;
  if (values.about) return "/about";
  if (values.download) return "/download";
  if (values.socialPage) return `/${values.socialPage}`;
  return values.page === "library" ? "/" : `/${values.page}`;
}

function normalizeSearchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function editDistance(first: string, second: string) {
  const previous = Array.from({ length: second.length + 1 }, (_, index) => index);
  for (let row = 1; row <= first.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= second.length; column += 1) {
      current[column] = Math.min(
        current[column - 1] + 1,
        previous[column] + 1,
        previous[column - 1] + (first[row - 1] === second[column - 1] ? 0 : 1),
      );
    }
    previous.splice(0, previous.length, ...current);
  }
  return previous[second.length];
}

function soundtrackSearchScore(soundtrack: Soundtrack, query: string) {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return 1;
  const fields = [
    { value: soundtrack.name, weight: 12 },
    ...soundtrack.composers.map((value) => ({ value, weight: 9 })),
    { value: soundtrack.ownerName, weight: 4 },
    { value: soundtrack.description, weight: 2 },
    ...(soundtrack.tags || []).map((value) => ({ value, weight: 5 })),
    ...(soundtrack.genreTags || []).map((value) => ({ value, weight: 5 })),
    ...(soundtrack.mediumTags || []).map((value) => ({ value, weight: 5 })),
    ...(soundtrack.moodTags || []).map((value) => ({ value, weight: 5 })),
    ...soundtrack.storyItems.flatMap((item) => [
      { value: item.name, weight: 7 },
      { value: item.type, weight: 4 },
      { value: item.description, weight: 2 },
      { value: item.musicalKey, weight: 3 },
      ...item.instruments.map((value) => ({ value, weight: 3 })),
    ]),
    ...soundtrack.leitmotifs.flatMap((item) => [
      { value: item.name, weight: 7 },
      { value: item.description, weight: 2 },
    ]),
    ...soundtrack.tracks.flatMap((item) => [
      { value: item.name, weight: 8 },
      { value: item.description, weight: 2 },
      ...item.composers.map((value) => ({ value, weight: 6 })),
    ]),
  ].map((field) => ({ ...field, normalized: normalizeSearchText(field.value) }));

  let score = 0;
  fields.forEach((field) => {
    if (!field.normalized) return;
    if (field.normalized === normalizedQuery) score += field.weight * 5;
    else if (field.normalized.startsWith(normalizedQuery)) score += field.weight * 3;
    else if (field.normalized.includes(normalizedQuery)) score += field.weight * 2;
  });

  for (const term of normalizedQuery.split(" ").filter(Boolean)) {
    let bestMatch = 0;
    for (const field of fields) {
      const words = field.normalized.split(" ").filter(Boolean);
      for (const word of words) {
        if (word === term) bestMatch = Math.max(bestMatch, field.weight * 1.5);
        else if (word.startsWith(term)) bestMatch = Math.max(bestMatch, field.weight);
        else if (term.length >= 4) {
          const allowedDistance = term.length >= 7 ? 2 : 1;
          if (Math.abs(word.length - term.length) <= allowedDistance) {
            const distance = editDistance(term, word);
            if (distance > 0 && distance <= allowedDistance) {
              bestMatch = Math.max(bestMatch, field.weight * (distance === 1 ? 0.8 : 0.55));
            }
          }
        }
      }
    }
    if (bestMatch === 0) return 0;
    score += bestMatch;
  }
  return score;
}

function profileAvatarStyle(color?: string | null): CSSProperties | undefined {
  const avatarColor = color || "#c7c7c7";
  return { backgroundColor: avatarColor, color: contrastingInk(avatarColor) };
}

function App() {
  const offlineBootstrap = (window as OfflineWindow).__SOUNDTRACKER_OFFLINE_BOOTSTRAP__;
  const offlineMode = Boolean(offlineBootstrap);
  const offlineStorageKey = `${OFFLINE_STORAGE_KEY}:${offlineBootstrap?.workspaceId || "default"}`;
  const [soundtracks, setSoundtracks] = useState<Soundtrack[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [dataReady, setDataReady] = useState(false);
  const [authPrompt, setAuthPrompt] = useState("");
  const [authPageOpen, setAuthPageOpen] = useState(false);
  const [authMessage, setAuthMessage] = useState("");
  const [pendingDeletion, setPendingDeletion] = useState<PendingDeletion | null>(null);
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [profileViewId, setProfileViewId] = useState<string | null>(null);
  const [profileReturnId, setProfileReturnId] = useState<string | null>(null);
  const [detailReturnSection, setDetailReturnSection] = useState<Section | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [socialPage, setSocialPage] = useState<SocialPageKind | null>(null);
  const [socialMessageTargetId, setSocialMessageTargetId] = useState("");
  const [followRows, setFollowRows] = useState<{ follower_id: string; followed_id: string; status: "pending" | "accepted" }[]>([]);
  const [profilePrivacy, setProfilePrivacy] = useState<Record<string, boolean>>({});
  const [profilePrivacyReady, setProfilePrivacyReady] = useState(false);
  const [blockedUserIds, setBlockedUserIds] = useState<string[]>([]);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [isModerator, setIsModerator] = useState(false);
  const [reportTarget, setReportTarget] = useState<{ type: "user" | "soundtrack" | "comment" | "message"; id: string } | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [signupConfirmation, setSignupConfirmation] = useState<{
    email: string;
    firstSentAt: number;
  } | null>(null);
  const [page, setPage] = useState<Page>("library");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [section, setSection] = useState<Section>("tracks");
  const [urlRouteReady, setUrlRouteReady] = useState(false);
  const initialUrlApplied = useRef(false);
  const pendingTextEditIds = useRef(new Set<string>());
  const [searches, setSearches] = useState<Record<Page, string>>(() => {
    try {
      const saved = localStorage.getItem("soundtracker-page-searches");
      if (saved)
        return {
          library: "",
          explore: "",
          favorites: "",
          shared: "",
          ...(JSON.parse(saved) as Partial<Record<Page, string>>),
        };
    } catch {
      /* Start with empty searches when saved state is invalid. */
    }
    return { library: "", explore: "", favorites: "", shared: "" };
  });
  const [modal, setModal] = useState<Modal>(null);
  const [showCreateItemPicker, setShowCreateItemPicker] = useState(false);
  const [createItemSoundtrackId, setCreateItemSoundtrackId] = useState("");
  const [entitySoundtrackId, setEntitySoundtrackId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Entity | Soundtrack | null>(null);
  const [detail, setDetail] = useState<Entity | null>(null);
  useEffect(() => {
    const savedTitles = new Map<Element, string>();
    let suspended = false;
    let observer: MutationObserver | null = null;

    const removeTitles = (root: ParentNode = document) => {
      root.querySelectorAll?.("[title]").forEach((element) => {
        const title = element.getAttribute("title");
        if (title === null) return;
        savedTitles.set(element, title);
        element.removeAttribute("title");
      });
    };

    const restoreTitles = () => {
      if (!suspended) return;
      suspended = false;
      observer?.disconnect();
      observer = null;
      window.removeEventListener("pointermove", restoreTitles, true);
      savedTitles.forEach((title, element) => {
        if (element.isConnected && !element.hasAttribute("title")) element.setAttribute("title", title);
      });
      savedTitles.clear();
    };

    const suspendTitles = () => {
      if (suspended) return;
      suspended = true;
      removeTitles();
      observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          if (mutation.type === "attributes" && mutation.target instanceof Element) {
            const element = mutation.target;
            const title = element.getAttribute("title");
            if (title !== null) {
              savedTitles.set(element, title);
              element.removeAttribute("title");
            }
          }
          mutation.addedNodes.forEach((node) => {
            if (node instanceof Element) {
              if (node.hasAttribute("title")) {
                savedTitles.set(node, node.getAttribute("title") || "");
                node.removeAttribute("title");
              }
              removeTitles(node);
            }
          });
        }
      });
      observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["title"] });
      window.addEventListener("pointermove", restoreTitles, true);
    };

    const onVisibilityChange = () => {
      if (document.hidden) suspendTitles();
    };
    window.addEventListener("blur", suspendTitles);
    window.addEventListener("focus", suspendTitles);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      observer?.disconnect();
      window.removeEventListener("pointermove", restoreTitles, true);
      window.removeEventListener("blur", suspendTitles);
      window.removeEventListener("focus", suspendTitles);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      savedTitles.forEach((title, element) => {
        if (element.isConnected && !element.hasAttribute("title")) element.setAttribute("title", title);
      });
    };
  }, []);
  const [trackDetailOrder, setTrackDetailOrder] = useState<string[]>([]);
  const [trackDetailOrderMode, setTrackDetailOrderMode] = useState<"albums" | "chronological">("chronological");
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page, section, activeId, detail?.id, profileViewId, aboutOpen, downloadOpen, socialPage]);
  const [appearanceEditor, setAppearanceEditor] = useState<{
    trackId: string;
    motifId: string;
  } | null>(null);
  const [detailHistory, setDetailHistory] = useState<
    { entity: Entity; section: Section }[]
  >([]);
  const [toast, setToast] = useState("");
  const [soundtrackSaveError, setSoundtrackSaveError] = useState("");
  const [saveRetryVersion, setSaveRetryVersion] = useState(0);
  const failedSoundtrackIds = useRef(new Set<string>());
  const pendingSaveNotices = useRef(new Map<string, string>());
  const [createdItemNotice, setCreatedItemNotice] =
    useState<CreatedItemNotice | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return window.localStorage.getItem("soundtracker-theme") === "dark";
    } catch {
      return false;
    }
  });
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const soundtrackDataLoadedForUser = useRef<string | null>(null);
  const soundtrackPersistedSnapshotForUser = useRef<{ userId: string; value: string } | null>(null);
  const [popularCounts, setPopularCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!authReady || offlineMode) return;
    let cancelled = false;
    void supabase.from("soundtracker_popular_soundtracks").select("soundtrack_id, favorite_count").then(({ data }) => {
      if (cancelled) return;
      setPopularCounts(Object.fromEntries((data || []).map((row) => [row.soundtrack_id, row.favorite_count])));
    });
    return () => { cancelled = true; };
  }, [authReady, offlineMode]);
  useEffect(() => {
    if (offlineMode || !session?.user.id) { setFollowRows([]); setBlockedUserIds([]); setIsModerator(false); return; }
    let cancelled = false;
    Promise.all([
      supabase.from("soundtracker_user_follows").select("follower_id, followed_id, status"),
      supabase.from("soundtracker_user_blocks").select("blocked_id").eq("blocker_id", session.user.id),
      supabase.from("soundtracker_notifications").select("id", { count: "exact", head: true }).is("read_at", null),
      supabase.from("soundtracker_moderators").select("user_id").eq("user_id", session.user.id).maybeSingle(),
    ]).then(([follows, blocks, notifications, moderator]) => {
      if (cancelled) return;
      if (!follows.error) setFollowRows((follows.data || []).map((row) => ({ ...row, status: row.status === "pending" ? "pending" as const : "accepted" as const })));
      if (!blocks.error) setBlockedUserIds((blocks.data || []).map((row) => row.blocked_id));
      if (!notifications.error) setUnreadNotificationCount(notifications.count || 0);
      setIsModerator(Boolean(moderator.data));
    });
    return () => { cancelled = true; };
  }, [offlineMode, session?.user.id]);
  useEffect(() => {
    if (offlineMode || !authReady) { setProfilePrivacy({}); setProfilePrivacyReady(Boolean(offlineMode)); return; }
    let cancelled = false;
    void supabase.from("soundtracker_profile_settings").select("user_id, is_public").then(({ data }) => {
      if (!cancelled) {
        setProfilePrivacy(Object.fromEntries((data || []).map((row) => [row.user_id, row.is_public])));
        setProfilePrivacyReady(true);
      }
    });
    return () => { cancelled = true; };
  }, [authReady, offlineMode, session?.user.id]);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = darkMode ? "dark" : "light";
    root.dataset.themeSwitching = "true";
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        delete root.dataset.themeSwitching;
      });
    });
    try {
      window.localStorage.setItem("soundtracker-theme", darkMode ? "dark" : "light");
    } catch {
      // Keep the selected theme for this session if storage is unavailable.
    }
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
    };
  }, [darkMode]);
  useEffect(() => {
    if (offlineMode) {
      setAuthReady(true);
      return;
    }
    let cancelled = false;
    supabase.auth.getSession().then(({ data }) => {
      if (!cancelled) {
        setSession(data.session);
        if (!data.session) setPage("explore");
        setAuthReady(true);
      }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") {
        setAuthMessage("");
        setToast("");
      }
      setAuthReady(true);
      setProfileViewId(null);
      if (!nextSession) setPage("explore");
      if (event === "PASSWORD_RECOVERY") setPasswordRecovery(true);
    });
    return () => { cancelled = true; subscription.unsubscribe(); };
  }, [offlineMode]);

  useEffect(() => {
    if (!authReady || offlineMode) return;
    if (session) {
      setAuthPrompt("");
      setAuthPageOpen(false);
      return;
    }
    setAuthPrompt("");
    setPage("explore");
    setActiveId(null);
    setProfileViewId(null);
    setProfileReturnId(null);
    setDetail(null);
    setDetailHistory([]);
    setAboutOpen(false);
    setDownloadOpen(false);
    setSocialPage(null);
    setMobileNav(false);
  }, [authReady, offlineMode, session?.user.id]);

  useEffect(() => {
    if (offlineMode) {
      soundtrackDataLoadedForUser.current = null;
      soundtrackPersistedSnapshotForUser.current = null;
      setDataReady(false);
      let workspace = offlineBootstrap;
      try {
        const saved = localStorage.getItem(offlineStorageKey);
        if (saved) workspace = JSON.parse(saved) as OfflineWorkspace;
      } catch {
        /* The embedded soundtrack copy remains available if local storage is unavailable. */
      }
      const profile = workspace?.profile || {
        id: OFFLINE_USER_ID,
        username: "Local user",
        description: null,
        profile_image_file_path: null,
        avatar_color: null,
      };
      setSoundtracks((workspace?.soundtracks || []).map(normalizeStoryItemTypes));
      setProfiles([profile]);
      setFavoriteIds(workspace?.favoriteIds || []);
      setDataReady(true);
      return;
    }
    if (!session?.user.id) {
      soundtrackDataLoadedForUser.current = null;
      soundtrackPersistedSnapshotForUser.current = null;
      setSoundtracks([]);
      setProfiles([]);
      setFavoriteIds([]);
      setDataReady(false);
      let cancelled = false;
      void (async () => {
        try {
          const { data, error } = await supabase.from("soundtracker_soundtrack_documents")
            .select("id, owner_id, owner_name, name, visibility, library_order, payload, updated_at")
            .in("visibility", ["open", "public"]);
          if (cancelled) return;
          if (error) {
            setAuthMessage(`Could not load public soundtracks: ${error.message}`);
            setSoundtracks([]);
            setDataReady(true);
            return;
          }
          const rows = (data || []) as Array<{ id: string; owner_id: string; owner_name: string; name: string; visibility: Soundtrack["visibility"]; library_order: number | null; payload: Soundtrack; updated_at: string }>;
          setSoundtracks(rows.map((row) => ({
            ...normalizeStoryItemTypes(row.payload),
            id: row.id,
            ownerId: row.owner_id,
            ownerName: row.owner_name,
            name: row.name,
            visibility: row.visibility,
            libraryOrder: row.library_order ?? row.payload.libraryOrder,
            userLibraryOrder: undefined,
            updatedAt: row.updated_at,
            collaborators: {},
          })));
          setDataReady(true);
        } catch (error) {
          if (cancelled) return;
          setAuthMessage(error instanceof Error ? error.message : "Could not load public soundtracks.");
          setDataReady(true);
        }
      })();
      return () => { cancelled = true; };
    }
    let cancelled = false;
    const userId = session.user.id;
    soundtrackDataLoadedForUser.current = null;
    soundtrackPersistedSnapshotForUser.current = null;
    setDataReady(false);
    Promise.all([
      supabase.from("soundtracker_soundtrack_documents").select("id, owner_id, owner_name, name, visibility, library_order, payload, updated_at"),
      supabase.from("public_profiles").select("id, username, description, profile_image_file_path, avatar_color"),
      supabase.from("soundtracker_favorites").select("soundtrack_id").eq("user_id", userId),
      supabase.from("profiles").select("id, username, description, profile_image_file_path, avatar_color").eq("id", userId).maybeSingle(),
      supabase.from("soundtracker_document_access").select("soundtrack_id, user_id, permission"),
      supabase.from("soundtracker_user_library_order").select("soundtrack_id, sort_order").eq("user_id", userId),
    ]).then(([docsResult, profilesResult, favoritesResult, ownProfileResult, accessResult, libraryOrderResult]) => {
      if (cancelled) return;
      if (docsResult.error) setAuthMessage(`Could not load soundtrack data: ${docsResult.error.message}`);
      const loadedProfiles = (profilesResult.data || []) as UserProfile[];
      if (ownProfileResult.data && !loadedProfiles.some((profile) => profile.id === userId)) {
        loadedProfiles.push(ownProfileResult.data as UserProfile);
      }
      setProfiles(loadedProfiles);
      const profileNames = new Map(loadedProfiles.map((profile) => [profile.id, profile.username]));
      const accessBySoundtrack = new Map<string, Record<string, "view" | "comment" | "edit">>();
      (accessResult.data || []).forEach((grant) => {
        const access = accessBySoundtrack.get(grant.soundtrack_id) || {};
        access[grant.user_id] = grant.permission;
        accessBySoundtrack.set(grant.soundtrack_id, access);
      });
      const documentRows = (docsResult.data || []) as Array<{ id: string; owner_id: string; owner_name: string; name: string; visibility: Soundtrack["visibility"]; library_order: number | null; payload: Soundtrack; updated_at: string }>;
      const userOrder = new Map((libraryOrderResult.data || []).map((row) => [row.soundtrack_id, row.sort_order]));
      let nextOrder = Math.max(0, ...userOrder.values()) + 1;
      const missingOrderRows = [...documentRows]
        .filter((row) => !userOrder.has(row.id))
        .sort((first, second) => {
          const firstOwned = first.owner_id === userId;
          const secondOwned = second.owner_id === userId;
          if (firstOwned !== secondOwned) return firstOwned ? -1 : 1;
          if (firstOwned) return (first.library_order || 0) - (second.library_order || 0);
          return second.updated_at.localeCompare(first.updated_at);
        });
      missingOrderRows.forEach((row) => userOrder.set(row.id, nextOrder++));
      if (libraryOrderResult.error) setAuthMessage(`Could not load library order: ${libraryOrderResult.error.message}`);
      const loadedSoundtracks = documentRows.map((row) => ({
        ...normalizeStoryItemTypes(row.payload),
        id: row.id,
        ownerId: row.owner_id,
        ownerName: profileNames.get(row.owner_id) || row.owner_name,
        name: row.name,
        visibility: row.visibility,
        libraryOrder: row.library_order ?? row.payload.libraryOrder,
        userLibraryOrder: userOrder.get(row.id),
        updatedAt: row.updated_at,
        collaborators: accessBySoundtrack.get(row.id) || {},
      }));
      setSoundtracks(loadedSoundtracks);
      if (favoritesResult.error) setAuthMessage(`Could not load favorites: ${favoritesResult.error.message}`);
      setFavoriteIds((favoritesResult.data || []).map((row) => row.soundtrack_id));
      soundtrackDataLoadedForUser.current = userId;
      soundtrackPersistedSnapshotForUser.current = { userId, value: JSON.stringify(loadedSoundtracks) };
      setDataReady(true);
    }).catch((error: unknown) => {
      if (!cancelled) {
        setAuthMessage(error instanceof Error ? error.message : "Could not connect to Supabase.");
        setDataReady(true);
      }
    });
    return () => { cancelled = true; };
  }, [offlineMode, offlineBootstrap, offlineStorageKey, session?.user.id]);

  useEffect(() => {
    if (offlineMode || !session?.user.id || !dataReady) return;
    const userId = session.user.id;
    if (soundtrackDataLoadedForUser.current !== userId) return;
    const currentSnapshot = JSON.stringify(soundtracks);
    const previousSnapshot = soundtrackPersistedSnapshotForUser.current;
    if (!previousSnapshot || previousSnapshot.userId !== userId || previousSnapshot.value === currentSnapshot) return;
    soundtrackPersistedSnapshotForUser.current = { userId, value: currentSnapshot };
    const previousSoundtracks = new Map(
      (JSON.parse(previousSnapshot.value) as Soundtrack[]).map((item) => [item.id, item]),
    );
    const rows = soundtracks.map((item) => {
      const payload = { ...item };
      delete payload.userLibraryOrder;
      return {
      id: item.id,
      owner_id: item.ownerId,
      owner_name: item.ownerName,
      name: item.name,
      visibility: item.visibility,
      library_order: item.libraryOrder ?? null,
      payload,
      created_at: item.createdAt,
      updated_at: item.updatedAt,
    }; });
    const changedRows = rows.filter((row) => {
      const previous = previousSoundtracks.get(row.id);
      if (!previous) return true;
      const previousPayload = { ...previous };
      delete previousPayload.userLibraryOrder;
      return JSON.stringify(previousPayload) !== JSON.stringify(row.payload);
    });
    const ownedRows = changedRows.filter((row) => row.owner_id === session.user.id);
    const editableRows = changedRows.filter((row) => row.owner_id !== session.user.id && (
      row.visibility === "open" || row.payload.collaborators[session.user.id] === "edit"
    ));
    const textEditedIds = new Set(changedRows.filter((row) => pendingTextEditIds.current.has(row.id)).map((row) => row.id));
    changedRows.forEach((row) => pendingTextEditIds.current.delete(row.id));
    const orderRows = soundtracks
      .filter((item) => item.userLibraryOrder !== undefined)
      .map((item) => ({ user_id: session.user.id, soundtrack_id: item.id, sort_order: item.userLibraryOrder! }));
    const handleSaveResult = (id: string, error: { message: string } | null) => {
      if (!error) {
        failedSoundtrackIds.current.delete(id);
        if (!failedSoundtrackIds.current.size) setSoundtrackSaveError("");
        const notice = pendingSaveNotices.current.get(id);
        if (notice) {
          pendingSaveNotices.current.delete(id);
          showToast(notice);
        }
        return;
      }
      failedSoundtrackIds.current.add(id);
      const moderated = /This text contains a word or phrase that is not allowed/i.test(error.message);
      if (moderated && textEditedIds.has(id)) showToast("This text contains a word or phrase that is not allowed.");
      setSoundtrackSaveError(moderated
        ? "The soundtrack could not be saved. Check the imported names and descriptions, then retry."
        : `The soundtrack could not be saved. ${error.message}`);
      // Keep the visible edits available for retry, and compare them with the
      // last saved version on the next attempt.
      const snapshot = soundtrackPersistedSnapshotForUser.current;
      const attempted = soundtracks.find((item) => item.id === id);
      if (!snapshot || snapshot.userId !== userId || !attempted) return;
      const latest = JSON.parse(snapshot.value) as Soundtrack[];
      if (JSON.stringify(latest.find((item) => item.id === id)) !== JSON.stringify(attempted)) return;
      const previous = previousSoundtracks.get(id);
      const restored = latest.filter((item) => item.id !== id);
      if (previous) restored.push(previous);
      soundtrackPersistedSnapshotForUser.current = { userId, value: JSON.stringify(restored) };
    };
    void (async () => {
      for (const row of ownedRows) {
        const { id, ...values } = row;
        // An upsert runs the INSERT moderation trigger even when the row exists.
        const result = previousSoundtracks.has(id)
          ? await supabase.from("soundtracker_soundtrack_documents").update(values).eq("id", id).select("id").maybeSingle()
          : await supabase.from("soundtracker_soundtrack_documents").insert(row).select("id").single();
        handleSaveResult(id, result.error || (!result.data ? { message: "The soundtrack could not be updated. Check your access permissions." } : null));
      }
      for (const row of editableRows) {
        const { id, ...values } = row;
        const { data, error } = await supabase.from("soundtracker_soundtrack_documents").update(values).eq("id", id).select("id").maybeSingle();
        handleSaveResult(id, error || (!data ? { message: "The soundtrack could not be updated. Check your access permissions." } : null));
      }
      if (orderRows.length) {
        const { error } = await supabase.from("soundtracker_user_library_order").upsert(orderRows);
        if (error) setAuthMessage(`Could not save library order: ${error.message}`);
      }
    })();
  }, [soundtracks, session?.user.id, dataReady, saveRetryVersion]);
  useEffect(() => {
    if (!offlineMode || !dataReady) return;
    try {
      const profile = profiles.find((item) => item.id === OFFLINE_USER_ID) || offlineBootstrap?.profile;
      if (!profile) return;
      localStorage.setItem(offlineStorageKey, JSON.stringify({
        workspaceId: offlineBootstrap?.workspaceId,
        soundtracks,
        favoriteIds,
        profile,
      } satisfies OfflineWorkspace));
    } catch {
      setAuthMessage("Could not save local changes in this browser. Keep the downloaded app file as your original backup.");
    }
  }, [offlineMode, dataReady, soundtracks, favoriteIds, profiles, offlineBootstrap, offlineStorageKey]);
  useEffect(
    () => {
      try {
        localStorage.setItem("soundtracker-page-searches", JSON.stringify(searches));
      } catch {
        /* Search memory is optional, especially when opening a local HTML file. */
      }
    },
    [searches],
  );
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(""), 2800);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    if (!createdItemNotice) return;
    const id = window.setTimeout(() => setCreatedItemNotice(null), 8000);
    return () => clearTimeout(id);
  }, [createdItemNotice]);

  const currentUser = {
    id: offlineMode ? OFFLINE_USER_ID : session?.user.id || "",
    name: profiles.find((profile) => profile.id === (offlineMode ? OFFLINE_USER_ID : session?.user.id))?.username
      || (offlineMode ? offlineBootstrap?.profile.username : undefined)
      || String(session?.user.user_metadata.username || session?.user.email?.split("@")[0] || "Soundtracker user"),
  };
  const currentProfile = profiles.find((profile) => profile.id === currentUser.id) || {
    id: currentUser.id,
    username: currentUser.name,
    description: null,
    profile_image_file_path: null,
    avatar_color: null,
  };
  const viewedProfile = profileViewId
    ? profiles.find((profile) => profile.id === profileViewId)
      || (profileViewId === currentUser.id ? currentProfile : null)
    : null;
  const active = soundtracks.find((item) => item.id === activeId) || null;
  function applyUrlPath(pathname: string) {
    const route = parseAppPath(pathname);
    const nextPage = !session && !offlineMode && pathname === "/" ? "explore" : route.page;
    const nextSoundtrack = route.soundtrackId
      ? soundtracks.find((item) => item.id === route.soundtrackId)
      : null;
    const nextEntity = route.entityId && nextSoundtrack
      ? [...nextSoundtrack.storyItems, ...nextSoundtrack.leitmotifs, ...nextSoundtrack.tracks]
          .find((item) => item.id === route.entityId) || null
      : null;
    if (route.soundtrackId && !nextSoundtrack) {
      showToast("This soundtrack is unavailable or you do not have access to it.");
    } else if (route.entityId && !nextEntity) {
      showToast("This item could not be found in the soundtrack.");
    }
    setPage(nextPage);
    setActiveId(route.soundtrackId || null);
    setSection(route.section || "tracks");
    setDetail(nextEntity);
    setDetailHistory([]);
    setDetailReturnSection(null);
    setProfileViewId(route.profileId || null);
    setProfileReturnId(null);
    setAboutOpen(Boolean(route.about));
    setDownloadOpen(Boolean(route.download));
    setSocialPage(route.socialPage || null);
    setMobileNav(false);
    if (nextEntity && "motifAppearances" in nextEntity && nextSoundtrack) {
      setTrackDetailOrderMode("chronological");
      setTrackDetailOrder(nextSoundtrack.trackOrder?.length
        ? nextSoundtrack.trackOrder
        : nextSoundtrack.tracks.map((track) => track.id));
    }
  }

  useEffect(() => {
    if (!dataReady || initialUrlApplied.current) return;
    applyUrlPath(window.location.pathname);
    initialUrlApplied.current = true;
    setUrlRouteReady(true);
  }, [dataReady, soundtracks]);

  useEffect(() => {
    if (!urlRouteReady) return;
    const onPopState = () => applyUrlPath(window.location.pathname);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [urlRouteReady, soundtracks]);

  useEffect(() => {
    if (!urlRouteReady) return;
    const nextPath = makeAppPath({
      page,
      activeId,
      section,
      detailId: detail?.id || null,
      profileId: profileViewId,
      about: aboutOpen,
      download: downloadOpen,
      socialPage,
    });
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, "", nextPath);
    }
  }, [urlRouteReady, page, activeId, section, detail?.id, profileViewId, aboutOpen, downloadOpen, socialPage]);

  async function copyCurrentLink() {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      showToast("Link copied");
    } catch {
      const input = document.createElement("textarea");
      input.value = url;
      input.style.position = "fixed";
      input.style.opacity = "0";
      document.body.appendChild(input);
      input.select();
      const copied = document.execCommand("copy");
      input.remove();
      showToast(copied ? "Link copied" : "Could not copy link");
    }
  }
  const appearanceTrack = appearanceEditor
    ? soundtracks
        .find((item) =>
          item.tracks.some((track) => track.id === appearanceEditor.trackId),
        )
        ?.tracks.find((track) => track.id === appearanceEditor.trackId)
    : undefined;
  const appearanceSoundtrack = appearanceEditor
    ? soundtracks.find((item) =>
        item.tracks.some((track) => track.id === appearanceEditor.trackId),
      )
    : undefined;
  const appearanceMotif = appearanceSoundtrack?.leitmotifs.find(
    (motif) => motif.id === appearanceEditor?.motifId,
  );
  const appearanceConnection = appearanceTrack?.motifAppearances.find(
    (appearance) => appearance.leitmotifId === appearanceEditor?.motifId,
  );
  const appearanceValues = appearanceConnection
    ? getTrackMotifAppearances(appearanceConnection)
    : [];
  const breadcrumbItems: BreadcrumbItem[] = [
    { label: "Workspace", kind: "workspace", target: "workspace" },
  ];
  if (active) {
    breadcrumbItems.push({
      label: active.name,
      nameColor: active.nameColor,
      kind: "soundtrack",
      target: "soundtrack",
    });
    if (detail) {
      const detailSection = sectionForEntity(detail);
      breadcrumbItems.push({
        label: sectionTitle(detailSection),
        kind: "context",
        target: "section",
        section: detailSection,
      });
      breadcrumbItems.push({ label: detail.name, nameColor: detail.nameColor, kind: "current", target: "current" });
    } else {
      breadcrumbItems.push({
        label: sectionTitle(section),
        kind: "context",
        target: "current",
      });
    }
  } else if (aboutOpen) {
    breadcrumbItems.push({ label: "About", kind: "current", target: "current" });
  } else if (downloadOpen) {
    breadcrumbItems.push({ label: "Download", kind: "current", target: "current" });
  } else if (socialPage) {
    breadcrumbItems.push({ label: socialPage === "following" ? "Following" : socialPage === "notifications" ? "Notifications" : socialPage === "messages" ? "Messages" : "Moderation", kind: "current", target: "current" });
  } else if (profileViewId && viewedProfile) {
    breadcrumbItems.push({
      label: `${viewedProfile.username}'s profile`,
      kind: "current",
      target: "current",
    });
  } else {
    breadcrumbItems.push({ label: navTitle(page), kind: "current", target: "current" });
  }
  const query = searches[page];
  const setQuery = (value: string) =>
    setSearches((previous) => ({ ...previous, [page]: value }));
  const mine = (item: Soundtrack) => item.ownerId === currentUser.id;
  const canEdit = (item: Soundtrack) =>
    Boolean(session || offlineMode) && (
      mine(item) ||
      item.visibility === "open" ||
      item.collaborators[currentUser.id] === "edit"
    );
  const canDelete = (item: Soundtrack) => Boolean(session || offlineMode) && mine(item);
  const visibleSoundtracks = useMemo(
    () => {
      const accessible = soundtracks.filter((item) => {
          if (blockedUserIds.includes(item.ownerId)) return false;
          if (page === "library")
            return mine(item) || Boolean(item.collaborators[currentUser.id]);
          if (page === "favorites") return favoriteIds.includes(item.id);
          if (page === "shared")
            return Boolean(item.collaborators[currentUser.id]) && !mine(item);
          return item.visibility === "open" || item.visibility === "public";
        });
      const matches = accessible
        .map((item) => ({ item, score: soundtrackSearchScore(item, query) }))
        .filter((result) => result.score > 0);
      if (page === "explore") {
        return matches
          .sort((first, second) => second.score - first.score)
          .map((result) => result.item);
      }
      const filtered = matches.map((result) => result.item);
      if (page !== "library") return filtered;
      return filtered.sort((first, second) => {
        return (first.userLibraryOrder ?? first.libraryOrder ?? Number.MAX_SAFE_INTEGER)
          - (second.userLibraryOrder ?? second.libraryOrder ?? Number.MAX_SAFE_INTEGER);
      });
    },
    [soundtracks, page, query, favoriteIds, currentUser.id, blockedUserIds],
  );

  function patchActive(updater: (item: Soundtrack) => Soundtrack) {
    if (!active) return;
    setSoundtracks((all) =>
      all.map((item) =>
        item.id === active.id
          ? updater({ ...item, updatedAt: new Date().toISOString() })
          : item,
      ),
    );
  }
  function associateBoardNodes(
    source: { id: string; kind: BoardNodeKind },
    target: { id: string; kind: BoardNodeKind },
  ): boolean {
    if (!active || source.id === target.id) return false;

    if (source.kind === "track" && target.kind === "track") {
      const firstTrack = active.tracks.find((track) => track.id === source.id);
      const secondTrack = active.tracks.find((track) => track.id === target.id);
      if (
        !firstTrack ||
        !secondTrack ||
        (firstTrack.relatedTrackIds || []).includes(secondTrack.id) ||
        (secondTrack.relatedTrackIds || []).includes(firstTrack.id)
      ) return false;
      patchActive((item) => ({
        ...item,
        tracks: item.tracks.map((track) => {
          if (track.id === source.id) {
            return { ...track, relatedTrackIds: [...(track.relatedTrackIds || []), target.id] };
          }
          if (track.id === target.id) {
            return { ...track, relatedTrackIds: [...(track.relatedTrackIds || []), source.id] };
          }
          return track;
        }),
      }));
      showToast("Tracks linked");
      return true;
    }

    if (source.kind === "story" && target.kind === "motif" || source.kind === "motif" && target.kind === "story") {
      const storyId = source.kind === "story" ? source.id : target.id;
      const motifId = source.kind === "motif" ? source.id : target.id;
      const story = active.storyItems.find((item) => item.id === storyId);
      const motif = active.leitmotifs.find((item) => item.id === motifId);
      if (!story || !motif || (story.motifIds || []).includes(motifId) || (motif.storyItemIds || []).includes(storyId)) return false;
      patchActive((item) => ({
        ...item,
        storyItems: item.storyItems.map((row) => row.id === storyId ? { ...row, motifIds: [...(row.motifIds || []), motifId] } : row),
        leitmotifs: item.leitmotifs.map((row) => row.id === motifId ? { ...row, storyItemIds: [...(row.storyItemIds || []), storyId] } : row),
      }));
      showToast("Story item linked to leitmotif");
      return true;
    }

    if (source.kind === "story" && target.kind === "track" || source.kind === "track" && target.kind === "story") {
      const storyId = source.kind === "story" ? source.id : target.id;
      const trackId = source.kind === "track" ? source.id : target.id;
      const story = active.storyItems.find((item) => item.id === storyId);
      if (!story || !active.tracks.some((item) => item.id === trackId) || (story.trackIds || []).includes(trackId)) return false;
      patchActive((item) => ({
        ...item,
        storyItems: item.storyItems.map((row) => row.id === storyId ? { ...row, trackIds: [...(row.trackIds || []), trackId] } : row),
      }));
      showToast("Story item linked to track");
      return true;
    }

    if (source.kind === "motif" && target.kind === "track" || source.kind === "track" && target.kind === "motif") {
      const trackId = source.kind === "track" ? source.id : target.id;
      const motifId = source.kind === "motif" ? source.id : target.id;
      const track = active.tracks.find((item) => item.id === trackId);
      if (!track || !active.leitmotifs.some((item) => item.id === motifId) || (track.motifAppearances || []).some((link) => link.leitmotifId === motifId)) return false;
      patchActive((item) => ({
        ...item,
        tracks: item.tracks.map((row) => row.id === trackId
          ? { ...row, motifAppearances: [...(row.motifAppearances || []), { leitmotifId: motifId, appearances: [] }] }
          : row),
      }));
      showToast("Track linked to leitmotif");
      return true;
    }

    if (source.kind === "motif" && target.kind === "motif") {
      const motif = active.leitmotifs.find((item) => item.id === source.id);
      if (!motif || !active.leitmotifs.some((item) => item.id === target.id) || (motif.derivedFromIds || []).includes(target.id)) return false;
      patchActive((item) => ({
        ...item,
        leitmotifs: item.leitmotifs.map((row) => row.id === source.id ? { ...row, derivedFromIds: [...(row.derivedFromIds || []), target.id] } : row),
      }));
      showToast("Leitmotif reference added");
      return true;
    }

    return false;
  }
  function saveBoardPositions(positions: BoardPositions) {
    patchActive((item) => ({ ...item, boardPositions: positions, boardLayoutVersion: 2 }));
  }
  function saveBoardEdgeLabel(edgeKey: string, label: string) {
    const cleanLabel = label.trim();
    patchActive((item) => {
      const boardEdgeLabels = { ...(item.boardEdgeLabels || {}) };
      if (cleanLabel) boardEdgeLabels[edgeKey] = cleanLabel;
      else delete boardEdgeLabels[edgeKey];
      return { ...item, boardEdgeLabels };
    });
    showToast(cleanLabel ? "Association label saved" : "Association label reset");
  }
  function reorderTracks(orderedTrackIds: string[], albumId: string, draggedTrackId: string) {
    patchActive((item) => {
      const tracksById = new Map(item.tracks.map((track) => [track.id, track]));
      const albums = getSoundtrackAlbums(item);
      const playlistLinks = getSoundtrackPlaylistLinks(item);
      const destinationAlbum = albums.find((album) => album.id === albumId);
      const getAlbumId = (track: Track) => getTrackAlbumId(track, albums, playlistLinks);
      const draggedTrack = tracksById.get(draggedTrackId);
      const movedTrack = draggedTrack && getAlbumId(draggedTrack) !== albumId
        ? draggedTrack
        : undefined;
      const reordered = orderedTrackIds
        .map((id) => tracksById.get(id))
        .filter((track): track is Track => Boolean(track))
        .map((track, index) => ({
          ...track,
          albumId,
          playlistUrl: destinationAlbum?.playlistUrl || "",
          trackNumber: index + 1,
        }));
      const updates = new Map(reordered.map((track) => [track.id, track]));
      if (movedTrack) {
        const sourceAlbumId = getAlbumId(movedTrack);
        const sourceAlbum = albums.find((album) => album.id === sourceAlbumId);
        sortTracksByNumber(item.tracks.filter((track) =>
          track.id !== movedTrack.id && getAlbumId(track) === sourceAlbumId,
        )).forEach((track, index) => updates.set(track.id, {
          ...track,
          albumId: sourceAlbumId,
          playlistUrl: sourceAlbum?.playlistUrl || "",
          trackNumber: index + 1,
        }));
      }
      return { ...item, tracks: item.tracks.map((track) => updates.get(track.id) || track) };
    });
  }
  function reorderChronologicalTracks(orderedTrackIds: string[]) {
    patchActive((item) => {
      const trackIds = new Set(item.tracks.map((track) => track.id));
      const ordered = orderedTrackIds.filter((id, index) => trackIds.has(id) && orderedTrackIds.indexOf(id) === index);
      for (const track of item.tracks) {
        if (!ordered.includes(track.id)) ordered.push(track.id);
      }
      return { ...item, trackOrder: ordered };
    });
  }
  function reorderSoundtrackAlbums(orderedAlbumIds: string[]) {
    patchActive((item) => ({ ...item, albumOrder: orderedAlbumIds }));
  }
  function editSoundtrackAlbum(id: string, name: string, playlistUrl: string, requestedOrder: number, composers: string[], description: string, textEdited = false): boolean {
    const cleanName = name.trim();
    const cleanUrl = playlistUrl.trim();
    if (!active || !cleanName) return false;
    const albums = getSoundtrackAlbums(active);
    if (cleanUrl && albums.some((album) => album.id !== id && album.playlistUrl === cleanUrl)) {
      showToast("That album or playlist is already in this soundtrack");
      return false;
    }
    if (textEdited) pendingTextEditIds.current.add(active.id);
    patchActive((item) => {
      const previousAlbums = getSoundtrackAlbums(item);
      const previous = previousAlbums.find((album) => album.id === id);
      if (!previous) return item;
      const previousLinks = getSoundtrackPlaylistLinks(item);
      const nextLinks = previousLinks.filter((link) => link !== previous.playlistUrl);
      if (cleanUrl && !nextLinks.includes(cleanUrl)) nextLinks.push(cleanUrl);
      const albumsWithEdit = [
        ...(item.albums || []).filter((album) => album.id !== id),
        { id, name: cleanName, composers, description, ...(cleanUrl ? { playlistUrl: cleanUrl } : {}) },
      ];
      const nextSoundtrack = {
        ...item,
        albums: albumsWithEdit,
        playlistLinks: nextLinks,
        listeningUrl: nextLinks[0] || "",
      };
      const nextAlbums = getSoundtrackAlbums(nextSoundtrack);
      const tracks = item.tracks.map((track) => getTrackAlbumId(track, previousAlbums, previousLinks) === id
        ? { ...track, albumId: id, playlistUrl: cleanUrl }
        : track);
      const orderedAlbumIds = previousAlbums.map((album) => album.id).filter((albumId) => albumId !== id);
      const insertionIndex = Math.max(0, Math.min(orderedAlbumIds.length, Math.floor(requestedOrder) - 1));
      orderedAlbumIds.splice(insertionIndex, 0, id);
      return {
        ...nextSoundtrack,
        tracks: renumberTracksByAlbum(tracks, nextAlbums, nextLinks),
        albumOrder: orderedAlbumIds,
      };
    });
    showToast("Album updated");
    return true;
  }
  function deleteSoundtrackAlbum(id: string, displayName?: string) {
    const album = active ? getSoundtrackAlbums(active).find((item) => item.id === id) : null;
    if (!active || !album) return;
    setPendingDeletion({ type: "album", soundtrackId: active.id, id, name: displayName || album.name });
  }
  function confirmDeleteSoundtrackAlbum(soundtrackId: string, id: string) {
    if (!active || active.id !== soundtrackId) return;
    patchActive((item) => {
      const albums = getSoundtrackAlbums(item);
      const target = albums.find((album) => album.id === id);
      if (!target) return item;
      const playlistLinks = getSoundtrackPlaylistLinks(item);
      const removedTrackIds = new Set(item.tracks
        .filter((track) => getTrackAlbumId(track, albums, playlistLinks) === id)
        .map((track) => track.id));
      const remainingTracks = item.tracks.filter((track) => !removedTrackIds.has(track.id));
      const remainingPlaylistLinks = playlistLinks.filter((url) => url !== target.playlistUrl);
      const referencesDeletedTrack = (key: string) => {
        const parts = key.split(":");
        return parts.some((part, index) => part === "track" && removedTrackIds.has(parts[index + 1] || ""));
      };
      const nextSoundtrack = {
        ...item,
        albums: (item.albums || []).filter((album) => album.id !== id),
        trackOrder: item.trackOrder?.filter((trackId) => !removedTrackIds.has(trackId)),
        playlistLinks: remainingPlaylistLinks,
        listeningUrl: remainingPlaylistLinks[0] || "",
        albumOrder: (item.albumOrder || albums.map((album) => album.id)).filter((albumId) => albumId !== id),
        storyItems: item.storyItems.map((storyItem) => ({
          ...storyItem,
          trackIds: storyItem.trackIds.filter((trackId) => !removedTrackIds.has(trackId)),
        })),
        boardPositions: Object.fromEntries(Object.entries(item.boardPositions || {}).filter(([key]) => !referencesDeletedTrack(key))),
        boardEdgeLabels: Object.fromEntries(Object.entries(item.boardEdgeLabels || {}).filter(([key]) => !referencesDeletedTrack(key))),
      };
      const nextAlbums = getSoundtrackAlbums(nextSoundtrack);
      return {
        ...nextSoundtrack,
        tracks: renumberTracksByAlbum(
          remainingTracks.map((track) => ({
            ...track,
            relatedTrackIds: (track.relatedTrackIds || []).filter((relatedId) => !removedTrackIds.has(relatedId)),
          })),
          nextAlbums,
          remainingPlaylistLinks,
        ),
      };
    });
    showToast("Album and its tracks deleted");
  }
  function reorderLibrarySoundtracks(orderedSoundtrackIds: string[]) {
    const orderById = new Map(orderedSoundtrackIds.map((id, index) => [id, index + 1]));
    setSoundtracks((all) => all.map((item) => {
      const userLibraryOrder = orderById.get(item.id);
      return userLibraryOrder === undefined ? item : { ...item, userLibraryOrder };
    }));
  }
  async function addSoundtrackAlbum(name: string, playlistUrl: string, requestedOrder: number, composers: string[], description: string, shouldImportTracks = false, textEdited = false): Promise<boolean> {
    const cleanName = name.trim();
    if (!active || !cleanName) return false;
    const cleanUrl = playlistUrl.trim();
    if (cleanUrl && getSoundtrackAlbums(active).some((album) => album.playlistUrl === cleanUrl)) {
      showToast("That album or playlist is already in this soundtrack");
      return false;
    }
    let importedTracks: Track[] = [];
    if (shouldImportTracks && cleanUrl) {
      if (!session || offlineMode) throw new Error("Playlist track import needs an online, signed-in session.");
      const { data, error: importError } = await supabase.functions.invoke("import-playlist", { body: { url: cleanUrl } });
      if (importError) {
        let message = importError.message;
        const response = (importError as Error & { context?: Response }).context;
        if (response instanceof Response) {
          try {
            const body = await response.clone().json();
            if (typeof body?.error === "string") message = body.error;
          } catch {
            // Keep the function client's message when its response is not JSON.
          }
        }
        throw new Error(message);
      }
      if (data?.error) throw new Error(data.error);

      const existingPlaylistTracks = active.tracks.filter((track) =>
        normalizeListeningUrl(getTrackPlaylistUrl(track, getSoundtrackPlaylistLinks(active))) === normalizeListeningUrl(cleanUrl),
      );
      const existingUrls = new Set(existingPlaylistTracks.map((track) => normalizeListeningUrl(track.listeningUrl)));
      const existingNames = new Set(existingPlaylistTracks.map((track) => `${track.name.trim().toLowerCase()}|${track.composers.map((composer) => composer.trim().toLowerCase()).sort().join(",")}`));
      let nextNumber = existingPlaylistTracks.reduce((highest, track) => Math.max(highest, track.trackNumber || 0), 0) + 1;
      for (const entry of (data?.tracks || []) as Array<{ name: string; composers: string[]; listeningUrl: string; trackNumber?: number }>) {
        const uniqueUrl = normalizeListeningUrl(entry.listeningUrl);
        const uniqueName = `${entry.name.trim().toLowerCase()}|${entry.composers.map((composer) => composer.trim().toLowerCase()).sort().join(",")}`;
        if ((uniqueUrl && existingUrls.has(uniqueUrl)) || existingNames.has(uniqueName)) continue;
        existingUrls.add(uniqueUrl);
        existingNames.add(uniqueName);
        importedTracks.push({
          id: uid(),
          name: entry.name,
          trackType: inferTrackTypeFromAlbumName(cleanName),
          composers: entry.composers || [],
          description: "",
          trackNumber: Number(entry.trackNumber) > 0 ? Number(entry.trackNumber) : nextNumber,
          albumId: "",
          playlistUrl: cleanUrl,
          listeningUrl: entry.listeningUrl,
          motifAppearances: [],
        });
        nextNumber += 1;
      }
    }
    const id = uid();
    if (textEdited) pendingTextEditIds.current.add(active.id);
    importedTracks = importedTracks.map((track) => ({ ...track, albumId: id }));
    patchActive((item) => ({
      ...item,
      albums: [...(item.albums || []), { id, name: cleanName, composers, description, ...(cleanUrl ? { playlistUrl: cleanUrl } : {}) }],
      tracks: [...item.tracks, ...importedTracks],
      ...(importedTracks.length ? { boardPositions: placeImportedTracksOnBoard(item, importedTracks) } : {}),
      trackOrder: [...(item.trackOrder || item.tracks.map((track) => track.id)), ...importedTracks.map((track) => track.id)],
      albumOrder: (() => {
        const order = getSoundtrackAlbums(item).map((album) => album.id);
        const insertionIndex = Math.max(0, Math.min(order.length, Math.floor(requestedOrder) - 1));
        order.splice(insertionIndex, 0, id);
        return order;
      })(),
      ...(cleanUrl ? { playlistLinks: [...new Set([...getSoundtrackPlaylistLinks(item), cleanUrl])] } : {}),
    }));
    const notice = importedTracks.length ? `Album created with ${importedTracks.length} imported tracks` : "Album created";
    if (shouldImportTracks && cleanUrl && !offlineMode) pendingSaveNotices.current.set(active.id, notice);
    else showToast(notice);
    return true;
  }
  function reorderItems(kind: "story" | "motifs", orderedIds: string[]) {
    patchActive((item) => {
      const collection = kind === "story" ? item.storyItems : item.leitmotifs;
      const byId = new Map(collection.map((entity) => [entity.id, entity]));
      const ordered = orderedIds
        .map((id) => byId.get(id))
        .filter((entity): entity is StoryItem | Leitmotif => Boolean(entity));
      return kind === "story"
        ? { ...item, storyItems: ordered as StoryItem[] }
        : { ...item, leitmotifs: ordered as Leitmotif[] };
    });
  }
  function requireSignIn(message: string) {
    if (offlineMode || session) return false;
    setAuthPrompt(message);
    setMobileNav(false);
    return true;
  }
  function openSignInPage() {
    if (offlineMode || session) return;
    setAuthPrompt("Sign in to your Soundtracker account.");
    setMobileNav(false);
    setAuthPageOpen(true);
  }
  function openModal(type: Modal, value: Entity | Soundtrack | null = null) {
    if (requireSignIn("Sign in or create an account to make and manage soundtracks.")) return;
    setEditing(value);
    setModal(type);
  }
  function showToast(message: string) {
    setCreatedItemNotice(null);
    setToast(message);
  }
  function reportPersistenceError(message: string, allowModerationToast = true) {
    if (/This text contains a word or phrase that is not allowed/i.test(message)) {
      if (allowModerationToast) {
        setAuthMessage("");
        showToast("This text contains a word or phrase that is not allowed.");
      } else {
        setAuthMessage("Could not save changes. Please try again.");
      }
      return;
    }
    setAuthMessage(message);
  }
  function openCreateItemPicker() {
    if (requireSignIn("Sign in or create an account to add items to your soundtracks.")) return;
    const editable = soundtracks.filter(canEdit);
    const preferred = active && canEdit(active) ? active.id : editable[0]?.id;
    setCreateItemSoundtrackId(preferred || "");
    setShowCreateItemPicker(true);
  }
  function startCreateItem(kind: "story" | "motif" | "track") {
    if (!createItemSoundtrackId) return;
    setEntitySoundtrackId(createItemSoundtrackId);
    setEditing(null);
    setModal(kind === "story" ? "story" : kind === "motif" ? "motif" : "track");
    setShowCreateItemPicker(false);
  }
  function saveSoundtrack(values: Partial<Soundtrack>, textEdited = false) {
    if (editing && "ownerId" in editing) {
      if (textEdited) pendingTextEditIds.current.add(editing.id);
      setSoundtracks((all) =>
        all.map((item) =>
          item.id === editing.id
            ? {
                ...item,
                ...values,
                ...(values.tracks?.some((track) => !item.tracks.some((existing) => existing.id === track.id))
                  ? { boardPositions: placeImportedTracksOnBoard(item, values.tracks.filter((track) => !item.tracks.some((existing) => existing.id === track.id))) }
                  : {}),
                tracks: renumberTracksByAlbum(
                  (values.tracks || item.tracks).map((track) => {
                    const previousLinks = (item.playlistLinks || []).filter(Boolean);
                    const oldLinks = previousLinks.length
                      ? previousLinks
                      : item.listeningUrl
                        ? [item.listeningUrl]
                        : [];
                    const nextLinks = (values.playlistLinks || []).filter(Boolean);
                    const playlistUrl = track.playlistUrl !== undefined
                      ? track.playlistUrl
                      : oldLinks.length === 1
                        ? oldLinks[0]
                        : "";
                    const oldIndex = oldLinks.indexOf(playlistUrl);
                    if (nextLinks.includes(playlistUrl)) return { ...track, playlistUrl, albumId: playlistUrl };
                    if (oldIndex >= 0 && oldLinks.length === nextLinks.length) {
                      const nextUrl = nextLinks[oldIndex] || "";
                      return { ...track, playlistUrl: nextUrl, albumId: nextUrl };
                    }
                    return oldIndex >= 0
                      ? { ...track, playlistUrl: "", albumId: "" }
                      : { ...track, playlistUrl, albumId: track.albumId };
                  }),
                  getSoundtrackAlbums({ ...item, ...values } as Soundtrack),
                  (values.playlistLinks || []).filter(Boolean),
                ),
                trackOrder: (() => {
                  const nextTracks = values.tracks || item.tracks;
                  const nextIds = new Set(nextTracks.map((track) => track.id));
                  const originalOrder = item.trackOrder || renumberTracksByAlbum(
                    item.tracks,
                    getSoundtrackAlbums(item),
                    getSoundtrackPlaylistLinks(item),
                  ).map((track) => track.id);
                  const retained = originalOrder.filter((id) => nextIds.has(id));
                  return [...retained, ...nextTracks.map((track) => track.id).filter((id) => !retained.includes(id))];
                })(),
                ...(offlineMode ? { visibility: "private" as const, collaborators: {} } : {}),
                updatedAt: new Date().toISOString(),
              }
            : item,
        ),
      );
      showToast("Soundtrack updated");
    } else {
      const item: Soundtrack = {
        id: uid(),
        ownerId: currentUser.id,
        ownerName: currentUser.name,
        name: values.name || "Untitled soundtrack",
        nameColor: values.nameColor,
        libraryOrder: soundtracks.filter(mine).reduce((highest, row) => Math.max(highest, row.libraryOrder || 0), 0) + 1,
        userLibraryOrder: soundtracks.reduce((highest, row) => Math.max(highest, row.userLibraryOrder || 0), 0) + 1,
        composers: values.composers || [],
        description: values.description || "",
        tags: values.tags || [],
        genreTags: values.genreTags || [],
        mediumTags: values.mediumTags || [],
        moodTags: values.moodTags || [],
        projectStatus: values.projectStatus || "in-progress",
        commentsEnabled: values.commentsEnabled !== false,
        listeningUrl: values.listeningUrl || "",
        playlistLinks: values.playlistLinks || [],
        visibility: offlineMode ? "private" : values.visibility || "private",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        collaborators: {},
        storyItems: [],
        leitmotifs: [],
        tracks: values.tracks || [],
        trackOrder: values.tracks?.map((track) => track.id) || [],
      };
      if (textEdited) pendingTextEditIds.current.add(item.id);
      setSoundtracks((all) => [...all, item]);
      setAboutOpen(false);
      setDownloadOpen(false);
      setProfileViewId(null);
      setProfileReturnId(null);
      setActiveId(item.id);
      setSection("tracks");
      setPage("library");
      showToast("Your soundtrack is ready to edit");
    }
    setModal(null);
  }
  function saveEntity(
    kind: "story" | "motif" | "track",
    value: Record<string, unknown>,
    textEdited = false,
  ) {
    const target = soundtracks.find(
      (item) => item.id === (entitySoundtrackId || activeId),
    );
    if (!target) return;
    if (textEdited) pendingTextEditIds.current.add(target.id);
    const collection =
      kind === "story"
        ? "storyItems"
        : kind === "motif"
          ? "leitmotifs"
          : "tracks";
    const id = editing && "id" in editing ? editing.id : uid();
    const albumToCreate = kind === "track" ? value.albumToCreate as SoundtrackAlbum | undefined : undefined;
    const existingAlbumForImport = albumToCreate?.playlistUrl
      ? getSoundtrackAlbums(target).find((album) => normalizeAlbumUrl(album.playlistUrl || "") === normalizeAlbumUrl(albumToCreate.playlistUrl || ""))
      : undefined;
    const albumAddedWithTrack = albumToCreate && !existingAlbumForImport
      ? albumToCreate
      : undefined;
    const targetWithTrackAlbum: Soundtrack = albumAddedWithTrack
      ? {
          ...target,
          albums: [...(target.albums || []), albumAddedWithTrack],
          playlistLinks: Array.from(new Set([...getSoundtrackPlaylistLinks(target), albumAddedWithTrack.playlistUrl || ""].filter(Boolean))),
          albumOrder: [...getSoundtrackAlbums(target).map((album) => album.id), albumAddedWithTrack.id],
        }
      : target;
    const entityValues = kind === "motif"
      ? Object.fromEntries(Object.entries(value).filter(([key]) => key !== "trackIds"))
      : kind === "track"
        ? Object.fromEntries(Object.entries(value).filter(([key]) => key !== "albumToCreate" && key !== "storyItemIds"))
        : value;
    const entity = { ...(editing || {}), ...entityValues, id } as Entity;
    let savedEntity = entity;
    let reorderedTracks: Track[] | null = null;
    if (kind === "track") {
      const playlistLinks = getSoundtrackPlaylistLinks(targetWithTrackAlbum);
      const albums = getSoundtrackAlbums(targetWithTrackAlbum);
      const previousTrack = targetWithTrackAlbum.tracks.find((track) => track.id === id);
      const previousAlbumId = previousTrack ? getTrackAlbumId(previousTrack, albums, playlistLinks) : "";
      const albumId = String("albumId" in entity ? entity.albumId || "" : "");
      const destinationAlbum = albums.find((album) => album.id === albumId);
      const playlistUrl = destinationAlbum?.playlistUrl || "";
      const remaining = targetWithTrackAlbum.tracks.filter((track) => track.id !== id);
      const previousGroup = sortTracksByNumber(remaining.filter((track) => getTrackAlbumId(track, albums, playlistLinks) === previousAlbumId));
      const destinationGroup = sortTracksByNumber(remaining.filter((track) => getTrackAlbumId(track, albums, playlistLinks) === albumId));
      const currentIndex = previousAlbumId === albumId
        ? sortTracksByNumber(targetWithTrackAlbum.tracks.filter((track) => getTrackAlbumId(track, albums, playlistLinks) === albumId)).findIndex((track) => track.id === id)
        : -1;
      const requestedNumber = Number(value.trackNumber);
      const numberToInsert = Number.isFinite(requestedNumber) && requestedNumber > 0
        ? Math.floor(requestedNumber)
        : currentIndex >= 0 ? currentIndex + 1 : destinationGroup.length + 1;
      const insertionIndex = Math.max(0, Math.min(destinationGroup.length, numberToInsert - 1));
      destinationGroup.splice(insertionIndex, 0, { ...(entity as Track), albumId, playlistUrl });
      const updatedTracksById = new Map<string, Track>();
      if (previousAlbumId !== albumId) {
        previousGroup.forEach((track, index) => updatedTracksById.set(track.id, {
          ...track,
          albumId: previousAlbumId,
          playlistUrl: albums.find((album) => album.id === previousAlbumId)?.playlistUrl || "",
          trackNumber: index + 1,
        }));
      }
      destinationGroup.forEach((track, index) => updatedTracksById.set(track.id, {
        ...track,
        playlistUrl,
        trackNumber: index + 1,
      }));
      savedEntity = updatedTracksById.get(id) as Track;
      reorderedTracks = target.tracks.map((track) => track.id === id
        ? savedEntity as Track
        : updatedTracksById.get(track.id) || track);
      if (!previousTrack) reorderedTracks.push(savedEntity as Track);
    }
    setSoundtracks((all) => all.map((item) => {
      if (item.id !== target.id) return item;
      const updated = {
        ...item,
        updatedAt: new Date().toISOString(),
        ...(albumAddedWithTrack ? {
          albums: targetWithTrackAlbum.albums,
          playlistLinks: targetWithTrackAlbum.playlistLinks,
          albumOrder: targetWithTrackAlbum.albumOrder,
          listeningUrl: targetWithTrackAlbum.listeningUrl || albumAddedWithTrack.playlistUrl || "",
        } : {}),
      };
      const rows = (reorderedTracks || [...updated[collection]]) as Entity[];
      const index = rows.findIndex((row) => row.id === id);
      if (index < 0) rows.push(savedEntity);
      else rows[index] = savedEntity;
      const next = { ...updated, [collection]: rows } as Soundtrack;
      if (kind === "story") {
        const story = entity as StoryItem;
        next.leitmotifs = next.leitmotifs.map((motif) => ({
          ...motif,
          storyItemIds: story.motifIds.includes(motif.id)
            ? Array.from(new Set([...motif.storyItemIds, story.id]))
            : motif.storyItemIds.filter((storyId) => storyId !== story.id),
        }));
      }
      if (kind === "motif") {
        const motif = entity as Leitmotif;
        next.storyItems = next.storyItems.map((story) => ({
          ...story,
          motifIds: motif.storyItemIds.includes(story.id)
            ? Array.from(new Set([...story.motifIds, motif.id]))
            : story.motifIds.filter((motifId) => motifId !== motif.id),
        }));
        const selectedTrackIds = Array.isArray(value.trackIds)
          ? value.trackIds as string[]
          : [];
        next.tracks = next.tracks.map((track) => {
          const existing = track.motifAppearances.find(
            (association) => association.leitmotifId === motif.id,
          );
          if (!selectedTrackIds.includes(track.id)) {
            return {
              ...track,
              motifAppearances: track.motifAppearances.filter(
                (association) => association.leitmotifId !== motif.id,
              ),
            };
          }
          return existing
            ? track
            : {
                ...track,
                motifAppearances: [
                  ...track.motifAppearances,
                  { leitmotifId: motif.id, appearances: [] },
                ],
              };
        });
      }
      if (kind === "track") {
        const selectedStoryIds = new Set(Array.isArray(value.storyItemIds) ? value.storyItemIds as string[] : []);
        next.storyItems = next.storyItems.map((story) => ({
          ...story,
          trackIds: selectedStoryIds.has(story.id)
            ? Array.from(new Set([...(story.trackIds || []), id]))
            : (story.trackIds || []).filter((trackId) => trackId !== id),
        }));
        const isNewTrack = !target.tracks.some((track) => track.id === id);
        const currentIds = new Set(next.tracks.map((track) => track.id));
        if (isNewTrack) {
          const startingOrder = target.trackOrder || renumberTracksByAlbum(
            target.tracks,
            getSoundtrackAlbums(target),
            getSoundtrackPlaylistLinks(target),
          ).map((track) => track.id);
          next.trackOrder = [
            ...startingOrder.filter((trackId) => currentIds.has(trackId)),
            id,
          ];
        } else if (target.trackOrder) {
          next.trackOrder = target.trackOrder.filter((trackId) => currentIds.has(trackId));
        }
        const selectedRelatedTrackIds = Array.isArray(value.relatedTrackIds)
          ? Array.from(new Set(value.relatedTrackIds as string[]))
              .filter((relatedId) => relatedId !== id && rows.some((row) => row.id === relatedId))
          : [];
        next.tracks = next.tracks.map((track) => {
          if (track.id === id) {
            return { ...track, relatedTrackIds: selectedRelatedTrackIds };
          }
          const relatedTrackIds = track.relatedTrackIds || [];
          return selectedRelatedTrackIds.includes(track.id)
            ? { ...track, relatedTrackIds: Array.from(new Set([...relatedTrackIds, id])) }
            : { ...track, relatedTrackIds: relatedTrackIds.filter((relatedId) => relatedId !== id) };
        });
      }
      return next;
    }));
    setModal(null);
    setEntitySoundtrackId(null);
    setAboutOpen(false);
    setDownloadOpen(false);
    if (editing) {
      if (detail?.id === savedEntity.id) setDetail(savedEntity);
      showToast("Changes saved");
    } else {
      setToast("");
      setCreatedItemNotice({
        entity: savedEntity,
        soundtrackId: target.id,
        soundtrackName: target.name,
      });
    }
  }
  function saveTrackMotifAppearance(
    trackId: string,
    motifId: string,
    appearances: TrackMotifAppearance[],
    textEdited = false,
  ) {
    const soundtrack = soundtracks.find((item) =>
      item.tracks.some((track) => track.id === trackId),
    );
    const track = soundtrack?.tracks.find((item) => item.id === trackId);
    if (!soundtrack || !track) return;
    if (textEdited) pendingTextEditIds.current.add(soundtrack.id);

    const updatedTrack: Track = {
      ...track,
      motifAppearances: track.motifAppearances.map((appearance) =>
        appearance.leitmotifId === motifId
          ? { leitmotifId: motifId, appearances }
          : appearance,
      ),
    };
    setSoundtracks((all) =>
      all.map((item) =>
        item.id === soundtrack.id
          ? {
              ...item,
              updatedAt: new Date().toISOString(),
              tracks: item.tracks.map((current) =>
                current.id === trackId ? updatedTrack : current,
              ),
            }
          : item,
      ),
    );
    setDetail((current) =>
      current && "motifAppearances" in current && current.id === trackId
        ? updatedTrack
        : current,
    );
    setAppearanceEditor(null);
    showToast("Leitmotif details saved");
  }
  function deleteEntity(kind: Section, id: string) {
    if (!active) return;
    setPendingDeletion({ type: "entity", section: kind, id });
  }
  function confirmDeleteEntity(kind: Section, id: string) {
    if (!active) return;
    const collection =
      kind === "story"
        ? "storyItems"
        : kind === "motifs"
          ? "leitmotifs"
          : "tracks";
    patchActive((item) => {
      const next = {
        ...item,
        [collection]: item[collection].filter((row) => row.id !== id),
      } as Soundtrack;
      if (kind === "tracks") {
        next.trackOrder = item.trackOrder?.filter((trackId) => trackId !== id);
        const playlistLinks = getSoundtrackPlaylistLinks(next);
        next.tracks = renumberTracksByAlbum(
          next.tracks,
          getSoundtrackAlbums(next),
          playlistLinks,
        );
      }
      if (kind === "story") {
        next.leitmotifs = next.leitmotifs.map((m) => ({
          ...m,
          storyItemIds: m.storyItemIds.filter((x) => x !== id),
        }));
        next.tracks = next.tracks.map((t) => ({
          ...t,
          motifAppearances: t.motifAppearances.filter(
            (x) => x.leitmotifId !== id,
          ),
        }));
      }
      if (kind === "motifs") {
        next.storyItems = next.storyItems.map((s) => ({
          ...s,
          motifIds: s.motifIds.filter((x) => x !== id),
        }));
        next.leitmotifs = next.leitmotifs.map((m) => ({
          ...m,
          storyItemIds: m.storyItemIds.filter((x) => x !== id),
          derivedFromIds: m.derivedFromIds.filter((x) => x !== id),
        }));
        next.tracks = next.tracks.map((t) => ({
          ...t,
          motifAppearances: t.motifAppearances.filter(
            (x) => x.leitmotifId !== id,
          ),
        }));
      }
      if (kind === "tracks")
        next.storyItems = next.storyItems.map((s) => ({
          ...s,
          trackIds: s.trackIds.filter((x) => x !== id),
        }));
      if (kind === "tracks")
        next.tracks = next.tracks.map((track) => ({
          ...track,
          relatedTrackIds: (track.relatedTrackIds || []).filter((relatedId) => relatedId !== id),
        }));
      return next;
    });
    setDetail(null);
    setDetailHistory([]);
    showToast("Item deleted");
  }
  function deleteSoundtrack(item: Soundtrack) {
    setPendingDeletion({ type: "soundtrack", item });
  }
  function confirmDeleteSoundtrack(item: Soundtrack) {
    setSoundtracks((all) => all.filter((st) => st.id !== item.id));
    if (!offlineMode) {
      supabase.from("soundtracker_soundtrack_documents").delete().eq("id", item.id).then(({ error }) => {
        if (error) setAuthMessage(`Could not delete soundtrack: ${error.message}`);
      });
    }
    setActiveId(null);
    setDetail(null);
    setDetailHistory([]);
    showToast("Soundtrack deleted");
  }
  function confirmPendingDeletion() {
    if (!pendingDeletion) return;
    const deletion = pendingDeletion;
    setPendingDeletion(null);
    if (deletion.type === "soundtrack") confirmDeleteSoundtrack(deletion.item);
    else if (deletion.type === "album") confirmDeleteSoundtrackAlbum(deletion.soundtrackId, deletion.id);
    else confirmDeleteEntity(deletion.section, deletion.id);
  }
  async function toggleFavorite(item: Soundtrack) {
    if (requireSignIn("Sign in or create an account to save favorite soundtracks.")) return;
    const wasFavorite = favoriteIds.includes(item.id);
    if (offlineMode) {
      setFavoriteIds((ids) => wasFavorite ? ids.filter((id) => id !== item.id) : [...ids, item.id]);
      showToast(wasFavorite ? "Removed from favorites" : "Added to favorites");
      return;
    }
    const result = wasFavorite
      ? await supabase.from("soundtracker_favorites").delete().eq("user_id", currentUser.id).eq("soundtrack_id", item.id)
      : await supabase.from("soundtracker_favorites").upsert({ user_id: currentUser.id, soundtrack_id: item.id });
    if (result.error) {
      setAuthMessage(`Could not update favorites: ${result.error.message}`);
      return;
    }
    setFavoriteIds((ids) => wasFavorite ? ids.filter((id) => id !== item.id) : [...ids, item.id]);
    showToast(
      wasFavorite
        ? "Removed from favorites"
        : "Added to favorites",
    );
  }
  function onImportFile(file?: File) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = {
          ...parseMarkdown(String(reader.result)),
          ownerId: currentUser.id,
          ownerName: currentUser.name,
          libraryOrder: soundtracks.filter(mine).reduce((highest, row) => Math.max(highest, row.libraryOrder || 0), 0) + 1,
          userLibraryOrder: soundtracks.reduce((highest, row) => Math.max(highest, row.userLibraryOrder || 0), 0) + 1,
        };
        setSoundtracks((all) => [...all, imported]);
        setActiveId(imported.id);
        setDetail(null);
        setDetailHistory([]);
        setPage("library");
        setSection("tracks");
        showToast("Imported as a new private soundtrack");
      } catch (error) {
        showToast(
          error instanceof Error ? error.message : "Could not import file",
        );
      }
    };
    reader.readAsText(file);
    if (fileRef.current) fileRef.current.value = "";
  }
  function importButton() {
    if (requireSignIn("Sign in or create an account to import soundtracks into your library.")) return;
    fileRef.current?.click();
  }

  async function signIn(values: AuthCredentials) {
    const { error } = await supabase.auth.signInWithPassword({ email: values.email, password: values.password });
    return error?.message || null;
  }

  async function requestPasswordReset(email: string) {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: appRedirectUrl(),
    });
    return error?.message || null;
  }

  async function signUp(values: AuthCredentials) {
    const { data, error } = await supabase.auth.signUp({
      email: values.email,
      password: values.password,
      options: {
        data: { username: values.username?.trim() },
        emailRedirectTo: appRedirectUrl(),
      },
    });
    if (!error && !data.session) {
      setSignupConfirmation({ email: values.email, firstSentAt: Date.now() });
    }
    return error?.message || null;
  }

  async function resendSignupConfirmation() {
    if (!signupConfirmation) return "Could not find the email address to resend to.";
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: signupConfirmation.email,
      options: { emailRedirectTo: appRedirectUrl() },
    });
    return error?.message || null;
  }

  async function saveProfile(values: { username: string; description: string; avatarColor: string; profileIsPublic: boolean }) {
    if (offlineMode) {
      const updatedProfile: UserProfile = {
        ...currentProfile,
        id: OFFLINE_USER_ID,
        username: values.username.trim(),
        description: values.description.trim() || null,
        avatar_color: values.avatarColor || null,
        profile_image_file_path: null,
      };
      setProfiles([updatedProfile]);
      setProfilePrivacy({ [OFFLINE_USER_ID]: values.profileIsPublic });
      setSoundtracks((all) => all.map((item) => item.ownerId === OFFLINE_USER_ID ? { ...item, ownerName: updatedProfile.username } : item));
      return;
    }
    const { data, error } = await supabase.from("profiles")
      .update({ username: values.username.trim(), description: values.description.trim() || null, avatar_color: values.avatarColor || null })
      .eq("id", currentUser.id)
      .select("id, username, description, profile_image_file_path, avatar_color")
      .single();
    if (error) {
      reportPersistenceError(`Could not save profile: ${error.message}`,
        values.username.trim() !== currentProfile.username || values.description.trim() !== (currentProfile.description || ""));
      throw error;
    }
    const { error: settingsError } = await supabase.from("soundtracker_profile_settings")
      .upsert({ user_id: currentUser.id, is_public: values.profileIsPublic, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (settingsError) {
      reportPersistenceError(`Could not save profile visibility: ${settingsError.message}`, false);
      throw settingsError;
    }
    setProfilePrivacy((all) => ({ ...all, [currentUser.id]: values.profileIsPublic }));
    setProfiles((all) => all.map((profile) => profile.id === currentUser.id ? data as UserProfile : profile));
    setSoundtracks((all) => all.map((item) => item.ownerId === currentUser.id ? { ...item, ownerName: values.username.trim() } : item));
  }

  async function requestPasswordChange() {
    const email = session?.user.email;
    if (!email) return "Could not find the email address for this account.";
    return requestPasswordReset(email);
  }

  async function saveNewPassword(password: string) {
    const { error } = await supabase.auth.updateUser({ password });
    return error?.message || null;
  }

  async function deleteAccount(email: string, password: string) {
    const accountEmail = session?.user.email;
    if (!session || !accountEmail) return "You must be signed in to delete your account.";
    if (email.trim().toLowerCase() !== accountEmail.toLowerCase()) {
      return "The email address does not match this account.";
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: accountEmail,
      password,
    });
    if (error) return "The password is incorrect.";
    if (!data.session) return "Could not verify your sign-in. Please try again.";

    const { error: deletionError } = await supabase.functions.invoke("delete-account", {
      headers: { Authorization: `Bearer ${data.session.access_token}` },
    });
    if (deletionError) return `Could not delete your account: ${deletionError.message}`;

    await supabase.auth.signOut({ scope: "local" });
    setAuthMessage("Your account and its soundtracks have been deleted.");
    return null;
  }
  function editCurrentEntity(kind: Section, entity: Entity) {
    openModal(
      kind === "story" ? "story" : kind === "motifs" ? "motif" : "track",
      entity,
    );
  }

  function sectionForEntity(entity: Entity): Section {
    if ("motifAppearances" in entity) return "tracks";
    if ("storyItemIds" in entity) return "motifs";
    return "story";
  }

  function openEntity(entity: Entity, orderedTrackIds?: string[], orderMode?: "albums" | "chronological") {
    setDetailHistory([]);
    setDetailReturnSection(section === "board" ? "board" : null);
    setDetail(entity);
    setSection(sectionForEntity(entity));
    if ("motifAppearances" in entity) {
      setTrackDetailOrderMode(orderMode || "chronological");
      const currentTrackIds = active?.tracks.map((track) => track.id) || [];
      const suppliedOrder = orderedTrackIds?.filter((id) => currentTrackIds.includes(id)) || [];
      const nextOrder = suppliedOrder.length
        ? suppliedOrder
        : active?.trackOrder?.filter((id) => currentTrackIds.includes(id)) || currentTrackIds;
      setTrackDetailOrder(nextOrder.includes(entity.id) ? nextOrder : [...nextOrder, entity.id]);
    } else {
      setTrackDetailOrder([]);
      setTrackDetailOrderMode("chronological");
    }
  }

  function stepTrackDetail(direction: -1 | 1) {
    if (!detail || !("motifAppearances" in detail) || trackDetailOrder.length < 2 || !active) return;
    const currentIndex = trackDetailOrder.indexOf(detail.id);
    if (currentIndex < 0) return;
    const nextIndex = (currentIndex + direction + trackDetailOrder.length) % trackDetailOrder.length;
    const nextTrack = active.tracks.find((track) => track.id === trackDetailOrder[nextIndex]);
    if (!nextTrack) return;
    setDetail(nextTrack);
    setSection("tracks");
  }

  function followEntityLink(entity: Entity) {
    if (detail) {
      setDetailHistory((history) => [...history, { entity: detail, section }]);
    } else {
      setDetailHistory([]);
    }
    setDetail(entity);
    setSection(sectionForEntity(entity));
    if ("motifAppearances" in entity) {
      const currentTrackIds = active?.tracks.map((track) => track.id) || [];
      setTrackDetailOrder((order) => {
        const validOrder = order.filter((id) => currentTrackIds.includes(id));
        const nextOrder = validOrder.length
          ? validOrder
          : active?.trackOrder?.filter((id) => currentTrackIds.includes(id)) || currentTrackIds;
        return nextOrder.includes(entity.id) ? nextOrder : [...nextOrder, entity.id];
      });
    }
  }

  function goBackFromEntity() {
    const previous = detailHistory[detailHistory.length - 1];
    if (!previous) {
      setDetail(null);
      setDetailHistory([]);
      if (detailReturnSection) {
        setSection(detailReturnSection);
        setDetailReturnSection(null);
      }
      return;
    }
    setDetail(previous.entity);
    setSection(previous.section);
    setDetailHistory((history) => history.slice(0, -1));
  }

  function navigateBreadcrumb(item: BreadcrumbItem) {
    if (item.target === "workspace") {
      openWorkspacePage("library");
      setSection("tracks");
      return;
    }
    if (item.target === "soundtrack") {
      setDetail(null);
      setDetailHistory([]);
      setDetailReturnSection(null);
      setSection("tracks");
      return;
    }
    if (item.target === "section" && item.section) {
      setDetail(null);
      setDetailHistory([]);
      setDetailReturnSection(null);
      setSection(item.section);
      return;
    }
    if (item.target === "history" && item.historyIndex !== undefined) {
      const previous = detailHistory[item.historyIndex];
      if (!previous) return;
      setDetail(previous.entity);
      setSection(previous.section);
      setDetailHistory(detailHistory.slice(0, item.historyIndex));
    }
  }

  function openCreatedItem() {
    if (!createdItemNotice) return;
    setAboutOpen(false);
    setDownloadOpen(false);
    setDetailReturnSection(null);
    setProfileViewId(null);
    setProfileReturnId(null);
    setActiveId(createdItemNotice.soundtrackId);
    setPage("library");
    setSection(sectionForEntity(createdItemNotice.entity));
    setDetail(createdItemNotice.entity);
    setDetailHistory([]);
    setCreatedItemNotice(null);
  }

  function openProfile(userId: string) {
    if (requireSignIn("Sign in or create an account to view your profile.")) return;
    setAboutOpen(false);
    setDownloadOpen(false);
    setSocialPage(null);
    setDetailReturnSection(null);
    setProfileReturnId(null);
    setProfileViewId(userId);
    setPage(userId === currentUser.id ? "library" : "explore");
    setActiveId(null);
    setDetail(null);
    setDetailHistory([]);
    setMobileNav(false);
  }

  function openWorkspacePage(nextPage: Page) {
    if (nextPage !== "explore" && requireSignIn("Sign in or create an account to access your personal library, favorites, and shared soundtracks.")) return;
    setAuthPrompt("");
    setAboutOpen(false);
    setDownloadOpen(false);
    setSocialPage(null);
    setDetailReturnSection(null);
    setProfileViewId(null);
    setProfileReturnId(null);
    setPage(nextPage);
    setActiveId(null);
    setDetail(null);
    setDetailHistory([]);
    setMobileNav(false);
  }

  function openAboutPage() {
    setAuthPrompt("");
    setDownloadOpen(false);
    setSocialPage(null);
    setDetailReturnSection(null);
    setAboutOpen(true);
    setProfileViewId(null);
    setProfileReturnId(null);
    setActiveId(null);
    setDetail(null);
    setDetailHistory([]);
    setMobileNav(false);
  }

  function openDownloadPage() {
    setAuthPrompt("");
    setDownloadOpen(true);
    setAboutOpen(false);
    setSocialPage(null);
    setDetailReturnSection(null);
    setProfileViewId(null);
    setProfileReturnId(null);
    setActiveId(null);
    setDetail(null);
    setDetailHistory([]);
    setMobileNav(false);
  }

  function openSocialPage(kind: SocialPageKind, contactId = "") {
    if (requireSignIn("Sign in or create an account to use community features.")) return;
    setAuthPrompt("");
    setSocialPage(kind);
    setSocialMessageTargetId(kind === "messages" ? contactId : "");
    if (kind === "notifications") setUnreadNotificationCount(0);
    setAboutOpen(false);
    setDownloadOpen(false);
    setProfileViewId(null);
    setProfileReturnId(null);
    setActiveId(null);
    setDetail(null);
    setDetailHistory([]);
    setMobileNav(false);
  }

  async function toggleFollow(targetId: string) {
    if (!session || targetId === session.user.id) return;
    const existingFollow = followRows.find((row) => row.follower_id === session.user.id && row.followed_id === targetId);
    const alreadyFollowing = Boolean(existingFollow);
    if (alreadyFollowing) {
      const { error } = await supabase.from("soundtracker_user_follows").delete().eq("follower_id", session.user.id).eq("followed_id", targetId);
      if (error) setToast(error.message);
      else setFollowRows((all) => all.filter((row) => !(row.follower_id === session.user.id && row.followed_id === targetId)));
    } else {
      const status = profilePrivacy[targetId] === false ? "pending" : "accepted";
      const { error } = await supabase.from("soundtracker_user_follows").insert({ follower_id: session.user.id, followed_id: targetId, status });
      if (error) setToast(error.message);
      else {
        setFollowRows((all) => [...all, { follower_id: session.user.id, followed_id: targetId, status }]);
        if (status === "pending") setToast("Follow request sent");
      }
    }
  }

  async function respondToFollowRequest(actorId: string, accept: boolean) {
    if (!session) return;
    const request = followRows.find((row) => row.follower_id === actorId && row.followed_id === session.user.id && row.status === "pending");
    if (!request) return;
    const result = accept
      ? await supabase.from("soundtracker_user_follows").update({ status: "accepted" }).eq("follower_id", actorId).eq("followed_id", session.user.id)
      : await supabase.from("soundtracker_user_follows").delete().eq("follower_id", actorId).eq("followed_id", session.user.id);
    if (result.error) setToast(result.error.message);
    else {
      setFollowRows((all) => accept
        ? all.map((row) => row === request ? { ...row, status: "accepted" } : row)
        : all.filter((row) => row !== request));
      setToast(accept ? "Follow request accepted" : "Follow request declined");
    }
  }

  async function toggleBlock(targetId: string) {
    if (!session || targetId === session.user.id) return;
    const isBlocked = blockedUserIds.includes(targetId);
    const result = isBlocked
      ? await supabase.from("soundtracker_user_blocks").delete().eq("blocker_id", session.user.id).eq("blocked_id", targetId)
      : await supabase.from("soundtracker_user_blocks").insert({ blocker_id: session.user.id, blocked_id: targetId });
    if (result.error) setToast(result.error.message);
    else setBlockedUserIds((all) => isBlocked ? all.filter((id) => id !== targetId) : [...all, targetId]);
  }

  async function reportContent(targetType: "user" | "soundtrack" | "comment" | "message", targetId: string) {
    if (!session) { openSignInPage(); return; }
    setReportTarget({ type: targetType, id: targetId });
    setReportReason("");
  }

  async function submitContentReport(event: React.FormEvent) {
    event.preventDefault();
    if (!session || !reportTarget || reportReason.trim().length < 2) return;
    const { error } = await supabase.from("soundtracker_content_reports").insert({ reporter_id: session.user.id, target_type: reportTarget.type, target_id: reportTarget.id, reason: reportReason.trim() });
    setReportTarget(null);
    setToast(error ? `Could not submit report: ${error.message}` : "Report sent to the Soundtracker moderation team.");
  }

  const pendingEntity = pendingDeletion?.type === "entity" && active
    ? pendingDeletion.section === "story"
      ? active.storyItems.find((item) => item.id === pendingDeletion.id)
      : pendingDeletion.section === "motifs"
        ? active.leitmotifs.find((item) => item.id === pendingDeletion.id)
        : active.tracks.find((item) => item.id === pendingDeletion.id)
    : null;
  const pendingDeletionName = pendingDeletion?.type === "soundtrack"
    ? pendingDeletion.item.name
    : pendingDeletion?.type === "album"
      ? pendingDeletion.name
      : pendingEntity?.name || "this item";

  if (!authReady) return <div className="auth-screen"><div className="auth-card">Connecting to Soundtracker…</div></div>;
  if (signupConfirmation && !offlineMode) return <SignupConfirmationPage
    email={signupConfirmation.email}
    firstSentAt={signupConfirmation.firstSentAt}
    onResend={resendSignupConfirmation}
    onBackToSignIn={() => {
      setSignupConfirmation(null);
      setAuthPrompt("Sign in to your Soundtracker account.");
      setAuthPageOpen(true);
    }}
  />;
  if (passwordRecovery) return <PasswordChangePage
    onSaveNewPassword={saveNewPassword}
    onComplete={() => setPasswordRecovery(false)}
  />;
  if (authPageOpen && !session && !offlineMode) return <AuthPage
    onSignIn={signIn}
    onSignUp={signUp}
    onRequestPasswordReset={requestPasswordReset}
    promptMessage={authPrompt || "Sign in or create an account to continue."}
    onCancel={() => setAuthPageOpen(false)}
  />;

  return (
    <div className={`app-shell${sidebarCollapsed ? " sidebar-collapsed" : ""}`}>
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
        <div className="brand">
          <span className="brand-mark">
            <AudioLines size={19} />
          </span>
          <span>Soundtracker</span>
          <button
            className="mobile-close icon-button"
            onClick={() => setMobileNav(false)}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>
        <div className="sidebar-create-actions">
          <button className="new-project" onClick={() => openModal("soundtrack")}>
            <Plus size={17} /> New soundtrack <span>⌘ N</span>
          </button>
          <button className="new-item-button" onClick={openCreateItemPicker}>
            <Plus size={16} /> New item
          </button>
        </div>
        <div className="nav-label">WORKSPACE</div>
        <nav className="side-nav">
          <button
            className={page === "library" && !active && !profileViewId && !aboutOpen && !downloadOpen && !socialPage ? "selected" : ""}
            onClick={() => openWorkspacePage("library")}
          >
            <Layers3 size={17} /> My library{" "}
            <span className="nav-count">
              {soundtracks.filter((s) => mine(s)).length}
            </span>
          </button>
          {!offlineMode && <button
            className={page === "explore" && !profileViewId && !aboutOpen && !downloadOpen && !socialPage ? "selected" : ""}
            onClick={() => openWorkspacePage("explore")}
          >
            <Globe2 size={17} /> Explore
          </button>}
          <button
            className={page === "favorites" && !profileViewId && !aboutOpen && !downloadOpen && !socialPage ? "selected" : ""}
            onClick={() => openWorkspacePage("favorites")}
          >
            <Heart size={17} /> Favorites
          </button>
          {!offlineMode && <button
            className={page === "shared" && !profileViewId && !aboutOpen && !downloadOpen && !socialPage ? "selected" : ""}
            onClick={() => openWorkspacePage("shared")}
          >
            <Share2 size={17} /> Shared with me
          </button>}
          {!offlineMode && session && <>
            <div className="nav-label social-nav-label">COMMUNITY</div>
            <button className={socialPage === "following" ? "selected" : ""} onClick={() => openSocialPage("following")}><Users size={17}/> Following</button>
            <button className={socialPage === "notifications" ? "selected" : ""} onClick={() => openSocialPage("notifications")}><Bell size={17}/> Notifications{unreadNotificationCount > 0 && <span className="nav-count">{unreadNotificationCount}</span>}</button>
            <button className={socialPage === "messages" ? "selected" : ""} onClick={() => openSocialPage("messages")}><MessageCircle size={17}/> Messages</button>
          </>}
          {!offlineMode && <button className={downloadOpen ? "selected" : ""} onClick={openDownloadPage}>
            <Download size={17} /> Download
          </button>}
          <button className={aboutOpen ? "selected" : ""} onClick={openAboutPage}>
            <Info size={17} /> About
          </button>
          {!offlineMode && session && isModerator && <button className={socialPage === "moderation" ? "selected" : ""} onClick={() => openSocialPage("moderation")}><Flag size={17}/> Moderation</button>}
        </nav>
        <div className="sidebar-spacer" />
        <div className="account">
          <button className="account-profile" onClick={() => !session && !offlineMode
            ? openSignInPage()
            : openProfile(currentUser.id)}>
            <div className="avatar" style={session || offlineMode ? profileAvatarStyle(currentProfile.avatar_color) : undefined}>
              {session || offlineMode ? profileInitials(currentUser.name) : <LogIn size={17} />}
            </div>
            <span className="account-copy">
              <strong>{session || offlineMode ? currentUser.name : "Sign in"}</strong>
              <span>{session || offlineMode ? "View profile" : "Save your soundtracks"}</span>
            </span>
          </button>
          {!offlineMode && session && <button className="logout-button" aria-label="Log out" title="Log out" onClick={() => supabase.auth.signOut()}>
            <LogOut size={17} />
            <span>Log out</span>
          </button>}
        </div>
      </aside>

      <main
        className={`main-area${active ? " has-active-soundtrack" : ""}`}
        style={{ "--soundtrack-accent": active?.nameColor || "#292929" } as CSSProperties}
      >
        <header className="topbar">
          <button
            className="mobile-menu icon-button"
            onClick={() => setMobileNav(true)}
            aria-label="Open navigation"
          >
            <Menu size={20} />
          </button>
          <button
            className="desktop-sidebar-toggle icon-button"
            onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
            aria-label={sidebarCollapsed ? "Show sidebar" : "Collapse sidebar"}
            title={sidebarCollapsed ? "Show sidebar" : "Collapse sidebar"}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
          <div className="breadcrumbs">
            {breadcrumbItems.map((item, index) => {
              const isCurrent = index === breadcrumbItems.length - 1;
              return (
                <span className="breadcrumb-entry" key={`${item.kind}-${index}`}>
                  {index > 0 && <ChevronRight size={14} />}
                  {isCurrent ? (
                    <strong className={`breadcrumb-${item.kind}`} style={{ color: item.nameColor }}>{item.label}</strong>
                  ) : (
                    <button
                      className={`breadcrumb-${item.kind} breadcrumb-button`}
                      style={{ color: item.nameColor }}
                      onClick={() => navigateBreadcrumb(item)}
                      title={`Go to ${item.label}`}
                    >
                      {item.label}
                    </button>
                  )}
                </span>
              );
            })}
          </div>
          <div className="top-actions">
            <button
              className="avatar top-avatar"
              style={session || offlineMode ? profileAvatarStyle(currentProfile.avatar_color) : undefined}
              title={session || offlineMode ? "View profile" : "Sign in"}
              aria-label={session || offlineMode ? "View profile" : "Sign in"}
              onClick={() => !session && !offlineMode
                ? openSignInPage()
                : openProfile(currentUser.id)}
            >
              {session || offlineMode ? profileInitials(currentUser.name) : <LogIn size={16} />}
            </button>
          </div>
        </header>

        {soundtrackSaveError && (
          <div className="soundtrack-save-error" role="alert">
            <span>{soundtrackSaveError} Your changes are still open in this session.</span>
            <button className="button button-outline" type="button" onClick={() => setSaveRetryVersion((version) => version + 1)}>Retry save</button>
          </div>
        )}

        {authPrompt && !session && !offlineMode && (
          <div className="guest-signin-prompt" role="status">
            <span>{authPrompt}</span>
            <button type="button" onClick={() => setAuthPageOpen(true)}>
              Sign in or create an account
            </button>
            <button
              type="button"
              className="guest-signin-dismiss"
              aria-label="Dismiss sign-in message"
              onClick={() => setAuthPrompt("")}
            >
              <X size={15} />
            </button>
          </div>
        )}

        {downloadOpen ? (
          <DownloadPage
            soundtracks={soundtracks}
            favoriteIds={favoriteIds}
            ownerId={currentUser.id}
            profile={currentProfile}
          />
        ) : aboutOpen ? <AboutPageCards /> : profileViewId ? viewedProfile ? (
          <ProfilePage
            profile={viewedProfile}
            email={profileViewId === currentUser.id ? session?.user.email || "" : ""}
            isOwnProfile={profileViewId === currentUser.id}
            soundtracks={soundtracks}
            favoriteIds={favoriteIds}
            onOpenSoundtrack={(item) => {
              setProfileReturnId(null);
              setProfileViewId(null);
              setDetailReturnSection(null);
              setActiveId(item.id);
              setSection("tracks");
              setDetail(null);
              setDetailHistory([]);
            }}
            onFavorite={toggleFavorite}
            onOpenProfile={openProfile}
            onSave={saveProfile}
            onRequestPasswordChange={requestPasswordChange}
            onDeleteAccount={deleteAccount}
            offlineMode={offlineMode}
            followerProfiles={profiles.filter((profile) => followRows.some((row) => row.status === "accepted" && row.followed_id === profileViewId && row.follower_id === profile.id) && !blockedUserIds.includes(profile.id))}
            followingProfiles={profiles.filter((profile) => followRows.some((row) => row.status === "accepted" && row.follower_id === profileViewId && row.followed_id === profile.id) && !blockedUserIds.includes(profile.id))}
            isFollowing={followRows.some((row) => row.status === "accepted" && row.follower_id === currentUser.id && row.followed_id === profileViewId)}
            isFollowRequested={followRows.some((row) => row.status === "pending" && row.follower_id === currentUser.id && row.followed_id === profileViewId)}
            profileIsPublic={profilePrivacy[profileViewId] !== false}
            isPrivateLocked={!((!profilePrivacyReady || profilePrivacy[profileViewId] !== false) || followRows.some((row) => row.status === "accepted" && row.follower_id === currentUser.id && row.followed_id === profileViewId) || profileViewId === currentUser.id)}
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode((enabled) => !enabled)}
            isBlocked={blockedUserIds.includes(profileViewId)}
            onToggleFollow={() => void toggleFollow(profileViewId)}
            onToggleBlock={() => void toggleBlock(profileViewId)}
            onReport={() => void reportContent("user", profileViewId)}
            onMessage={() => openSocialPage("messages", profileViewId)}
          />
        ) : <div className="content profile-loading">Loading profile…</div> : socialPage ? <SocialPage
          kind={socialPage}
          isModerator={isModerator}
          initialContactId={socialMessageTargetId}
          ownProfileColor={currentProfile.avatar_color}
          userId={currentUser.id}
          profiles={profiles.filter((profile) =>
            (socialPage === "moderation" && isModerator) ||
            (!blockedUserIds.includes(profile.id) && (
              profilePrivacy[profile.id] !== false ||
              followRows.some((row) => row.status === "accepted" && row.follower_id === currentUser.id && row.followed_id === profile.id)
            ))
          )}
          followedIds={followRows.filter((row) => row.follower_id === currentUser.id && row.status === "accepted").map((row) => row.followed_id)}
          soundtracks={soundtracks.filter((item) => socialPage === "moderation" && isModerator || !blockedUserIds.includes(item.ownerId))}
          favoriteIds={favoriteIds}
          onReport={reportContent}
          onNotify={showToast}
          onRespondFollowRequest={respondToFollowRequest}
          onOpenSoundtrack={(item, targetSection = "tracks") => { setSocialPage(null); setActiveId(item.id); setSection(targetSection); setDetail(null); setDetailHistory([]); }}
          onOpenEntity={(item, entity) => {
            setSocialPage(null);
            setActiveId(item.id);
            setDetailReturnSection(null);
            setDetailHistory([]);
            setDetail(entity);
            setSection(sectionForEntity(entity));
            if ("motifAppearances" in entity) {
              setTrackDetailOrderMode("chronological");
              setTrackDetailOrder(item.trackOrder?.length ? item.trackOrder : item.tracks.map((track) => track.id));
            }
          }}
          onOpenProfile={(userId) => { setSocialPage(null); openProfile(userId); }}
          onOpenMessageThread={(userId) => openSocialPage("messages", userId)}
        /> : <AppPageRouter
          page={page}
          popularCounts={popularCounts}
          offlineMode={offlineMode}
          currentUserId={currentUser.id}
          signedIn={Boolean(session)}
          profiles={profiles}
          onSignIn={openSignInPage}
          onNotify={showToast}
          onReport={reportContent}
          onOpenProfile={openProfile}
          onReorderTracks={reorderTracks}
          onReorderChronologicalTracks={reorderChronologicalTracks}
          onReorderSoundtracks={reorderLibrarySoundtracks}
          onReorderStoryItems={(ids) => reorderItems("story", ids)}
          onReorderLeitmotifs={(ids) => reorderItems("motifs", ids)}
          onAssociateBoardNodes={associateBoardNodes}
          onSaveBoardPositions={saveBoardPositions}
          onSetBoardEdgeLabel={saveBoardEdgeLabel}
          active={active}
          detail={detail}
          trackDetailOrder={trackDetailOrder}
          trackDetailOrderMode={trackDetailOrderMode}
          section={section}
          soundtracks={soundtracks}
          visibleSoundtracks={visibleSoundtracks}
          favoriteIds={favoriteIds}
          query={query}
          isMine={mine}
          canEdit={canEdit}
          canDelete={canDelete}
          onQueryChange={setQuery}
          onOpenSoundtrack={(item) => {
            setProfileReturnId(null);
            setProfileViewId(null);
            setDetailReturnSection(null);
            setActiveId(item.id);
            setSection("tracks");
            setDetail(null);
            setDetailHistory([]);
          }}
          onFavorite={toggleFavorite}
          onCreate={() => openModal("soundtrack")}
          onImport={importButton}
          onBackToList={() => {
            setActiveId(null);
            setDetail(null);
            setDetailHistory([]);
            setDetailReturnSection(null);
            if (profileReturnId) {
              setProfileViewId(profileReturnId);
              setProfileReturnId(null);
            }
          }}
          onBackFromEntity={goBackFromEntity}
          backLabel={detailHistory[detailHistory.length - 1]?.entity.name || (detailReturnSection ? sectionTitle(detailReturnSection).toLowerCase() : active?.name) || "soundtrack"}
          backLabelColor={detailHistory[detailHistory.length - 1]?.entity.nameColor || active?.nameColor}
          onToggleFavorite={toggleFavorite}
          onEditSoundtrack={(item) => openModal("soundtrack", item)}
          onCopyLink={() => void copyCurrentLink()}
          onShare={() => openModal("share")}
          onDeleteSoundtrack={deleteSoundtrack}
          onChangeSection={(nextSection) => {
            setSection(nextSection);
            setDetail(null);
            setDetailHistory([]);
            setDetailReturnSection(null);
          }}
          onOpenEntity={openEntity}
          onStepTrackDetail={stepTrackDetail}
          onNavigateEntity={followEntityLink}
          onEditEntity={editCurrentEntity}
          onEditTrackMotif={(motifId) => {
            if (detail && "motifAppearances" in detail) {
              setAppearanceEditor({ trackId: detail.id, motifId });
            }
          }}
          onDeleteEntity={deleteEntity}
          onAddEntity={(entitySection) =>
            openModal(
              entitySection === "story"
                ? "story"
                : entitySection === "motifs"
                  ? "motif"
                  : "track",
            )
          }
          canImportPlaylistTracks={Boolean(session) && !offlineMode}
          onAddAlbum={addSoundtrackAlbum}
          onEditAlbum={editSoundtrackAlbum}
          onDeleteAlbum={deleteSoundtrackAlbum}
          onReorderAlbums={reorderSoundtrackAlbums}
        />}
      </main>
      <input
        ref={fileRef}
        type="file"
        accept=".md,.markdown,text/markdown,text/plain"
        hidden
        onChange={(e) => onImportFile(e.target.files?.[0])}
      />
      {modal && (
        <ModalView
          modal={modal}
          editing={editing}
          active={soundtracks.find((item) => item.id === (entitySoundtrackId || activeId)) || null}
          onClose={() => {
            setModal(null);
            setEntitySoundtrackId(null);
          }}
          onSaveSoundtrack={saveSoundtrack}
          canImportPlaylistTracks={Boolean(session) && !offlineMode}
          onSaveEntity={saveEntity}
          profiles={profiles.filter((profile) => profile.id !== currentUser.id)}
          onImport={onImportFile}
          onPickImport={importButton}
          onShare={async (collaborators) => {
            if (!active) return;
            if (offlineMode) return;
            if (active.ownerId !== currentUser.id) {
              setAuthMessage("Only the soundtrack owner can manage access.");
              return;
            }
            const existing = Object.keys(active.collaborators || {});
            const nextIds = Object.keys(collaborators);
            const removals = existing.filter((id) => !nextIds.includes(id));
            const updates = nextIds.map((userId) => ({ soundtrack_id: active.id, user_id: userId, permission: collaborators[userId], granted_by: currentUser.id }));
            const removed = removals.length
              ? await supabase.from("soundtracker_document_access").delete().eq("soundtrack_id", active.id).in("user_id", removals)
              : { error: null };
            const saved = updates.length
              ? await supabase.from("soundtracker_document_access").upsert(updates)
              : { error: null };
            if (removed.error || saved.error) {
              setAuthMessage(`Could not update sharing access: ${(removed.error || saved.error)?.message}`);
              return;
            }
            patchActive((item) => ({ ...item, collaborators }));
            setModal(null);
            showToast("Sharing access updated");
          }}
        />
      )}
      {pendingDeletion && (
        <div className="modal-backdrop" onClick={() => setPendingDeletion(null)}>
          <section
            className="modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-confirmation-title"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => { if (event.key === "Escape") setPendingDeletion(null); }}
          >
            <div className="modal-head">
              <div>
                <div className="eyebrow muted-eyebrow">DELETE {pendingDeletion.type === "soundtrack" ? "SOUNDTRACK" : pendingDeletion.type === "album" ? "ALBUM" : "ITEM"}</div>
                <h2 id="delete-confirmation-title">Delete {pendingDeletion.type === "soundtrack" ? "soundtrack" : pendingDeletion.type === "album" ? "album" : "item"}?</h2>
              </div>
              <button className="icon-button" type="button" onClick={() => setPendingDeletion(null)} aria-label="Close">
                <X size={20} />
              </button>
            </div>
            <div className="modal-form">
              <p className="modal-intro delete-confirmation-copy">
                {pendingDeletion.type === "soundtrack"
                  ? `“${pendingDeletionName}” and all of its pages will be deleted. This cannot be undone.`
                  : pendingDeletion.type === "album"
                    ? `“${pendingDeletionName}” and all tracks in it will be permanently deleted. This cannot be undone.`
                    : `“${pendingDeletionName}” will be permanently deleted and its associations removed. This cannot be undone.`}
              </p>
              <div className="modal-footer">
                <button className="button button-outline" type="button" onClick={() => setPendingDeletion(null)}>
                  Cancel
                </button>
                <button className="button button-danger" type="button" onClick={confirmPendingDeletion}>
                  <Trash2 size={15} /> Delete
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
      {reportTarget && <div className="modal-backdrop" onClick={() => setReportTarget(null)}>
        <section className="modal" role="dialog" aria-modal="true" aria-labelledby="report-title" onClick={(event) => event.stopPropagation()}>
          <div className="modal-head"><div><div className="eyebrow muted-eyebrow">COMMUNITY SAFETY</div><h2 id="report-title">Report {reportTarget.type}</h2></div><button className="icon-button" type="button" onClick={() => setReportTarget(null)} aria-label="Close"><X size={18}/></button></div>
          <form className="modal-form" onSubmit={submitContentReport}>
            <p className="modal-intro">Tell the moderation team what concerns you. Reports are private.</p>
            <Field label="Reason *"><textarea className="report-reason-input" required minLength={2} rows={1} value={reportReason} onChange={(event) => {
              setReportReason(event.target.value);
              const field = event.currentTarget;
              field.style.height = "auto";
              const maxHeight = 180;
              field.style.height = `${Math.min(field.scrollHeight, maxHeight)}px`;
              field.style.overflowY = field.scrollHeight > maxHeight ? "auto" : "hidden";
            }} placeholder="Spam, harassment, or other concern" /></Field>
            <div className="modal-footer"><button className="button button-ghost" type="button" onClick={() => setReportTarget(null)}>Cancel</button><button className="button button-primary" type="submit"><Flag size={15}/> Submit report</button></div>
          </form>
        </section>
      </div>}
      {appearanceEditor && appearanceTrack && appearanceMotif && (
        <TrackMotifAppearanceEditor
          trackName={appearanceTrack.name}
          trackNameColor={appearanceTrack.nameColor}
          motifName={appearanceMotif.name}
          motifNameColor={appearanceMotif.nameColor}
          initialAppearances={appearanceValues}
          onClose={() => setAppearanceEditor(null)}
          onSave={(values, textEdited) =>
            saveTrackMotifAppearance(
              appearanceEditor.trackId,
              appearanceEditor.motifId,
              values,
              textEdited,
            )
          }
        />
      )}
      {showCreateItemPicker && (
        <CreateItemPicker
          soundtracks={soundtracks.filter(canEdit)}
          selectedId={createItemSoundtrackId}
          onSelect={setCreateItemSoundtrackId}
          onClose={() => setShowCreateItemPicker(false)}
          onCreate={startCreateItem}
          onCreateSoundtrack={() => {
            setShowCreateItemPicker(false);
            openModal("soundtrack");
          }}
        />
      )}
      {createdItemNotice ? (
        <div className="toast toast-action" role="status">
          <button className="toast-action-link" onClick={openCreatedItem}>
            <Check size={16} />
            <span>
              <strong style={{ color: createdItemNotice.entity.nameColor }}>{createdItemNotice.entity.name}</strong>
              <small>Created in {createdItemNotice.soundtrackName} · Open page</small>
            </span>
            <ArrowRight size={16} />
          </button>
          <button
            className="toast-dismiss"
            onClick={() => setCreatedItemNotice(null)}
            aria-label="Dismiss notification"
          >
            <X size={15} />
          </button>
        </div>
      ) : toast ? (
        <div className="toast">
          {toast !== "That item was deleted." && <Check size={16} />}
          {toast}
        </div>
      ) : null}
      {authMessage && <button className="toast auth-toast" onClick={() => setAuthMessage("")}>{authMessage}<X size={14} /></button>}
    </div>
  );
}

export default App;

function CreateItemPicker({
  soundtracks,
  selectedId,
  onSelect,
  onClose,
  onCreate,
  onCreateSoundtrack,
}: {
  soundtracks: Soundtrack[];
  selectedId: string;
  onSelect: (id: string) => void;
  onClose: () => void;
  onCreate: (kind: "story" | "motif" | "track") => void;
  onCreateSoundtrack: () => void;
}) {
  const [itemKind, setItemKind] = useState<"story" | "motif" | "track">("track");

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal create-item-modal" onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <div>
            <div className="eyebrow muted-eyebrow">SOUNDTRACK PAGES</div>
            <h2>Create a new item</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <div className="modal-form">
          {soundtracks.length ? (
            <>
              <label className="field">
                <span>Soundtrack</span>
                <select value={selectedId} onChange={(event) => onSelect(event.target.value)}>
                  {soundtracks.map((soundtrack) => (
                    <option key={soundtrack.id} value={soundtrack.id} style={{ color: soundtrack.nameColor }}>
                      {soundtrack.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Item type</span>
                <select value={itemKind} onChange={(event) => setItemKind(event.target.value as typeof itemKind)}>
                  <option value="track">Track</option>
                  <option value="motif">Leitmotif</option>
                  <option value="story">Story item</option>
                </select>
              </label>
              <div className="modal-footer">
                <button className="create-item-secondary" onClick={onClose}>Cancel</button>
                <button className="create-item-primary" onClick={() => onCreate(itemKind)}>
                  Create <ArrowRight size={15} />
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="modal-intro">
                Create a soundtrack first, then you can add story items, leitmotifs, and tracks to it.
              </p>
              <div className="modal-footer">
                <button className="create-item-secondary" onClick={onClose}>Cancel</button>
                <button className="create-item-primary" onClick={onCreateSoundtrack}>New soundtrack</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function navTitle(page: Page) {
  return {
    library: "My library",
    explore: "Explore",
    favorites: "Favorites",
    shared: "Shared with me",
  }[page];
}

function sectionTitle(section: Section) {
  return section === "story" ? "Story items" : section === "motifs" ? "Leitmotifs" : section === "board" ? "Whiteboard" : section === "activity" ? "Recent contributions" : "Tracks";
}

function ModalView({
  modal,
  editing,
  active,
  onClose,
  onSaveSoundtrack,
  canImportPlaylistTracks,
  onSaveEntity,
  onShare,
  profiles,
}: {
  modal: Exclude<Modal, null>;
  editing: Entity | Soundtrack | null;
  active: Soundtrack | null;
  onClose: () => void;
  onSaveSoundtrack: (values: Partial<Soundtrack>, textEdited?: boolean) => void;
  canImportPlaylistTracks: boolean;
  onSaveEntity: (
    kind: "story" | "motif" | "track",
    value: Record<string, unknown>,
    textEdited?: boolean,
  ) => void;
  onImport: (file?: File) => void;
  onPickImport: () => void;
  onShare: (users: Record<string, "view" | "comment" | "edit">) => void;
  profiles: UserProfile[];
}) {
  const textEdited = useRef(false);
  const soundtrackEditing =
    modal === "soundtrack" && editing && "ownerId" in editing
      ? (editing as Soundtrack)
      : null;
  const [name, setName] = useState(soundtrackEditing?.name || "");
  const [nameColor, setNameColor] = useState(
    (editing && "nameColor" in editing ? editing.nameColor : "") || "",
  );
  const [composers, setComposers] = useState(
    soundtrackEditing?.composers.join(", ") || "",
  );
  const [description, setDescription] = useState(
    soundtrackEditing?.description || "",
  );
  const [tagsText, setTagsText] = useState((soundtrackEditing?.tags || []).join(", "));
  const [genresText, setGenresText] = useState((soundtrackEditing?.genreTags || []).join(", "));
  const [mediumsText, setMediumsText] = useState((soundtrackEditing?.mediumTags || []).join(", "));
  const [moodsText, setMoodsText] = useState((soundtrackEditing?.moodTags || []).join(", "));
  const [projectStatus, setProjectStatus] = useState<"in-progress" | "complete">(soundtrackEditing?.projectStatus || "in-progress");
  const [commentsEnabled, setCommentsEnabled] = useState(soundtrackEditing?.commentsEnabled !== false);
  const [playlistLinks, setPlaylistLinks] = useState<string[]>(() => {
    const savedLinks = soundtrackEditing?.playlistLinks?.filter(Boolean) || [];
    return savedLinks.length
      ? savedLinks
      : soundtrackEditing?.listeningUrl
        ? [soundtrackEditing.listeningUrl]
        : [""];
  });
  const [playlistLinkNames, setPlaylistLinkNames] = useState<Record<string, string>>(() =>
    Object.fromEntries((soundtrackEditing?.albums || [])
      .filter((album) => album.playlistUrl && album.name)
      .map((album) => [album.playlistUrl!, album.name])),
  );
  const playlistLinksKey = playlistLinks.map((link) => link.trim()).filter(Boolean).join("\n");
  useEffect(() => {
    const links = playlistLinks.map((link) => link.trim()).filter(Boolean);
    if (!links.length) return;
    let cancelled = false;
    setPlaylistLinkNames((current) => Object.fromEntries(links.map((url) => [
      url,
      soundtrackEditing?.albums?.find((album) => album.playlistUrl === url)?.name || current[url] || "Looking up name…",
    ])));
    const timer = window.setTimeout(() => {
      void Promise.all(links.map(async (url) => {
        const savedName = soundtrackEditing?.albums?.find((album) => album.playlistUrl === url)?.name;
        const detectedName = savedName || await getListeningLinkTitle(url);
        const fallbackName = listeningLinkName(url);
        return [url, detectedName || (fallbackName === "Open listening link" ? "Name unavailable" : fallbackName)] as const;
      })).then((entries) => {
        if (!cancelled) setPlaylistLinkNames(Object.fromEntries(entries));
      });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [playlistLinksKey, soundtrackEditing]);
  const [pendingPlaylistImport, setPendingPlaylistImport] = useState<string[]>([]);
  const [importingPlaylistTracks, setImportingPlaylistTracks] = useState(false);
  const [visibility, setVisibility] = useState<Visibility>(
    soundtrackEditing?.visibility || "private",
  );
  const [entityName, setEntityName] = useState(
    editing && "id" in editing && !("ownerId" in editing) ? editing.name : "",
  );
  const initialStoryType = editing && "type" in editing
    ? editing.type as StoryType
    : "Character";
  const [entityType, setEntityType] = useState<StoryType>(initialStoryType);
  const defaultEntityDescription = modal === "story"
    ? STORY_ITEM_DEFAULT_DESCRIPTIONS[entityType] || ""
    : modal === "motif"
      ? LEITMOTIF_DEFAULT_DESCRIPTION
      : modal === "track"
        ? TRACK_DEFAULT_DESCRIPTION
        : "";
  const existingEntityDescription = editing && "id" in editing && !("ownerId" in editing)
    ? editing.description
    : "";
  const [entityDescription, setEntityDescription] = useState<string>(existingEntityDescription);
  const [musicalKey, setMusicalKey] = useState(
    editing && "musicalKey" in editing ? editing.musicalKey || "" : "",
  );
  const [instruments, setInstruments] = useState(
    editing && "instruments" in editing ? (editing.instruments || []).join(", ") : "",
  );
  const [sheetMusicUrl, setSheetMusicUrl] = useState(
    editing && "derivedFromIds" in editing
      ? editing.sheetMusicUrl || editing.notationUrl || ""
      : "",
  );
  const [midiUrl, setMidiUrl] = useState(
    editing && "derivedFromIds" in editing ? editing.midiUrl || "" : "",
  );
  const [midiFileName, setMidiFileName] = useState(
    editing && "derivedFromIds" in editing ? editing.midiFileName || "" : "",
  );
  const [midiTempoBpm, setMidiTempoBpm] = useState(
    editing && "derivedFromIds" in editing && Number.isFinite(editing.midiTempoBpm)
      ? String(editing.midiTempoBpm)
      : "120",
  );
  const [midiBarCount, setMidiBarCount] = useState(
    editing && "derivedFromIds" in editing
      ? String(editing.midiBarCount ?? 4)
      : "4",
  );
  const [midiTimeNumerator, setMidiTimeNumerator] = useState(
    editing && "derivedFromIds" in editing
      ? String(editing.midiTimeNumerator ?? 4)
      : "4",
  );
  const [midiTimeDenominator, setMidiTimeDenominator] = useState(
    editing && "derivedFromIds" in editing
      ? String(editing.midiTimeDenominator ?? 4)
      : "4",
  );
  useEffect(() => {
    if (
      modal !== "motif" ||
      !editing ||
      !("derivedFromIds" in editing) ||
      Number.isFinite(editing.midiTempoBpm) ||
      !editing.midiUrl
    ) return;

    const controller = new AbortController();
    void fetch(editing.midiUrl, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Could not read MIDI tempo");
        return response.arrayBuffer();
      })
      .then(getMidiInitialTempoBpm)
      .then((tempo) => {
        if (!controller.signal.aborted) setMidiTempoBpm(String(tempo));
      })
      .catch(() => {
        // Keep the default tempo when an older MIDI source cannot be read.
      });
    return () => controller.abort();
  }, [modal, editing]);
  const trackPlaylistLinks = active ? getSoundtrackPlaylistLinks(active) : [];
  const trackAlbums = active ? getSoundtrackAlbums(active) : [];
  const trackPlaylistLinksKey = trackPlaylistLinks.join("\n");
  const [trackPlaylistTitles, setTrackPlaylistTitles] = useState<Record<string, string>>({});
  useEffect(() => {
    let cancelled = false;
    void Promise.all(trackPlaylistLinks.map(async (url) => [url, await getListeningLinkTitle(url) || ""] as const))
      .then((entries) => {
        if (!cancelled) setTrackPlaylistTitles(Object.fromEntries(entries.filter(([, title]) => title)));
      });
    return () => {
      cancelled = true;
    };
  }, [trackPlaylistLinksKey]);
  const nextTrackNumberForAlbum = (albumId: string) => {
    const tracks = (active?.tracks || []).filter((track) => getTrackAlbumId(track, trackAlbums, trackPlaylistLinks) === albumId);
    return tracks.reduce((highest, track) => Math.max(highest, track.trackNumber || 0), 0) + 1;
  };
  const albumTitle = (albumId: string) => {
    const album = trackAlbums.find((item) => item.id === albumId);
    return album?.playlistUrl ? trackPlaylistTitles[album.playlistUrl] || album.name : album?.name || "Unassigned";
  };
  const trackPickerName = (track: Track) => {
    const albumId = getTrackAlbumId(track, trackAlbums, trackPlaylistLinks);
    const playlistName = `${albumTitle(albumId)} · `;
    return `${playlistName}${track.trackNumber ? `${track.trackNumber}. ` : ""}${track.name}`;
  };
  const compareTrackOrder = (first: Track, second: Track) => {
    const firstIndex = trackAlbums.findIndex((album) => album.id === getTrackAlbumId(first, trackAlbums, trackPlaylistLinks));
    const secondIndex = trackAlbums.findIndex((album) => album.id === getTrackAlbumId(second, trackAlbums, trackPlaylistLinks));
    const albumOrder = (firstIndex < 0 ? trackAlbums.length : firstIndex) -
      (secondIndex < 0 ? trackAlbums.length : secondIndex);
    if (albumOrder) return albumOrder;
    if (first.trackNumber === null) return second.trackNumber === null ? 0 : 1;
    if (second.trackNumber === null) return -1;
    return first.trackNumber - second.trackNumber;
  };
  const initialTrackAlbumId = editing && "motifAppearances" in editing
    ? getTrackAlbumId(editing, trackAlbums, trackPlaylistLinks)
    : trackAlbums.length === 1 ? trackAlbums[0].id : "";
  const [trackAlbumId, setTrackAlbumId] = useState(initialTrackAlbumId);
  const nextTrackNumber = nextTrackNumberForAlbum(initialTrackAlbumId);
  const [trackNumber, setTrackNumber] = useState(
    editing && "trackNumber" in editing
      ? String(editing.trackNumber ?? "")
      : modal === "track"
        ? String(nextTrackNumber)
        : "",
  );
  const [trackType, setTrackType] = useState<TrackType>(
    editing && "motifAppearances" in editing ? editing.trackType || "Score" : "Score",
  );
  const [trackComposers, setTrackComposers] = useState(
    editing && "composers" in editing && !("ownerId" in editing)
      ? editing.composers.join(", ")
      : (trackAlbums.find((album) => album.id === initialTrackAlbumId)?.composers || active?.composers || []).join(", "),
  );
  const [trackLink, setTrackLink] = useState(
    editing && "listeningUrl" in editing && !("ownerId" in editing)
      ? editing.listeningUrl
      : "",
  );
  const [trackMetadataPrompt, setTrackMetadataPrompt] = useState<{
    url: string;
    title: string;
    composers: string[];
    album?: { name: string; url: string; composers: string[]; trackNumber?: number };
  } | null>(null);
  const [loadingTrackMetadata, setLoadingTrackMetadata] = useState(false);
  const [trackMetadataLookupError, setTrackMetadataLookupError] = useState("");
  const [newTrackAlbum, setNewTrackAlbum] = useState<SoundtrackAlbum | null>(null);
  const checkTrackLinkMetadata = async (rawUrl: string) => {
    const url = rawUrl.trim();
    if (modal !== "track" || editing || !url || trackMetadataPrompt?.url === url) return;
    setLoadingTrackMetadata(true);
    setTrackMetadataLookupError("");
    let metadata = await getListeningLinkMetadata(url);
    try {
      const parsedUrl = new URL(url);
      if (canImportPlaylistTracks && parsedUrl.hostname === "open.spotify.com" && parsedUrl.pathname.startsWith("/track/")) {
        const { data, error: functionError } = await supabase.functions.invoke("import-playlist", { body: { url, mode: "track" } });
        if (functionError) {
          let message = functionError.message;
          const response = (functionError as Error & { context?: Response }).context;
          if (response instanceof Response) {
            try {
              const body = await response.clone().json();
              if (typeof body?.error === "string") message = body.error;
            } catch {
              // Keep the function client's message if its response is not JSON.
            }
          }
          throw new Error(message);
        }
        if (data?.track) {
          metadata = {
            title: data.track.name || metadata?.title || "",
            composers: data.track.composers?.length
              ? data.track.composers
              : data.album?.composers?.length
                ? data.album.composers
                : metadata?.composers || [],
            imageUrl: metadata?.imageUrl,
            album: data.album ? {
              name: data.album.name,
              url: data.album.playlistUrl,
              composers: data.album.composers || [],
              trackNumber: data.track.trackNumber,
            } : metadata?.album,
          };
        }
      }
    } catch (cause) {
      const parsedUrl = (() => { try { return new URL(url); } catch { return null; } })();
      if (parsedUrl?.hostname === "open.spotify.com" && parsedUrl.pathname.startsWith("/track/")) {
        const details = cause instanceof Error ? cause.message : "Could not retrieve the Spotify track details.";
        setTrackMetadataLookupError(`Spotify album details could not be loaded. Check that the updated import-playlist Supabase function is deployed and configured. ${details}`);
      }
    }
    setLoadingTrackMetadata(false);
    if (metadata && (metadata.title || metadata.composers.length || metadata.album)) {
      setTrackMetadataPrompt({ url, title: metadata.title, composers: metadata.composers, album: metadata.album });
    }
  };
  const applyTrackMetadata = () => {
    if (!trackMetadataPrompt || trackLink.trim() !== trackMetadataPrompt.url) return;
    if (trackMetadataPrompt.title) setEntityName(trackMetadataPrompt.title);
    const importedAlbum = trackMetadataPrompt.album;
    const importedComposers = trackMetadataPrompt.composers.length
      ? trackMetadataPrompt.composers
      : importedAlbum?.composers || [];
    if (importedComposers.length) setTrackComposers(importedComposers.join(", "));
    if (importedAlbum?.name) {
      const existingAlbum = importedAlbum.url
        ? trackAlbums.find((album) => normalizeAlbumUrl(album.playlistUrl || "") === normalizeAlbumUrl(importedAlbum.url))
        : undefined;
      if (existingAlbum) {
        setNewTrackAlbum(null);
        setTrackAlbumId(existingAlbum.id);
        setTrackNumber(String(importedAlbum.trackNumber || nextTrackNumberForAlbum(existingAlbum.id)));
        setTrackType(inferTrackTypeFromAlbumName(albumTitle(existingAlbum.id)));
      } else {
        const newAlbum: SoundtrackAlbum = {
          id: uid(),
          name: importedAlbum.name,
          playlistUrl: importedAlbum.url,
          composers: importedAlbum.composers,
          description: "",
        };
        setNewTrackAlbum(newAlbum);
        setTrackAlbumId(newAlbum.id);
        setTrackNumber(String(importedAlbum.trackNumber || 1));
        setTrackType(inferTrackTypeFromAlbumName(newAlbum.name));
      }
    }
    setTrackMetadataPrompt(null);
  };
  const [selectedMotifs, setSelectedMotifs] = useState<string[]>(
    editing && "motifIds" in editing
      ? editing.motifIds
      : editing && "motifAppearances" in editing
        ? editing.motifAppearances.map((x) => x.leitmotifId)
        : [],
  );
  const [selectedRelatedTracks, setSelectedRelatedTracks] = useState<string[]>(
    editing && "motifAppearances" in editing
      ? (editing.relatedTrackIds || [])
      : [],
  );
  const [selectedTracks, setSelectedTracks] = useState<string[]>(
    editing && "derivedFromIds" in editing && active
      ? active.tracks
          .filter((track) =>
            track.motifAppearances.some(
              (association) => association.leitmotifId === editing.id,
            ),
          )
          .map((track) => track.id)
      : editing && "trackIds" in editing
        ? editing.trackIds
        : [],
  );
  const [selectedStories, setSelectedStories] = useState<string[]>(
    editing && "storyItemIds" in editing ? editing.storyItemIds
      : editing && "motifAppearances" in editing && active
        ? active.storyItems.filter((story) => (story.trackIds || []).includes(editing.id)).map((story) => story.id)
        : [],
  );
  const [derivedFrom, setDerivedFrom] = useState<string[]>(
    editing && "derivedFromIds" in editing ? editing.derivedFromIds : [],
  );
  const [grantUsers, setGrantUsers] = useState<Record<string, "view" | "comment" | "edit">>(
    active?.collaborators || {},
  );
  const [error, setError] = useState("");
  const [midiUploadError, setMidiUploadError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const midiFileInput = useRef<HTMLInputElement>(null);
  const paletteSoundtrack = modal === "soundtrack" ? soundtrackEditing : active;
  const colorUses = paletteSoundtrack
    ? [
        {
          name: `Soundtrack: ${paletteSoundtrack.name}`,
          color: modal === "soundtrack" ? nameColor : paletteSoundtrack.nameColor,
        },
        ...paletteSoundtrack.storyItems.map((item) => ({
          name: `Story item: ${item.name}`,
          color: item.nameColor,
        })),
        ...paletteSoundtrack.leitmotifs.map((item) => ({
          name: `Leitmotif: ${item.name}`,
          color: item.nameColor,
        })),
        ...paletteSoundtrack.tracks.map((item) => ({
          name: `Track: ${item.name}`,
          color: item.nameColor,
        })),
      ]
    : [];
  const soundtrackComposerOptions = Array.from(new Set([
    ...(active?.composers || []),
    ...(active?.tracks.flatMap((track) => track.composers) || []),
    ...(active?.albums?.flatMap((album) => album.composers || []) || []),
  ].map((composer) => composer.trim()).filter(Boolean)));
  const usedColorMap = new Map<string, string[]>();
  colorUses.forEach(({ name: colorName, color }) => {
    if (!color) return;
    const normalized = color.toLowerCase();
    usedColorMap.set(normalized, [
      ...(usedColorMap.get(normalized) || []),
      colorName,
    ]);
  });
  const usedColors = Array.from(usedColorMap, ([color, names]) => ({
    color,
    names,
  }));
  const saveSoundtrackForm = (tracks: Track[] = soundtrackEditing?.tracks || []) => {
    const savedLinks = playlistLinks.map((link) => link.trim()).filter(Boolean);
    onSaveSoundtrack({
      name: name.trim(),
      nameColor: nameColor || undefined,
      composers: composers
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean),
      description,
      tags: [...new Set(tagsText.split(",").map((tag) => tag.trim().replace(/^#/, "")).filter(Boolean))].slice(0, 12),
      genreTags: [...new Set(genresText.split(",").map((tag) => tag.trim()).filter(Boolean))].slice(0, 8),
      mediumTags: [...new Set(mediumsText.split(",").map((tag) => tag.trim()).filter(Boolean))].slice(0, 8),
      moodTags: [...new Set(moodsText.split(",").map((tag) => tag.trim()).filter(Boolean))].slice(0, 8),
      projectStatus,
      commentsEnabled,
      listeningUrl: savedLinks[0] || "",
      playlistLinks: savedLinks,
      tracks,
      visibility,
    }, textEdited.current);
  };
  const importPlaylistTracks = async () => {
    if (!canImportPlaylistTracks) {
      setError("Playlist track import needs an online, signed-in session.");
      return;
    }
    setImportingPlaylistTracks(true);
    setError("");
    const imported: Track[] = [...(soundtrackEditing?.tracks || [])];
    try {
      for (const url of pendingPlaylistImport) {
        const albumName = soundtrackEditing?.albums?.find((album) => album.playlistUrl === url)?.name
          || await getListeningLinkTitle(url)
          || listeningLinkName(url);
        const importedTrackType = inferTrackTypeFromAlbumName(albumName);
        const { data, error: importError } = await supabase.functions.invoke(
          "import-playlist",
          { body: { url } },
        );
        if (importError) {
          let message = importError.message;
          const response = (importError as Error & { context?: Response }).context;
          if (response instanceof Response) {
            try {
              const body = await response.clone().json();
              if (typeof body?.error === "string") message = body.error;
            } catch {
              // Keep the function client's message if its response is not JSON.
            }
          }
          throw new Error(message);
        }
        if (data?.error) throw new Error(data.error);
        const playlistTracks = imported.filter((track) =>
          getTrackPlaylistUrl(track, playlistLinks.filter(Boolean)) === url,
        );
        const existingUrls = new Set(playlistTracks.map((track) => normalizeListeningUrl(track.listeningUrl)));
        const existingNames = new Set(playlistTracks.map((track) => `${track.name.trim().toLowerCase()}|${track.composers.map((x) => x.trim().toLowerCase()).sort().join(",")}`));
        for (const item of (data?.tracks || []) as Array<{ name: string; composers: string[]; listeningUrl: string; trackNumber?: number }>) {
          const uniqueUrl = normalizeListeningUrl(item.listeningUrl);
          const uniqueName = `${item.name.trim().toLowerCase()}|${item.composers.map((x) => x.trim().toLowerCase()).sort().join(",")}`;
          if ((uniqueUrl && existingUrls.has(uniqueUrl)) || existingNames.has(uniqueName)) continue;
          existingUrls.add(uniqueUrl);
          existingNames.add(uniqueName);
          const playlistNumberedTracks = imported.filter((track) =>
            getTrackPlaylistUrl(track, playlistLinks.filter(Boolean)) === url,
          );
          const nextTrackNumber = playlistNumberedTracks.reduce(
            (highest, track) => Math.max(highest, track.trackNumber || 0),
            0,
          ) + 1;
          imported.push({
            id: uid(),
            name: item.name,
            trackType: importedTrackType,
            composers: item.composers,
            description: "",
            trackNumber: Number(item.trackNumber) > 0 ? Number(item.trackNumber) : nextTrackNumber,
            albumId: url,
            playlistUrl: url,
            listeningUrl: item.listeningUrl,
            motifAppearances: [],
          });
        }
      }
      setPendingPlaylistImport([]);
      saveSoundtrackForm(imported);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not import tracks from that playlist.");
    } finally {
      setImportingPlaylistTracks(false);
    }
  };
  const handleMidiFile = (file?: File) => {
    if (!file) return;
    setMidiUploadError("");
    if (!/\.midi?$/i.test(file.name)) {
      setError("Choose a .mid or .midi file.");
      return;
    }
    if (file.size > 1024 * 1024) {
      setMidiUploadError("MIDI files must be 1 MB or smaller.");
      setError("");
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== "string" || !reader.result.startsWith("data:")) {
        setError("Could not read that MIDI file.");
        return;
      }
      try {
        const midiTempo = getMidiInitialTempoBpm(await file.arrayBuffer());
        setMidiTempoBpm(String(midiTempo));
      } catch {
        setError("Could not read the tempo from that MIDI file.");
        return;
      }
      setMidiUrl(reader.result);
      setMidiFileName(file.name);
      setError("");
    };
    reader.onerror = () => setError("Could not read that MIDI file.");
    reader.readAsDataURL(file);
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (modal === "soundtrack") {
      if (!name.trim()) {
        setError("Give your soundtrack a name first.");
        return;
      }
      const savedLinks = playlistLinks.map((link) => link.trim()).filter(Boolean);
      const previouslySavedLinks = soundtrackEditing?.playlistLinks?.length
        ? soundtrackEditing.playlistLinks
        : soundtrackEditing?.listeningUrl
          ? [soundtrackEditing.listeningUrl]
          : [];
      const savedLinkSet = new Set(previouslySavedLinks.map(normalizeListeningUrl));
      const newLinks = savedLinks.filter((link) => !savedLinkSet.has(normalizeListeningUrl(link)));
      if (newLinks.length) {
        setPendingPlaylistImport(newLinks);
        return;
      }
      saveSoundtrackForm();
      return;
    }
    if (modal === "share") {
      onShare(grantUsers);
      return;
    }
    if (modal === "import") {
      const file = fileInput.current?.files?.[0];
      if (!file) {
        setError("Choose a Soundtracker Markdown file to import.");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const imported = parseMarkdown(String(reader.result));
          onSaveSoundtrack(imported);
        } catch (e) {
          setError(
            e instanceof Error ? e.message : "Could not read that file.",
          );
        }
      };
      reader.readAsText(file);
      return;
    }
    if (!entityName.trim()) {
      setError("Add a name for this page.");
      return;
    }
    if (modal === "track" && trackAlbums.length && !trackAlbums.some((album) => album.id === trackAlbumId) && newTrackAlbum?.id !== trackAlbumId) {
      setError("Choose which album or playlist this track belongs to.");
      return;
    }
    if (modal === "motif") {
      const barCount = Number(midiBarCount);
      const beatsPerBar = Number(midiTimeNumerator);
      const beatUnit = Number(midiTimeDenominator);
      const tempo = Number(midiTempoBpm);
      if (!Number.isFinite(tempo) || tempo <= 0) {
        setError("Enter a playback tempo greater than 0 BPM.");
        return;
      }
      if (!Number.isInteger(barCount) || barCount < 1 || barCount > 128) {
        setError("Enter a number of bars from 1 to 128.");
        return;
      }
      if (!Number.isInteger(beatsPerBar) || beatsPerBar < 1 || beatsPerBar > 16) {
        setError("The top number of the time signature must be from 1 to 16.");
        return;
      }
      if (![2, 4, 8, 16].includes(beatUnit)) {
        setError("Choose a time-signature beat value of 2, 4, 8, or 16.");
        return;
      }
    }
    if (modal === "story")
      onSaveEntity("story", {
        name: entityName.trim(),
        nameColor: nameColor || undefined,
        description: entityDescription,
        type: entityType,
        musicalKey,
        instruments: instruments
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
        motifIds: selectedMotifs,
        trackIds: selectedTracks,
        imageUrl: editing && "imageUrl" in editing ? editing.imageUrl : "",
      }, textEdited.current);
    if (modal === "motif")
      onSaveEntity("motif", {
        name: entityName.trim(),
        nameColor: nameColor || undefined,
        description: entityDescription,
        musicalKey,
        instruments: instruments
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
        sheetMusicUrl,
        midiUrl,
        midiFileName,
        midiTempoBpm: Number(midiTempoBpm),
        midiBarCount: Number(midiBarCount),
        midiTimeNumerator: Number(midiTimeNumerator),
        midiTimeDenominator: Number(midiTimeDenominator),
        storyItemIds: selectedStories,
        derivedFromIds: derivedFrom,
        trackIds: selectedTracks,
      }, textEdited.current);
    if (modal === "track")
      onSaveEntity("track", {
        name: entityName.trim(),
        nameColor: nameColor || undefined,
        trackType,
        description: entityDescription,
        musicalKey: musicalKey.split(",").map((key) => key.trim()).filter(Boolean).join(", "),
        albumId: trackAlbumId,
        playlistUrl: trackAlbums.find((album) => album.id === trackAlbumId)?.playlistUrl || (newTrackAlbum?.id === trackAlbumId ? newTrackAlbum.playlistUrl : "") || "",
        albumToCreate: newTrackAlbum?.id === trackAlbumId ? newTrackAlbum : undefined,
        trackNumber: trackNumber ? Number(trackNumber) : null,
        composers: trackComposers
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
        listeningUrl: trackLink,
        storyItemIds: selectedStories,
        relatedTrackIds: selectedRelatedTracks,
        motifAppearances: selectedMotifs.map((id) => {
          const existing =
            editing && "motifAppearances" in editing
              ? editing.motifAppearances.find(
                  (appearance) => appearance.leitmotifId === id,
                )
              : undefined;
          return (
            existing || {
              leitmotifId: id,
              appearances: [],
            }
          );
        }),
      }, textEdited.current);
  };
  const title =
    modal === "soundtrack"
      ? soundtrackEditing
        ? "Edit soundtrack"
        : "Create a soundtrack"
      : modal === "story"
        ? editing
          ? "Edit story item"
          : "New story item"
        : modal === "motif"
          ? editing
            ? "Edit leitmotif"
            : "New leitmotif"
          : modal === "track"
            ? editing
              ? "Edit track"
              : "Add a track"
            : modal === "share"
              ? "Share this soundtrack"
              : "Import a soundtrack";
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <div className="eyebrow muted-eyebrow">
              {modal === "soundtrack"
                ? "YOUR MUSICAL WORLD"
                : modal === "share"
                  ? "INVITE COLLABORATORS"
                  : "SOUNDTRACK DETAILS"}
            </div>
            <h2>{title}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <form onSubmit={submit} className="modal-form" onChangeCapture={(event) => {
          const input = event.target;
          if (input instanceof HTMLTextAreaElement ||
            (input instanceof HTMLInputElement && input.type === "text" && !input.closest(".color-picker-popover"))) {
            textEdited.current = true;
          }
        }}>
          {modal === "soundtrack" && (
            <>
              <Field label="Soundtrack name *">
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Test Soundtrack"
                />
              </Field>
              <Field label="Name color">
                <ColorPicker value={nameColor || "#222222"} onChange={setNameColor} usedColors={usedColors} />
              </Field>
              <Field label="Composer(s)" hint="Separate names with commas">
                <input
                  value={composers}
                  onChange={(e) => setComposers(e.target.value)}
                  placeholder="Composer name"
                />
              </Field>
              <Field label="Description">
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="The soundtrack for a story."
                  rows={4}
                />
              </Field>
              <Field label="Tags" hint="Separate topics with commas, up to 12 tags">
                <input value={tagsText} onChange={(event) => setTagsText(event.target.value)} placeholder="film, fantasy, orchestral" />
              </Field>
              <div className="social-discovery-fields">
                <Field label="Genre" hint="Separate with commas"><input value={genresText} onChange={(event) => setGenresText(event.target.value)} placeholder="fantasy, drama" /></Field>
                <Field label="Medium" hint="Separate with commas"><input value={mediumsText} onChange={(event) => setMediumsText(event.target.value)} placeholder="film, game, television" /></Field>
                <Field label="Mood" hint="Separate with commas"><input value={moodsText} onChange={(event) => setMoodsText(event.target.value)} placeholder="hopeful, eerie" /></Field>
              </div>
              <Field label="Project status"><select value={projectStatus} onChange={(event) => setProjectStatus(event.target.value as typeof projectStatus)}><option value="in-progress">In progress</option><option value="complete">Complete</option></select></Field>
              <Field label="Album / playlist links">
                <div className="playlist-link-list">
                  {playlistLinks.map((link, index) => (
                    <div className="playlist-link-row" key={`playlist-link-${index}`}>
                      <div className="playlist-link-input-wrap">
                        {link.trim() && <span className="playlist-link-name">{playlistLinkNames[link.trim()] || "Looking up name…"}</span>}
                        <input
                          type="url"
                          value={link}
                          onChange={(event) => setPlaylistLinks((all) => all.map((item, itemIndex) => itemIndex === index ? event.target.value : item))}
                          placeholder="https://open.spotify.com/album/…"
                        />
                      </div>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Remove playlist or album link ${index + 1}`}
                        title="Remove link"
                        onClick={() => setPlaylistLinks((all) => all.filter((_, itemIndex) => itemIndex !== index))}
                      >
                        <X size={15} />
                      </button>
                    </div>
                  ))}
                </div>
                <button type="button" className="button button-ghost playlist-add-link" onClick={() => setPlaylistLinks((all) => [...all, ""])}>
                  <Plus size={15} /> Add another link
                </button>
              </Field>
              <Field label="Visibility">
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as Visibility)}
                >
                  <option value="private">
                    Private — only you and invited people
                  </option>
                  <option value="public">Public — anyone can view</option>
                  <option value="open">Open — anyone can view and edit</option>
                </select>
              </Field>
              <Field label="Comments">
                <select value={commentsEnabled ? "enabled" : "disabled"} onChange={(event) => setCommentsEnabled(event.target.value === "enabled")}>
                  <option value="enabled">Enabled: anyone can comment</option>
                  <option value="disabled">Disabled: only the owner and invited commenters can comment</option>
                </select>
              </Field>
            </>
          )}
          {modal === "story" && (
            <>
              <Field label="Name *">
                <input
                  autoFocus
                  value={entityName}
                  onChange={(e) => setEntityName(e.target.value)}
                  placeholder="e.g. Character 1"
                />
              </Field>
              <Field label="Name color">
                <ColorPicker value={nameColor || "#222222"} onChange={setNameColor} usedColors={usedColors} />
              </Field>
              <Field label="Type">
                <select
                  value={entityType}
                  onChange={(e) => setEntityType(e.target.value as StoryType)}
                >
                  {["Character", "Setting", "Theme", "Other"].map((type) => (
                    <option key={type}>{type}</option>
                  ))}
                </select>
              </Field>
              <Field label="Description">
                <textarea
                  value={entityDescription}
                  onChange={(e) => setEntityDescription(e.target.value)}
                  placeholder={defaultEntityDescription}
                  rows={4}
                />
              </Field>
              <div className="form-row">
                <Field label="Associated key">
                  <input
                    value={musicalKey}
                    onChange={(e) => setMusicalKey(e.target.value)}
                    placeholder="e.g. D minor"
                  />
                </Field>
                <Field label="Associated, Instruments" hint="Comma separated">
                  <input
                    value={instruments}
                    onChange={(e) => setInstruments(e.target.value)}
                    placeholder="Piano, violin, synth…"
                  />
                </Field>
              </div>
              <Field label="Represented by leitmotifs">
                {active?.leitmotifs.length ? (
                  <CheckList
                    className="associated-check-list"
                    items={active.leitmotifs.map((x) => ({
                      id: x.id,
                      name: x.name,
                      nameColor: x.nameColor,
                    }))}
                    selected={selectedMotifs}
                    onChange={setSelectedMotifs}
                  />
                ) : (
                  <p className="field-note">
                    Create a leitmotif first to link it here.
                  </p>
                )}
              </Field>
              <Field label="Associated tracks">
                {active?.tracks.length ? (
                  <CheckList
                    className="associated-check-list"
                    items={active.tracks.map((x) => ({
                      id: x.id,
                      name: x.name,
                      nameColor: x.nameColor,
                    }))}
                    selected={selectedTracks}
                    onChange={setSelectedTracks}
                  />
                ) : (
                  <p className="field-note">
                    Create a track first to link it here.
                  </p>
                )}
              </Field>
            </>
          )}
          {modal === "motif" && (
            <>
              <Field label="Name *">
                <input
                  autoFocus
                  value={entityName}
                  onChange={(e) => setEntityName(e.target.value)}
                    placeholder="e.g. Placeholder Leitmotif"
                />
              </Field>
              <Field label="Name color">
                <ColorPicker value={nameColor || "#222222"} onChange={setNameColor} usedColors={usedColors} />
              </Field>
              <Field label="Description">
                <textarea
                  value={entityDescription}
                  onChange={(e) => setEntityDescription(e.target.value)}
                  placeholder={defaultEntityDescription}
                  rows={4}
                />
              </Field>
              <div className="form-row">
                <Field label="Associated key">
                  <input
                    value={musicalKey}
                    onChange={(e) => setMusicalKey(e.target.value)}
                    placeholder="e.g. D minor"
                  />
                </Field>
                <Field label="Associated instruments" hint="Comma separated">
                  <input
                    value={instruments}
                    onChange={(e) => setInstruments(e.target.value)}
                    placeholder="Piano, violin, synth…"
                  />
                </Field>
              </div>
              <Field label="Sheet music link">
                <input
                  type="url"
                  value={sheetMusicUrl}
                  onChange={(e) => setSheetMusicUrl(e.target.value)}
                  placeholder="Link to a score or sheet music"
                />
              </Field>
              <Field label="Upload MIDI file">
                <input
                  ref={midiFileInput}
                  type="file"
                  accept=".mid,.midi,audio/midi,audio/x-midi"
                  style={{ display: "none" }}
                  onChange={(event) => {
                    handleMidiFile(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />
                {midiFileName ? (
                  <div className="midi-upload-file-note">
                    <span>{midiFileName}</span>
                    <button
                      className="midi-file-remove"
                      type="button"
                      onClick={() => {
                        setMidiUrl("");
                        setMidiFileName("");
                        if (midiFileInput.current) midiFileInput.current.value = "";
                      }}
                    >
                      Remove file
                    </button>
                  </div>
                ) : (
                  <button
                    className="button button-outline midi-file-choose"
                    type="button"
                    onClick={() => midiFileInput.current?.click()}
                  >
                    <Upload size={15} /> Choose MIDI file
                  </button>
                )}
                {midiUploadError && (
                  <p className="midi-upload-warning" role="status">
                    {midiUploadError}
                  </p>
                )}
              </Field>
              <div className="form-row midi-rhythm-fields">
                <Field label="Default playback tempo (BPM)">
                  <input
                    type="number"
                    min="1"
                    step="0.1"
                    value={midiTempoBpm}
                    onChange={(event) => setMidiTempoBpm(event.target.value)}
                  />
                </Field>
                <Field label="Number of bars">
                  <input
                    type="number"
                    min="1"
                    max="128"
                    step="1"
                    value={midiBarCount}
                    onChange={(event) => setMidiBarCount(event.target.value)}
                  />
                </Field>
                <Field label="Time signature">
                  <div className="midi-time-signature">
                    <input
                      type="number"
                      min="1"
                      max="16"
                      step="1"
                      value={midiTimeNumerator}
                      aria-label="Time signature top number"
                      onChange={(event) => setMidiTimeNumerator(event.target.value)}
                    />
                    <span>/</span>
                    <select
                      value={midiTimeDenominator}
                      aria-label="Time signature bottom number"
                      onChange={(event) => setMidiTimeDenominator(event.target.value)}
                    >
                      <option value="2">2</option>
                      <option value="4">4</option>
                      <option value="8">8</option>
                      <option value="16">16</option>
                    </select>
                  </div>
                </Field>
              </div>
              <Field label="Story items represented">
                {active?.storyItems.length ? (
                  <CheckList
                    items={active.storyItems.map((x) => ({
                      id: x.id,
                      name: x.name,
                      nameColor: x.nameColor,
                    }))}
                    selected={selectedStories}
                    onChange={setSelectedStories}
                  />
                ) : (
                  <p className="field-note">
                    Create a story item first to link it here.
                  </p>
                )}
              </Field>
              <Field label="Featured in tracks">
                {active?.tracks.length ? (
                  <CheckList
                    className="associated-check-list"
                    items={[...active.tracks]
                      .sort(compareTrackOrder)
                      .map((track) => ({
                        id: track.id,
                        name: trackPickerName(track),
                        nameColor: track.nameColor,
                      }))}
                    selected={selectedTracks}
                    onChange={setSelectedTracks}
                  />
                ) : (
                  <p className="field-note">Create a track first to link it here.</p>
                )}
              </Field>
              <Field label="References">
                {active?.leitmotifs.filter(
                  (m) => !editing || m.id !== editing.id,
                ).length ? (
                  <CheckList
                    items={active.leitmotifs
                      .filter((m) => !editing || m.id !== editing.id)
                      .map((x) => ({ id: x.id, name: x.name, nameColor: x.nameColor }))}
                    selected={derivedFrom}
                    onChange={setDerivedFrom}
                  />
                ) : (
                  <p className="field-note">
                    No other motifs to derive from yet.
                  </p>
                )}
              </Field>
            </>
          )}
          {modal === "track" && (
            <>
              <Field label="Track name *">
                <input
                  autoFocus
                  value={entityName}
                  onChange={(e) => setEntityName(e.target.value)}
                  placeholder="e.g. Example Track"
                />
              </Field>
              <Field label="Name color">
                <ColorPicker value={nameColor || "#222222"} onChange={setNameColor} usedColors={usedColors} />
              </Field>
              <Field label="Listening link">
                <input
                  type="url"
                  value={trackLink}
                  onChange={(e) => {
                    setTrackLink(e.target.value);
                    setTrackMetadataPrompt(null);
                    setTrackMetadataLookupError("");
                    if (newTrackAlbum) {
                      setNewTrackAlbum(null);
                      setTrackAlbumId(initialTrackAlbumId);
                      setTrackNumber(String(nextTrackNumberForAlbum(initialTrackAlbumId)));
                    }
                  }}
                  onBlur={(e) => void checkTrackLinkMetadata(e.target.value)}
                  placeholder="https://…"
                />
              </Field>
              {!editing && (loadingTrackMetadata || trackMetadataPrompt || trackMetadataLookupError) && (
                <div className="link-import-prompt">
                  {trackMetadataLookupError && <p className="form-error">{trackMetadataLookupError}</p>}
                  {loadingTrackMetadata ? <p>Checking this link for track details…</p> : trackMetadataPrompt ? (
                    <>
                      <p>Import the track name and composer(s) from this link?</p>
                      {trackMetadataPrompt?.album && <p>If this album is not in the soundtrack yet, Soundtracker will create it with this track.</p>}
                      <div className="link-import-actions">
                        <button className="button button-primary" type="button" onClick={applyTrackMetadata}>Import details</button>
                        <button className="button button-ghost" type="button" onClick={() => setTrackMetadataPrompt(null)}>Keep current details</button>
                      </div>
                    </>
                  ) : null}
                </div>
              )}
              <Field label={trackAlbums.length || newTrackAlbum ? "Album / playlist *" : "Album / playlist"}>
                {trackAlbums.length || newTrackAlbum ? (
                  <select
                    value={trackAlbumId}
                    onChange={(event) => {
                      const albumId = event.target.value;
                      if (newTrackAlbum && albumId !== newTrackAlbum.id) setNewTrackAlbum(null);
                      setTrackAlbumId(albumId);
                      setTrackNumber(String(nextTrackNumberForAlbum(albumId)));
                      const albumComposers = trackAlbums.find((album) => album.id === albumId)?.composers;
                      if (albumComposers?.length) setTrackComposers(albumComposers.join(", "));
                      if (albumId) setTrackType(inferTrackTypeFromAlbumName(albumTitle(albumId)));
                    }}
                  >
                    <option value="">Choose an album or playlist</option>
                    {newTrackAlbum && <option value={newTrackAlbum.id}>{newTrackAlbum.name} (new album)</option>}
                    {trackAlbums.map((album) => {
                      return <option key={album.id} value={album.id}>{albumTitle(album.id)}</option>;
                    })}
                  </select>
                ) : (
                    <input value="Standalone track (no album or playlist link)" disabled />
                )}
              </Field>
              <div className="form-row">
                <Field label="Track number">
                  <input
                    type="number"
                    min="1"
                    value={trackNumber}
                    onChange={(e) => setTrackNumber(e.target.value)}
                    placeholder="1"
                  />
                </Field>
                <Field label="Type">
                  <select value={trackType} onChange={(e) => setTrackType(e.target.value as TrackType)}>
                    <option value="Score">Score</option>
                    <option value="Song">Song</option>
                    <option value="Musical Number">Musical Number</option>
                  </select>
                </Field>
              </div>
              <Field label="Composer(s)" hint="Choose existing composers or add a new name">
                <ComposerPicker
                  value={trackComposers}
                  options={soundtrackComposerOptions}
                  onChange={setTrackComposers}
                />
              </Field>
              <Field label="Associated keys" hint="Separate multiple keys with commas">
                <input
                  value={musicalKey}
                  onChange={(e) => setMusicalKey(e.target.value)}
                  placeholder="e.g. D minor, F major"
                />
              </Field>
              <Field label="Description">
                <textarea
                  value={entityDescription}
                  onChange={(e) => setEntityDescription(e.target.value)}
                  placeholder={defaultEntityDescription}
                  rows={3}
                />
              </Field>
              <Field label="Featured leitmotifs">
                {active?.leitmotifs.length ? (
                  <CheckList
                    items={active.leitmotifs.map((x) => ({
                      id: x.id,
                      name: x.name,
                      nameColor: x.nameColor,
                    }))}
                    selected={selectedMotifs}
                    onChange={setSelectedMotifs}
                  />
                ) : (
                  <p className="field-note">
                    Create a leitmotif first to link it here.
                  </p>
                )}
              </Field>
              <Field label="Associated story items">
                {active?.storyItems.length ? (
                  <CheckList
                    className="associated-check-list"
                    items={active.storyItems.map((story) => ({ id: story.id, name: story.name, nameColor: story.nameColor }))}
                    selected={selectedStories}
                    onChange={setSelectedStories}
                  />
                ) : (
                  <p className="field-note">Create a story item first to link it here.</p>
                )}
              </Field>
              <Field label="Related tracks">
                {active?.tracks.filter((track) => !editing || track.id !== editing.id).length ? (
                  <CheckList
                    className="associated-check-list"
                    items={[...(active?.tracks || [])]
                      .filter((track) => !editing || track.id !== editing.id)
                      .sort(compareTrackOrder)
                      .map((track) => ({
                        id: track.id,
                        name: trackPickerName(track),
                        nameColor: track.nameColor,
                      }))}
                    selected={selectedRelatedTracks}
                    onChange={setSelectedRelatedTracks}
                  />
                ) : (
                  <p className="field-note">Create another track first to relate it here.</p>
                )}
              </Field>
            </>
          )}
          {modal === "share" && (
            <>
              <p className="modal-intro">
                Add specific people to this public or private soundtrack and choose whether each person can view, comment, or edit it. Only the owner can manage access.
              </p>
              {profiles.map((person, i) => {
                const key = person.id;
                return (
                  <div className="share-person" key={person.id}>
                    <div className={`avatar person-${i}`} style={profileAvatarStyle(person.avatar_color)}>
                      {profileInitials(person.username)}
                    </div>
                    <div>
                      <strong>{person.username}</strong>
                      <small>Soundtracker user</small>
                    </div>
                    <select
                      aria-label={`Permission for ${person.username}`}
                      value={grantUsers[key] || ""}
                      onChange={(e) =>
                        setGrantUsers((users) => {
                          const next = { ...users };
                          if (!e.target.value) delete next[key];
                          else next[key] = e.target.value as "view" | "comment" | "edit";
                          return next;
                        })
                      }
                    >
                      <option value="">No access</option>
                      <option value="view">Viewer</option>
                      <option value="comment">Commenter</option>
                      <option value="edit">Editor</option>
                    </select>
                  </div>
                );
              })}
              <p className="field-note">
                People you select can access this soundtrack after signing in.
              </p>
            </>
          )}
          {modal === "import" && (
            <>
              <p className="modal-intro">
                Choose a Markdown file exported from Soundtracker. It will be
                imported as a new private soundtrack, with its internal pages
                and links preserved.
              </p>
              <input
                ref={fileInput}
                type="file"
                accept=".md,.markdown,text/markdown,text/plain"
              />
              <button
                className="button button-outline"
                type="button"
                onClick={() => fileInput.current?.click()}
              >
                <Upload size={16} /> Choose a .md file
              </button>
              <p className="field-note">
                Imported text files contain a small structured data block so
                connections can be restored.
              </p>
            </>
          )}
          {pendingPlaylistImport.length > 0 && modal === "soundtrack" && (
            <div className="playlist-import-prompt" role="group" aria-label="Import playlist tracks">
              <strong>Import the track list?</strong>
              <p>Soundtracker can add tracks from the new playlist or album links. Existing tracks are skipped.</p>
              <div className="playlist-import-actions">
                <button
                  type="button"
                  className="button button-ghost"
                  disabled={importingPlaylistTracks}
                  onClick={() => {
                    setPendingPlaylistImport([]);
                    saveSoundtrackForm();
                  }}
                >
                  Save without importing
                </button>
                <button
                  type="button"
                  className="button button-primary"
                  disabled={importingPlaylistTracks}
                  onClick={() => void importPlaylistTracks()}
                >
                  {importingPlaylistTracks ? "Importing tracks…" : "Import tracks and save"}
                </button>
              </div>
            </div>
          )}
          {error && <p className="form-error">{error}</p>}
          {pendingPlaylistImport.length === 0 && <div className="modal-footer">
            <button
              type="button"
              className="button button-ghost"
              onClick={onClose}
            >
              Cancel
            </button>
            <button type="submit" className="button button-primary">
              {modal === "soundtrack"
                ? "Save soundtrack"
                : modal === "share"
                  ? "Save access"
                  : modal === "import"
                    ? "Import soundtrack"
                    : editing
                      ? "Save changes"
                      : modal === "story"
                        ? "Create story item"
                        : modal === "motif"
                          ? "Create leitmotif"
                          : "Create track"}{" "}
              <ArrowRight size={15} />
            </button>
          </div>}
        </form>
      </div>
    </div>
  );
}

function nativeColorValue(value: string): string {
  const hex = value.trim();
  if (/^#[\da-f]{6}$/i.test(hex)) return hex;
  if (/^#[\da-f]{3}$/i.test(hex)) {
    return `#${[...hex.slice(1)].map((channel) => channel + channel).join("")}`;
  }
  if (/^#[\da-f]{8}$/i.test(hex)) return hex.slice(0, 7);
  if (!CSS.supports("color", hex)) return "#222222";
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return "#222222";
  context.fillStyle = hex;
  const normalized = context.fillStyle;
  if (/^#[\da-f]{6}$/i.test(normalized)) return normalized;
  if (/^#[\da-f]{3}$/i.test(normalized)) {
    return `#${[...normalized.slice(1)].map((channel) => channel + channel).join("")}`;
  }
  const channels = normalized.match(/[\d.]+/g);
  if (!channels || channels.length < 3) return "#222222";
  return `#${channels.slice(0, 3).map((channel) => Math.round(Number(channel)).toString(16).padStart(2, "0")).join("")}`;
}

function ColorPicker({
  value,
  onChange,
  usedColors,
}: {
  value: string;
  onChange: (value: string) => void;
  usedColors: { color: string; names: string[] }[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="custom-color-picker">
      <button
        type="button"
        className="color-picker-trigger"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="color-picker-swatch" style={{ backgroundColor: value }} />
        <span>{value.toUpperCase()}</span>
        <span className="color-picker-trigger-label">{open ? "Close" : "Choose color"}</span>
      </button>
      {open && (
        <div className="color-picker-popover">
          <label className="color-picker-custom">
            <span>Custom color</span>
            <input
              type="color"
              value={nativeColorValue(value)}
              onChange={(event) => onChange(event.target.value)}
              aria-label="Choose a custom color"
            />
          </label>
          {usedColors.length > 0 && (
            <section className="color-picker-used-colors">
              <h3>Colors in this soundtrack</h3>
              <div className="color-picker-palette">
                {usedColors.map(({ color, names }) => (
                  <button
                    type="button"
                    className="color-picker-option"
                    key={color}
                    title={`${color.toUpperCase()} — ${names.join(", ")}`}
                    onClick={() => onChange(color)}
                  >
                    <span className="color-picker-swatch" style={{ backgroundColor: color }} />
                    <span className="color-picker-option-copy">
                      <strong>{names[0]}</strong>
                      {names.length > 1 && <small>{names.slice(1).join(", ")}</small>}
                    </span>
                    <code>{color.toUpperCase()}</code>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function TrackMotifAppearanceEditor({
  trackName,
  trackNameColor,
  motifName,
  motifNameColor,
  initialAppearances,
  onClose,
  onSave,
}: {
  trackName: string;
  trackNameColor?: string;
  motifName: string;
  motifNameColor?: string;
  initialAppearances: TrackMotifAppearance[];
  onClose: () => void;
  onSave: (appearances: TrackMotifAppearance[], textEdited: boolean) => void;
}) {
  const [appearances, setAppearances] = useState(initialAppearances);
  const textEdited = useRef(false);

  function updateAppearance(
    id: string,
    field: "appearanceInTrack" | "appearanceInStory",
    value: string,
  ) {
    setAppearances((all) =>
      all.map((appearance) =>
        appearance.id === id ? { ...appearance, [field]: value } : appearance,
      ),
    );
  }

  function addAppearance() {
    setAppearances((all) => [
      ...all,
      {
        id: `appearance-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        appearanceInTrack: "",
        appearanceInStory: "",
      },
    ]);
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="track-motif-editor-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <div className="eyebrow muted-eyebrow" style={{ color: trackNameColor }}>{trackName}</div>
            <h2 id="track-motif-editor-title">Edit leitmotif appearance</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <form
          className="modal-form"
          onChangeCapture={(event) => {
            if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) textEdited.current = true;
          }}
          onSubmit={(event) => {
            event.preventDefault();
            onSave(
              appearances.map((appearance) => ({
                ...appearance,
                appearanceInTrack: appearance.appearanceInTrack.trim(),
                appearanceInStory: appearance.appearanceInStory.trim(),
              })),
              textEdited.current,
            );
          }}
        >
          <p className="modal-intro" style={{ color: motifNameColor }}>{motifName}</p>
          <div className="appearance-editor-list">
            {appearances.map((appearance, index) => (
              <section className="appearance-editor-item" key={appearance.id}>
                <div className="appearance-editor-heading">
                  <strong>Appearance {index + 1}</strong>
                  <button
                    className="icon-button delete-icon-button"
                    type="button"
                    aria-label={`Remove appearance ${index + 1}`}
                    onClick={() =>
                      setAppearances((all) =>
                        all.filter((item) => item.id !== appearance.id),
                      )
                    }
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                <Field label="Timestamp in track">
                  <input
                    autoFocus={index === 0}
                    value={appearance.appearanceInTrack}
                    onChange={(event) =>
                      updateAppearance(
                        appearance.id,
                        "appearanceInTrack",
                        event.target.value,
                      )
                    }
                    placeholder="e.g. 1:24"
                  />
                </Field>
                <Field label="Description in the story">
                  <textarea
                    value={appearance.appearanceInStory}
                    onChange={(event) =>
                      updateAppearance(
                        appearance.id,
                        "appearanceInStory",
                        event.target.value,
                      )
                    }
                    placeholder="Describe what is happening when this theme appears."
                    rows={2}
                  />
                </Field>
              </section>
            ))}
          </div>
          <button
            className="appearance-add-button"
            type="button"
            onClick={addAppearance}
          >
            <Plus size={15} /> Add appearance
          </button>
          <div className="modal-footer">
            <button
              className="button button-ghost"
              type="button"
              onClick={onClose}
            >
              Cancel
            </button>
            <button className="button button-primary" type="submit">
              Save changes <ArrowRight size={15} />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  const fieldLabel = (
    <span>
      {label}
      {hint && <small>{hint}</small>}
    </span>
  );

  if (isValidElement(children) && children.type === CheckList) {
    return (
      <div className="field">
        {fieldLabel}
        {children}
      </div>
    );
  }

  return (
    <label className="field">
      {fieldLabel}
      {children}
    </label>
  );
}
function CheckList({
  items,
  selected,
  onChange,
  className = "",
}: {
  items: { id: string; name: string; nameColor?: string }[];
  selected: string[];
  onChange: (value: string[]) => void;
  className?: string;
}) {
  return (
    <div className={`check-list ${className}`}>
      {items.map((item) => (
        <label key={item.id}>
          <input
            type="checkbox"
            checked={selected.includes(item.id)}
            onChange={(e) =>
              onChange(
                e.target.checked
                  ? [...selected, item.id]
                  : selected.filter((id) => id !== item.id),
              )
            }
          />
          <span style={{ color: item.nameColor }}>{item.name}</span>
        </label>
      ))}
    </div>
  );
}
