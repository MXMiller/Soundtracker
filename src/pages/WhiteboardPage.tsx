import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent as ReactFormEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent, type WheelEvent } from "react";
import {
  AudioLines,
  BookOpen,
  Eye,
  EyeOff,
  Lightbulb,
  Link2,
  Maximize,
  MapPin,
  Minimize,
  Minus,
  Music2,
  Plus,
  RotateCcw,
  UserRound,
  X,
} from "lucide-react";
import type {
  BoardNodeKind,
  BoardPositions,
  Leitmotif,
  Soundtrack,
  SoundtrackEntity,
  StoryItem,
  Track,
} from "../types";
import { getStoryItemIcon } from "../utils";

type BoardNode = {
  id: string;
  key: string;
  kind: BoardNodeKind;
  label: string;
  subtitle: string;
  color?: string;
  entity: SoundtrackEntity;
};

type BoardLinkKind = "story-motif" | "story-track" | "motif-track" | "motif-reference" | "track-track";
type BoardFilter = "character" | "setting" | "theme" | "motif" | "track";
type BoardEdge = {
  key: string;
  from: string;
  to: string;
  kind: BoardLinkKind;
  label: string;
};
type Point = { x: number; y: number };
type Interaction =
  | { kind: "move"; pointerId: number; nodeKey: string; start: Point; origin: Point }
  | { kind: "pan"; pointerId: number; start: Point; origin: Point }
  | { kind: "overview"; pointerId: number; start: Point; offset: Point }
  | { kind: "link"; pointerId: number; nodeKey: string };

const NODE_WIDTH = 320;
const NODE_HEIGHT = 120;
const MIN_ZOOM = 0.01;
const MAX_ZOOM = 1.8;
const BOARD_FIT_PADDING = 12;
const MAX_NODE_SCALE = 0.5;
const BOARD_GUTTER = 120;
const BOARD_ROW_GAP = 170;

const FILTERS: Array<{ key: BoardFilter; label: string; icon: typeof BookOpen }> = [
  { key: "character", label: "Characters", icon: UserRound },
  { key: "setting", label: "Settings", icon: MapPin },
  { key: "theme", label: "Themes", icon: Lightbulb },
  { key: "motif", label: "Leitmotifs", icon: Music2 },
  { key: "track", label: "Tracks", icon: AudioLines },
];

const RELATION_FILTERS: Array<{ key: BoardLinkKind; label: string }> = [
  { key: "motif-track", label: "Features" },
  { key: "story-motif", label: "Represents" },
  { key: "story-track", label: "Associated with" },
  { key: "motif-reference", label: "References" },
  { key: "track-track", label: "Related to" },
];

const EDGE_COLORS: Record<BoardLinkKind, string> = {
  "motif-track": "#e63946",
  "story-motif": "#f2bd00",
  "story-track": "#2878d0",
  "motif-reference": "#9b4de0",
  "track-track": "#2f7d5a",
};

function boardKey(kind: BoardNodeKind, id: string): string {
  return `${kind}:${id}`;
}

function initialPositions(nodes: BoardNode[], stored: BoardPositions = {}): BoardPositions {
  const result: BoardPositions = { ...stored };
  const hasSavedPositions = Object.keys(stored).length > 0;
  if (!hasSavedPositions) {
    const radius = Math.max(210, nodes.length * (NODE_WIDTH + 100) / (2 * Math.PI));
    const boardWidth = Math.max(1510, 2 * (radius + BOARD_GUTTER) + NODE_WIDTH);
    const boardHeight = Math.max(930, 2 * (radius + BOARD_GUTTER) + NODE_HEIGHT);
    const center = { x: boardWidth / 2, y: boardHeight / 2 };
    nodes.forEach((node, index) => {
      const angle = -Math.PI / 2 + 2 * Math.PI * index / Math.max(nodes.length, 1);
      const { width, height } = getNodeDimensions();
      result[node.key] = {
        x: center.x + radius * Math.cos(angle) - width / 2,
        y: center.y + radius * Math.sin(angle) - height / 2,
      };
    });
    return result;
  }

  const missing = nodes.filter((node) => !result[node.key]);
  if (!missing.length) return result;
  const existing = Object.values(result);
  const bottomRightX = existing.length
    ? Math.max(...existing.map((point) => point.x)) + NODE_WIDTH + 80
    : BOARD_GUTTER;
  let nextRow = existing.length ? Math.max(...existing.map((point) => point.y)) + 80 : BOARD_GUTTER;
  for (const node of missing) {
    result[node.key] = {
      x: bottomRightX,
      y: nextRow,
    };
    nextRow += BOARD_ROW_GAP;
  }
  return result;
}

function buildEdges(soundtrack: Soundtrack, nodes: BoardNode[]): BoardEdge[] {
  const nodeKeys = new Set(nodes.map((node) => node.key));
  const edges: BoardEdge[] = [];
  const seen = new Set<string>();
  const add = (from: string, to: string, kind: BoardLinkKind) => {
    if (!nodeKeys.has(from) || !nodeKeys.has(to) || from === to) return;
    if (kind === "track-track" && from.localeCompare(to) > 0) [from, to] = [to, from];
    const key = `${kind}:${from}:${to}`;
    if (seen.has(key)) return;
    seen.add(key);
    const defaultLabel: Record<BoardLinkKind, string> = {
      "story-motif": "Represents",
      "story-track": "Associated with",
      "motif-track": "Features",
      "motif-reference": "References",
      "track-track": "Related to",
    };
    const legacyKeys = kind === "story-motif"
      ? [`${kind}:${to}:${from}`]
      : kind === "motif-track"
        ? [`${kind}:${to}:${from}`, `track-motif:${to}:${from}`, `track-motif:${from}:${to}`]
        : [];
    const savedLabel = soundtrack.boardEdgeLabels?.[key]
      || legacyKeys.map((legacyKey) => soundtrack.boardEdgeLabels?.[legacyKey]).find(Boolean);
    const previousDefault = kind === "story-motif"
      ? "Associated with"
      : kind === "motif-track"
        ? "Appears in"
        : "";
    edges.push({
      key,
      from,
      to,
      kind,
      label: savedLabel && savedLabel !== previousDefault ? savedLabel : defaultLabel[kind],
    });
  };

  for (const story of soundtrack.storyItems) {
    for (const motifId of story.motifIds || []) {
      add(boardKey("motif", motifId), boardKey("story", story.id), "story-motif");
    }
    for (const trackId of story.trackIds || []) {
      add(boardKey("story", story.id), boardKey("track", trackId), "story-track");
    }
  }
  for (const motif of soundtrack.leitmotifs) {
    for (const storyId of motif.storyItemIds || []) {
      add(boardKey("motif", motif.id), boardKey("story", storyId), "story-motif");
    }
    for (const referencedId of motif.derivedFromIds || []) {
      add(boardKey("motif", motif.id), boardKey("motif", referencedId), "motif-reference");
    }
  }
  for (const track of soundtrack.tracks) {
    for (const relatedTrackId of track.relatedTrackIds || []) {
      add(boardKey("track", track.id), boardKey("track", relatedTrackId), "track-track");
    }
    for (const motifLink of track.motifAppearances || []) {
      add(boardKey("track", track.id), boardKey("motif", motifLink.leitmotifId), "motif-track");
    }
  }
  return edges;
}

function getNodeDimensions(): { width: number; height: number } {
  return { width: NODE_WIDTH, height: NODE_HEIGHT };
}

function getNodeScale(zoom: number): number {
  return Math.min(MAX_NODE_SCALE, zoom) / zoom;
}

function getNodeCenter(position: Point, zoom: number): Point {
  const { width, height } = getNodeDimensions();
  const scale = getNodeScale(zoom);
  return { x: position.x + width * scale / 2, y: position.y + height * scale / 2 };
}

function getEdgeEndpoints(
  fromPosition: Point,
  toPosition: Point,
  zoom: number,
): { from: Point; to: Point } {
  const dimensions = getNodeDimensions();
  const scale = getNodeScale(zoom);
  const width = dimensions.width * scale;
  const height = dimensions.height * scale;
  const fromCenter = getNodeCenter(fromPosition, zoom);
  const toCenter = getNodeCenter(toPosition, zoom);
  const deltaX = toCenter.x - fromCenter.x;
  const deltaY = toCenter.y - fromCenter.y;
  const edgeScale = Math.max(Math.abs(deltaX) / (width / 2), Math.abs(deltaY) / (height / 2), 1);
  return {
    from: { x: fromCenter.x + deltaX / edgeScale, y: fromCenter.y + deltaY / edgeScale },
    to: { x: toCenter.x - deltaX / edgeScale, y: toCenter.y - deltaY / edgeScale },
  };
}

function edgePath(from: Point, to: Point): string {
  return `M ${from.x} ${from.y} L ${to.x} ${to.y}`;
}

function EdgeIcons({ kind }: { kind: BoardLinkKind }) {
  if (kind === "story-motif") return <><Music2 size={12} /><BookOpen size={12} /></>;
  if (kind === "story-track") return <><BookOpen size={12} /><AudioLines size={12} /></>;
  if (kind === "motif-track") return <><AudioLines size={12} /><Music2 size={12} /></>;
  if (kind === "track-track") return <><AudioLines size={12} /><AudioLines size={12} /></>;
  return <><Music2 size={12} /><Music2 size={12} /></>;
}

export default function WhiteboardPage({
  soundtrack,
  canEdit,
  onOpenEntity,
  onAssociate,
  onSavePositions,
  onSetEdgeLabel,
}: {
  soundtrack: Soundtrack;
  canEdit: boolean;
  onOpenEntity: (entity: SoundtrackEntity) => void;
  onAssociate: (source: Pick<BoardNode, "id" | "kind">, target: Pick<BoardNode, "id" | "kind">) => boolean;
  onSavePositions: (positions: BoardPositions) => void;
  onSetEdgeLabel: (edgeKey: string, label: string) => void;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const overviewRef = useRef<SVGSVGElement>(null);
  const fitBoardRef = useRef<() => void>(() => {});
  const interactionRef = useRef<Interaction | null>(null);
  const suppressClickRef = useRef(false);
  const [previewPositions, setPreviewPositions] = useState<BoardPositions>({});
  const [pan, setPan] = useState<Point>({ x: 18, y: 18 });
  const [zoom, setZoom] = useState(0.72);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [linkCursor, setLinkCursor] = useState<Point | null>(null);
  const [boardMessage, setBoardMessage] = useState("");
  const [showRelationshipLabels, setShowRelationshipLabels] = useState(true);
  const [editingEdge, setEditingEdge] = useState<BoardEdge | null>(null);
  const [edgeLabelDraft, setEdgeLabelDraft] = useState("");
  const [visibleTypes, setVisibleTypes] = useState<Record<BoardFilter, boolean>>({
    character: true,
    setting: true,
    theme: true,
    motif: true,
    track: true,
  });
  const [visibleRelationships, setVisibleRelationships] = useState<Record<BoardLinkKind, boolean>>({
    "story-motif": true,
    "story-track": true,
    "motif-track": true,
    "motif-reference": true,
    "track-track": true,
  });

  useEffect(() => {
    if (!boardMessage) return;
    const timeout = window.setTimeout(() => setBoardMessage(""), 4000);
    return () => window.clearTimeout(timeout);
  }, [boardMessage]);

  const nodes = useMemo<BoardNode[]>(() => [
    ...soundtrack.storyItems.map((item: StoryItem) => ({
      id: item.id,
      key: boardKey("story", item.id),
      kind: "story" as const,
      label: item.name,
      subtitle: item.type,
      color: item.nameColor,
      entity: item,
    })),
    ...soundtrack.leitmotifs.map((item: Leitmotif) => ({
      id: item.id,
      key: boardKey("motif", item.id),
      kind: "motif" as const,
      label: item.name,
      subtitle: "Leitmotif",
      color: item.nameColor,
      entity: item,
    })),
    ...soundtrack.tracks.map((item: Track) => ({
      id: item.id,
      key: boardKey("track", item.id),
      kind: "track" as const,
      label: item.name,
      subtitle: item.trackNumber ? `Track ${item.trackNumber}` : "Track",
      color: item.nameColor,
      entity: item,
    })),
  ], [soundtrack.storyItems, soundtrack.leitmotifs, soundtrack.tracks]);

  const savedPositions = soundtrack.boardPositions || {};
  const resetToCircularLayout = soundtrack.boardLayoutVersion !== 2;
  const seededPositions = useMemo(
    () => initialPositions(nodes, resetToCircularLayout ? {} : savedPositions),
    [nodes, savedPositions, resetToCircularLayout],
  );
  const positions = useMemo(
    () => ({ ...seededPositions, ...previewPositions }),
    [seededPositions, previewPositions],
  );
  const edges = useMemo(() => buildEdges(soundtrack, nodes), [soundtrack, nodes]);
  const visibleNodes = useMemo(() => nodes.filter((node) => {
    if (node.kind === "motif") return visibleTypes.motif;
    if (node.kind === "track") return visibleTypes.track;
    const subtypeFilter: BoardFilter | null = node.subtitle.toLowerCase() === "character"
      ? "character"
      : node.subtitle.toLowerCase() === "setting"
        ? "setting"
        : node.subtitle.toLowerCase() === "theme"
          ? "theme"
          : null;
    return subtypeFilter === null || visibleTypes[subtypeFilter];
  }), [nodes, visibleTypes]);
  const visibleNodeKeys = useMemo(() => new Set(visibleNodes.map((node) => node.key)), [visibleNodes]);
  const visibleEdges = useMemo(
    () => edges.filter((edge) => visibleRelationships[edge.kind] && visibleNodeKeys.has(edge.from) && visibleNodeKeys.has(edge.to)),
    [edges, visibleNodeKeys, visibleRelationships],
  );
  const layeredVisibleEdges = useMemo(() => {
    const layerOrder = RELATION_FILTERS.map(({ key }) => key);
    return [...visibleEdges].sort((left, right) => layerOrder.indexOf(right.kind) - layerOrder.indexOf(left.kind));
  }, [visibleEdges]);
  const nodeByKey = useMemo(() => new Map(visibleNodes.map((node) => [node.key, node])), [visibleNodes]);

  const maxX = Math.max(0, ...Object.values(positions).map((point) => point.x + NODE_WIDTH));
  const maxY = Math.max(0, ...Object.values(positions).map((point) => point.y + NODE_HEIGHT));
  const boardWidth = Math.max(1510, maxX + BOARD_GUTTER);
  const boardHeight = Math.max(930, maxY + BOARD_GUTTER);
  const overviewBounds = useMemo(() => {
    if (!visibleNodes.length) return null;
    const nodePositions = visibleNodes
      .map((node) => positions[node.key])
      .filter((point): point is Point => Boolean(point));
    if (!nodePositions.length) return null;
    const padding = 28;
    const left = Math.min(...nodePositions.map((point) => point.x));
    const top = Math.min(...nodePositions.map((point) => point.y));
    const right = Math.max(...nodePositions.map((point) => point.x + NODE_WIDTH));
    const bottom = Math.max(...nodePositions.map((point) => point.y + NODE_HEIGHT));
    return { left: left - padding, top: top - padding, width: right - left + padding * 2, height: bottom - top + padding * 2 };
  }, [positions, visibleNodes]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const updateSize = () => setViewportSize({ width: viewport.clientWidth, height: viewport.clientHeight });
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  const overviewView = useMemo(() => {
    if (!viewportSize.width || !viewportSize.height) return null;
    const left = Math.max(0, Math.min(boardWidth, -pan.x / zoom));
    const top = Math.max(0, Math.min(boardHeight, -pan.y / zoom));
    const right = Math.max(left, Math.min(boardWidth, (viewportSize.width - pan.x) / zoom));
    const bottom = Math.max(top, Math.min(boardHeight, (viewportSize.height - pan.y) / zoom));
    return { left, top, width: right - left, height: bottom - top };
  }, [boardHeight, boardWidth, pan, viewportSize, zoom]);
  const overviewMapView = useMemo(() => {
    if (!overviewBounds || !overviewView) return null;
    const left = Math.max(overviewBounds.left, overviewView.left);
    const top = Math.max(overviewBounds.top, overviewView.top);
    const right = Math.min(overviewBounds.left + overviewBounds.width, overviewView.left + overviewView.width);
    const bottom = Math.min(overviewBounds.top + overviewBounds.height, overviewView.top + overviewView.height);
    return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
  }, [overviewBounds, overviewView]);

  useEffect(() => {
    const missingPositions = nodes.some((node) => !savedPositions[node.key]);
    if (resetToCircularLayout || missingPositions) onSavePositions(seededPositions);
  }, [nodes, savedPositions, seededPositions, resetToCircularLayout, onSavePositions]);

  useEffect(() => {
    setPreviewPositions({});
  }, [soundtrack.id]);

  function fitBoard() {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const bounds = viewport.getBoundingClientRect();
    const visiblePositions = visibleNodes
      .map((node) => positions[node.key])
      .filter((point): point is Point => Boolean(point));
    if (visiblePositions.length) {
      const left = Math.min(...visiblePositions.map((point) => point.x));
      const right = Math.max(...visiblePositions.map((point) => point.x));
      const top = Math.min(...visiblePositions.map((point) => point.y));
      const bottom = Math.max(...visiblePositions.map((point) => point.y));
      const horizontalSpan = right - left;
      const verticalSpan = bottom - top;
      const availableWidth = bounds.width - BOARD_FIT_PADDING * 2;
      const availableHeight = bounds.height - BOARD_FIT_PADDING * 2;
      const labelExtension = showRelationshipLabels && visibleEdges.length
        ? Math.max(0, (390 - NODE_WIDTH) / 2)
        : 0;
      const fitsAtZoom = (candidate: number) => {
        const nodeScale = Math.min(MAX_NODE_SCALE, candidate);
        return horizontalSpan * candidate + (NODE_WIDTH + labelExtension * 2) * nodeScale <= availableWidth
          && verticalSpan * candidate + NODE_HEIGHT * nodeScale <= availableHeight;
      };
      let low = MIN_ZOOM;
      let high = 1;
      if (fitsAtZoom(high)) low = high;
      else {
        for (let iteration = 0; iteration < 36; iteration += 1) {
          const middle = (low + high) / 2;
          if (fitsAtZoom(middle)) low = middle;
          else high = middle;
        }
      }
      const nextZoom = low;
      setZoom(nextZoom);
      const nodeScale = Math.min(MAX_NODE_SCALE, nextZoom);
      const contentWidth = horizontalSpan * nextZoom + (NODE_WIDTH + labelExtension * 2) * nodeScale;
      const contentHeight = verticalSpan * nextZoom + NODE_HEIGHT * nodeScale;
      setPan({
        x: (bounds.width - contentWidth) / 2 - left * nextZoom + labelExtension * nodeScale,
        y: (bounds.height - contentHeight) / 2 - top * nextZoom,
      });
    } else {
      const nextZoom = Math.max(MIN_ZOOM, Math.min(1, (bounds.width - 52) / boardWidth, (bounds.height - 52) / boardHeight));
      setZoom(nextZoom);
      setPan({ x: (bounds.width - boardWidth * nextZoom) / 2, y: (bounds.height - boardHeight * nextZoom) / 2 });
    }
  }
  fitBoardRef.current = fitBoard;

  useEffect(() => {
    const frame = window.requestAnimationFrame(fitBoard);
    return () => window.cancelAnimationFrame(frame);
  }, [soundtrack.id]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === shellRef.current);
      window.requestAnimationFrame(() => fitBoardRef.current());
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  function toBoardPoint(clientX: number, clientY: number): Point {
    const bounds = viewportRef.current?.getBoundingClientRect();
    if (!bounds) return { x: 0, y: 0 };
    return { x: (clientX - bounds.left - pan.x) / zoom, y: (clientY - bounds.top - pan.y) / zoom };
  }

  function moveToOverviewPoint(point: Point) {
    if (!viewportSize.width || !viewportSize.height) return;
    const desired = {
      x: viewportSize.width / 2 - point.x * zoom,
      y: viewportSize.height / 2 - point.y * zoom,
    };
    const minX = Math.min(0, viewportSize.width - boardWidth * zoom);
    const maxX = Math.max(0, viewportSize.width - boardWidth * zoom);
    const minY = Math.min(0, viewportSize.height - boardHeight * zoom);
    const maxY = Math.max(0, viewportSize.height - boardHeight * zoom);
    setPan({
      x: Math.max(minX, Math.min(maxX, desired.x)),
      y: Math.max(minY, Math.min(maxY, desired.y)),
    });
  }

  function onOverviewClick(event: ReactMouseEvent<SVGSVGElement>) {
    if (suppressClickRef.current) return;
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return;
    const screenPoint = event.currentTarget.createSVGPoint();
    screenPoint.x = event.clientX;
    screenPoint.y = event.clientY;
    const boardPoint = screenPoint.matrixTransform(matrix.inverse());
    moveToOverviewPoint({ x: boardPoint.x, y: boardPoint.y });
  }

  function overviewBoardPoint(clientX: number, clientY: number): Point | null {
    const svg = overviewRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return null;
    const screenPoint = svg.createSVGPoint();
    screenPoint.x = clientX;
    screenPoint.y = clientY;
    const point = screenPoint.matrixTransform(matrix.inverse());
    return { x: point.x, y: point.y };
  }

  function onOverviewPointerDown(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    if (!overviewView) return;
    const point = overviewBoardPoint(event.clientX, event.clientY);
    if (!point) return;
    event.preventDefault();
    event.stopPropagation();
    interactionRef.current = {
      kind: "overview",
      pointerId: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      offset: {
        x: overviewView.left + overviewView.width / 2 - point.x,
        y: overviewView.top + overviewView.height / 2 - point.y,
      },
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onOverviewKeyDown(event: ReactKeyboardEvent<SVGSVGElement>) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    moveToOverviewPoint({ x: boardWidth / 2, y: boardHeight / 2 });
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const interaction = interactionRef.current;
    if (!interaction || interaction.pointerId !== event.pointerId) return;
    if (interaction.kind === "overview") {
      const deltaX = event.clientX - interaction.start.x;
      const deltaY = event.clientY - interaction.start.y;
      if (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3) suppressClickRef.current = true;
      const point = overviewBoardPoint(event.clientX, event.clientY);
      if (point) moveToOverviewPoint({ x: point.x + interaction.offset.x, y: point.y + interaction.offset.y });
      return;
    }
    if (interaction.kind === "link") {
      setLinkCursor(toBoardPoint(event.clientX, event.clientY));
      return;
    }

    const deltaX = event.clientX - interaction.start.x;
    const deltaY = event.clientY - interaction.start.y;
    if (Math.abs(deltaX) <= 3 && Math.abs(deltaY) <= 3) return;
    suppressClickRef.current = true;
    if (interaction.kind === "pan") {
      setPan({ x: interaction.origin.x + deltaX, y: interaction.origin.y + deltaY });
      return;
    }

    setPreviewPositions((current) => ({
      ...current,
      [interaction.nodeKey]: {
        x: Math.max(20, interaction.origin.x + deltaX / zoom),
        y: Math.max(20, interaction.origin.y + deltaY / zoom),
      },
    }));
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const interaction = interactionRef.current;
    if (!interaction || interaction.pointerId !== event.pointerId) return;
    interactionRef.current = null;
    if (interaction.kind === "overview") {
      window.setTimeout(() => { suppressClickRef.current = false; }, 0);
      return;
    }
    if (interaction.kind === "link") {
      const targetElement = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-board-node]");
      const target = targetElement?.dataset.boardNode;
      const sourceNode = nodeByKey.get(interaction.nodeKey);
      const targetNode = target ? nodeByKey.get(target) : undefined;
      if (sourceNode && targetNode && sourceNode.key !== targetNode.key) {
        const linked = onAssociate(sourceNode, targetNode);
        setBoardMessage(linked ? "Association added" : "These nodes are already connected or cannot be linked.");
      }
      setLinkCursor(null);
      window.setTimeout(() => { suppressClickRef.current = false; }, 0);
      return;
    }
    if (interaction.kind === "move") {
      const deltaX = event.clientX - interaction.start.x;
      const deltaY = event.clientY - interaction.start.y;
      if (Math.abs(deltaX) <= 3 && Math.abs(deltaY) <= 3) return;
      const finalPosition = {
        x: Math.max(20, interaction.origin.x + deltaX / zoom),
        y: Math.max(20, interaction.origin.y + deltaY / zoom),
      };
      const finalPositions = { ...positions, [interaction.nodeKey]: finalPosition };
      setPreviewPositions((current) => ({ ...current, [interaction.nodeKey]: finalPosition }));
      onSavePositions(finalPositions);
      window.setTimeout(() => { suppressClickRef.current = false; }, 0);
    } else {
      const deltaX = event.clientX - interaction.start.x;
      const deltaY = event.clientY - interaction.start.y;
      setPan({ x: interaction.origin.x + deltaX, y: interaction.origin.y + deltaY });
      window.setTimeout(() => { suppressClickRef.current = false; }, 0);
    }
  }

  function startPan(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || (event.target as HTMLElement).closest(".whiteboard-node, .whiteboard-edge-label, .whiteboard-overview")) return;
    interactionRef.current = {
      kind: "pan",
      pointerId: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      origin: pan,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function startNodeMove(event: PointerEvent<HTMLDivElement>, nodeKey: string) {
    if (event.button !== 0 || (event.target as HTMLElement).closest(".whiteboard-connect")) return;
    const origin = positions[nodeKey];
    if (!origin) return;
    event.stopPropagation();
    interactionRef.current = {
      kind: "move",
      pointerId: event.pointerId,
      nodeKey,
      start: { x: event.clientX, y: event.clientY },
      origin,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function startLink(event: PointerEvent<HTMLButtonElement>, nodeKey: string) {
    if (!canEdit || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    interactionRef.current = { kind: "link", pointerId: event.pointerId, nodeKey };
    setLinkCursor(toBoardPoint(event.clientX, event.clientY));
    event.currentTarget.parentElement?.setPointerCapture(event.pointerId);
    suppressClickRef.current = true;
  }

  function onNodeClick(node: BoardNode) {
    if (suppressClickRef.current) return;
    onOpenEntity(node.entity);
  }

  function editEdgeLabel(edge: BoardEdge) {
    if (!canEdit) return;
    setEditingEdge(edge);
    setEdgeLabelDraft(edge.label);
  }

  function saveEdgeLabel(event: ReactFormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingEdge) return;
    onSetEdgeLabel(editingEdge.key, edgeLabelDraft.trim());
    setEditingEdge(null);
  }

  function onWheel(event: WheelEvent<HTMLDivElement>) {
    event.preventDefault();
    const viewport = viewportRef.current;
    if (!viewport) return;
    const bounds = viewport.getBoundingClientRect();
    const cursor = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    const world = { x: (cursor.x - pan.x) / zoom, y: (cursor.y - pan.y) / zoom };
    const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * (event.deltaY < 0 ? 1.1 : 0.9)));
    setZoom(nextZoom);
    setPan({ x: cursor.x - world.x * nextZoom, y: cursor.y - world.y * nextZoom });
  }

  function changeZoom(factor: number) {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const bounds = viewport.getBoundingClientRect();
    const cursor = { x: bounds.width / 2, y: bounds.height / 2 };
    const world = { x: (cursor.x - pan.x) / zoom, y: (cursor.y - pan.y) / zoom };
    const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
    setZoom(nextZoom);
    setPan({ x: cursor.x - world.x * nextZoom, y: cursor.y - world.y * nextZoom });
  }

  async function toggleFullscreen() {
    const shell = shellRef.current;
    if (!shell) return;
    try {
      if (document.fullscreenElement === shell) await document.exitFullscreen();
      else await shell.requestFullscreen();
    } catch {
      setBoardMessage("Full screen mode is unavailable in this browser.");
    }
  }

  function resetBoard() {
    setVisibleTypes({
      character: true,
      setting: true,
      theme: true,
      motif: true,
      track: true,
    });
    setVisibleRelationships({
      "story-motif": true,
      "story-track": true,
      "motif-track": true,
      "motif-reference": true,
      "track-track": true,
    });
    setShowRelationshipLabels(true);
    if (canEdit) {
      const circularPositions = initialPositions(nodes);
      setPreviewPositions(circularPositions);
      onSavePositions(circularPositions);
    }
    window.requestAnimationFrame(() => fitBoardRef.current());
  }

  const linkSource = interactionRef.current?.kind === "link"
    ? positions[interactionRef.current.nodeKey]
    : undefined;
  const linkSourceNode = interactionRef.current?.kind === "link"
    ? nodeByKey.get(interactionRef.current.nodeKey)
    : undefined;
  const linkFrom = linkSource && linkSourceNode ? getNodeCenter(linkSource, zoom) : undefined;

  return (
    <div className="whiteboard-shell" ref={shellRef}>
      <div className="whiteboard-toolbar">
        <div className="whiteboard-help">
          <span>
            {canEdit
              ? "Click and drag nodes to move them. Drag a link handle to connect nodes. Click a node to open its details. Click a relationship label to change it. Use the filters below to choose visible item types."
              : "Click and drag to change your view. Click any node to open its details."}
          </span>
        </div>
        <div className="whiteboard-controls" aria-label="Board zoom controls">
          <button type="button" className="icon-button" onClick={() => changeZoom(0.85)} aria-label="Zoom out" title="Zoom out"><Minus size={16} /></button>
          <span>{Math.round(zoom * 100)}%</span>
          <button type="button" className="icon-button" onClick={() => changeZoom(1.18)} aria-label="Zoom in" title="Zoom in"><Plus size={16} /></button>
          <button type="button" className="icon-button whiteboard-fit" onClick={fitBoard} aria-label="Fit board to view" title="Fit board to view">Fit</button>
          <button type="button" className="icon-button whiteboard-reset" onClick={resetBoard} aria-label="Show all board items and relationships" title={canEdit ? "Show everything and reset the circular layout" : "Show all board items and relationships"}>
            <RotateCcw size={15} /> Reset
          </button>
          <button type="button" className="icon-button whiteboard-fullscreen" onClick={toggleFullscreen} aria-label={isFullscreen ? "Exit full screen" : "Open full screen"} title={isFullscreen ? "Exit full screen" : "Open full screen"}>
            {isFullscreen ? <Minimize size={15} /> : <Maximize size={15} />}
            <span>{isFullscreen ? "Exit" : "Full screen"}</span>
          </button>
        </div>
      </div>

      <div
        className={`whiteboard-viewport${linkSource ? " is-linking" : ""}`}
        ref={viewportRef}
        onPointerDown={startPan}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onWheel={onWheel}
      >
        <div
          className="whiteboard-stage"
          style={{
            width: boardWidth,
            height: boardHeight,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          <svg className="whiteboard-edges" width={boardWidth} height={boardHeight}>
            <defs>
              <marker id="whiteboard-arrow-reference" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#9b4de0" />
              </marker>
              <marker id="whiteboard-arrow-story-track" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#2878d0" />
              </marker>
              <marker id="whiteboard-arrow-motif-track" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#e63946" />
              </marker>
            </defs>
          {layeredVisibleEdges.map((edge) => {
              const from = positions[edge.from];
              const to = positions[edge.to];
              if (!from || !to) return null;
              const endpoints = getEdgeEndpoints(from, to, zoom);
              const markerEnd = edge.kind === "motif-reference"
                ? "url(#whiteboard-arrow-reference)"
                : edge.kind === "story-track"
                  ? "url(#whiteboard-arrow-story-track)"
                  : edge.kind === "motif-track"
                    ? "url(#whiteboard-arrow-motif-track)"
                    : undefined;
              return (
                  <g key={edge.key} className={`whiteboard-edge edge-${edge.kind}`}>
                  <path d={edgePath(endpoints.from, endpoints.to)} markerEnd={markerEnd} />
                </g>
              );
            })}
            {linkFrom && linkCursor && <path className="whiteboard-link-preview" d={edgePath(linkFrom, linkCursor)} />}
          </svg>

          {showRelationshipLabels && <div className="whiteboard-edge-label-layer" style={{ width: boardWidth, height: boardHeight }}>
            {layeredVisibleEdges.map((edge) => {
              const from = positions[edge.from];
              const to = positions[edge.to];
              if (!from || !to) return null;
              const endpoints = getEdgeEndpoints(from, to, zoom);
              const midpoint = { x: (endpoints.from.x + endpoints.to.x) / 2, y: (endpoints.from.y + endpoints.to.y) / 2 };
              return (
                <button
                  key={edge.key}
                  type="button"
                  className={`whiteboard-edge-label edge-${edge.kind}`}
                  style={{ left: midpoint.x, top: midpoint.y, transform: `translate(-50%, -50%) scale(${getNodeScale(zoom)})` }}
                  disabled={!canEdit}
                  title={canEdit ? "Click to change this association label" : edge.label}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => { event.stopPropagation(); editEdgeLabel(edge); }}
                >
                  <span className="whiteboard-edge-label-text">{edge.label}</span>
                </button>
              );
            })}
          </div>}

          {visibleNodes.map((node) => {
            const position = positions[node.key] || { x: BOARD_GUTTER, y: BOARD_GUTTER };
            const Icon = node.kind === "story"
              ? getStoryItemIcon((node.entity as StoryItem).type)
              : node.kind === "motif" ? Music2 : AudioLines;
            return (
              <div
                key={node.key}
                className={`whiteboard-node node-${node.kind}`}
                data-board-node={node.key}
                style={{ left: position.x, top: position.y, transform: `scale(${getNodeScale(zoom)})`, transformOrigin: "top left", "--node-name-color": node.color || "var(--whiteboard-node-default-name-color)" } as CSSProperties}
                onPointerDown={(event) => startNodeMove(event, node.key)}
                onClick={() => onNodeClick(node)}
              >
                <button className="whiteboard-node-open" type="button" onClick={(event) => { event.stopPropagation(); onNodeClick(node); }} title={`Open ${node.label}`}>
                  <span className="whiteboard-node-pin" aria-hidden="true" />
                  <span className="whiteboard-node-icon"><Icon size={27} /></span>
                  <span className="whiteboard-node-copy">
                    <small>{node.subtitle}</small>
                    <strong>{node.label}</strong>
                  </span>
                </button>
                {canEdit && (
                  <button
                    className="whiteboard-connect"
                    type="button"
                    aria-label={`Drag to link ${node.label} to another item`}
                    title="Drag this link handle to another node to add an association"
                    onPointerDown={(event) => startLink(event, node.key)}
                    onClick={(event) => event.stopPropagation()}
                  >
                    <Link2 size={30} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {!nodes.length && (
          <div className="whiteboard-empty">
            <BookOpen size={21} />
            <strong>This soundtrack board is empty</strong>
            <span>Add story items, leitmotifs, and tracks to map their connections.</span>
          </div>
        )}
        {nodes.length > 0 && !visibleNodes.length && (
          <div className="whiteboard-empty">
            <BookOpen size={21} />
            <strong>No item types are visible</strong>
            <span>Turn on one or more filters below the board.</span>
          </div>
        )}
        {nodes.length > 0 && overviewView && overviewBounds && overviewMapView && (
          <div className="whiteboard-overview" role="group" aria-label="Whiteboard overview. The outlined rectangle shows the current view; the shaded area is outside the view.">
            <span className="whiteboard-overview-title">BOARD OVERVIEW</span>
            <svg
              ref={overviewRef}
              viewBox={`${overviewBounds.left} ${overviewBounds.top} ${overviewBounds.width} ${overviewBounds.height}`}
              preserveAspectRatio="xMidYMid meet"
              role="button"
              tabIndex={0}
              aria-label="Click or drag to move the whiteboard view"
              onClick={onOverviewClick}
              onKeyDown={onOverviewKeyDown}
              onPointerDown={onOverviewPointerDown}
            >
              <rect x={overviewBounds.left} y={overviewBounds.top} width={overviewBounds.width} height={overviewBounds.height} fill="#fff" />
              {layeredVisibleEdges.map((edge) => {
                const from = positions[edge.from];
                const to = positions[edge.to];
                if (!from || !to) return null;
                return <line key={edge.key} x1={from.x + NODE_WIDTH / 2} y1={from.y + NODE_HEIGHT / 2} x2={to.x + NODE_WIDTH / 2} y2={to.y + NODE_HEIGHT / 2} stroke={EDGE_COLORS[edge.kind]} strokeWidth="0.8" vectorEffect="non-scaling-stroke" />;
              })}
              {visibleNodes.map((node) => {
                const position = positions[node.key];
                if (!position) return null;
                const color = node.color || "#292929";
                return <rect key={node.key} x={position.x} y={position.y} width={NODE_WIDTH} height={NODE_HEIGHT} rx="12" fill={color} stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />;
              })}
              <defs>
                <mask id="whiteboard-overview-dim-mask" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse">
                  <rect x={overviewBounds.left} y={overviewBounds.top} width={overviewBounds.width} height={overviewBounds.height} fill="white" />
                  <rect x={overviewMapView.left} y={overviewMapView.top} width={overviewMapView.width} height={overviewMapView.height} fill="black" />
                </mask>
              </defs>
              <rect x={overviewBounds.left} y={overviewBounds.top} width={overviewBounds.width} height={overviewBounds.height} fill="#111" opacity=".48" mask="url(#whiteboard-overview-dim-mask)" />
              <rect x={overviewMapView.left} y={overviewMapView.top} width={overviewMapView.width} height={overviewMapView.height} fill="#fff" fillOpacity=".12" stroke="#181818" strokeWidth="3" vectorEffect="non-scaling-stroke" />
            </svg>
          </div>
        )}
      </div>

      <div className="whiteboard-filters" aria-label="Show or hide board items">
        <strong>Show on board</strong>
        <div className="whiteboard-filter-buttons">
          {FILTERS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              className={`whiteboard-filter${visibleTypes[key] ? " is-visible" : ""}`}
              aria-pressed={visibleTypes[key]}
              onClick={() => setVisibleTypes((current) => ({ ...current, [key]: !current[key] }))}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      </div>

      <div className="whiteboard-filters whiteboard-relation-filters" aria-label="Show or hide board relationships">
        <strong>Show relationships</strong>
        <div className="whiteboard-filter-buttons">
          {RELATION_FILTERS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              className={`whiteboard-filter${visibleRelationships[key] ? " is-visible" : ""}`}
              aria-pressed={visibleRelationships[key]}
              onClick={() => setVisibleRelationships((current) => ({ ...current, [key]: !current[key] }))}
            >
              <EdgeIcons kind={key} /> {label}
            </button>
          ))}
          <button
            type="button"
            className={`whiteboard-filter${showRelationshipLabels ? " is-visible" : ""}`}
            aria-pressed={showRelationshipLabels}
            onClick={() => setShowRelationshipLabels((visible) => !visible)}
          >
            {showRelationshipLabels ? <Eye size={14} /> : <EyeOff size={14} />}
            Labels {showRelationshipLabels ? "on" : "off"}
          </button>
        </div>
      </div>

      {editingEdge && (
        <div className="modal-backdrop" onClick={() => setEditingEdge(null)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="whiteboard-edge-edit-title"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => { if (event.key === "Escape") setEditingEdge(null); }}
          >
            <div className="modal-head">
              <div>
                <div className="eyebrow muted-eyebrow">WHITEBOARD CONNECTION</div>
                <h2 id="whiteboard-edge-edit-title">Edit relationship label</h2>
              </div>
              <button className="icon-button" type="button" onClick={() => setEditingEdge(null)} aria-label="Close">
                <X size={20} />
              </button>
            </div>
            <form className="modal-form" onSubmit={saveEdgeLabel}>
              <label className="field">
                <span>Label</span>
                <input
                  autoFocus
                  value={edgeLabelDraft}
                  onChange={(event) => setEdgeLabelDraft(event.target.value)}
                  placeholder="Describe this relationship"
                  maxLength={80}
                />
              </label>
              <div className="modal-footer">
                <button className="button button-outline" type="button" onClick={() => setEditingEdge(null)}>
                  Cancel
                </button>
                <button className="button button-primary" type="submit">
                  Save changes
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {boardMessage && (
        <div className="toast whiteboard-status-toast" role="status">
          <span className="whiteboard-status-copy">{boardMessage}</span>
          <button className="toast-dismiss" type="button" onClick={() => setBoardMessage("")} aria-label="Dismiss message">
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
