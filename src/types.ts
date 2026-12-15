export type Visibility = 'open' | 'public' | 'private'
export type StoryType = 'Character' | 'Setting' | 'Theme' | 'Other'
export type ViewPage = 'library' | 'explore' | 'favorites' | 'shared'
export type SoundtrackSection = 'story' | 'motifs' | 'tracks' | 'board' | 'activity'
export type ModalType = 'soundtrack' | 'story' | 'motif' | 'track' | 'import' | 'share' | null
export type BoardNodeKind = 'story' | 'motif' | 'track'
export type BoardPositions = Record<string, { x: number; y: number }>

export interface StoryItem {
  id: string
  name: string
  nameColor?: string
  type: StoryType
  description: string
  imageUrl: string
  musicalKey: string
  instruments: string[]
  motifIds: string[]
  trackIds: string[]
}

export interface Leitmotif {
  id: string
  name: string
  nameColor?: string
  description: string
  musicalKey?: string
  instruments?: string[]
  sheetMusicUrl: string
  midiUrl: string
  midiFileName?: string
  midiTempoBpm?: number
  midiBarCount?: number
  midiTimeNumerator?: number
  midiTimeDenominator?: number
  notationUrl?: string
  storyItemIds: string[]
  derivedFromIds: string[]
}

export interface TrackMotif {
  leitmotifId: string
  appearances?: TrackMotifAppearance[]
  appearanceInTrack?: string
  appearanceInStory?: string
}

export interface TrackMotifAppearance {
  id: string
  appearanceInTrack: string
  appearanceInStory: string
}

export type TrackType = 'Score' | 'Song' | 'Musical Number'

export interface SoundtrackAlbum {
  id: string
  name: string
  playlistUrl?: string
  composers?: string[]
  description?: string
}

export interface Track {
  id: string
  name: string
  nameColor?: string
  trackType?: TrackType
  composers: string[]
  description: string
  musicalKey?: string
  trackNumber: number | null
  albumId?: string
  playlistUrl?: string
  listeningUrl: string
  motifAppearances: TrackMotif[]
  relatedTrackIds?: string[]
}

export interface Soundtrack {
  id: string
  ownerId: string
  ownerName: string
  name: string
  nameColor?: string
  libraryOrder?: number
  userLibraryOrder?: number
  composers: string[]
  description: string
  tags?: string[]
  genreTags?: string[]
  mediumTags?: string[]
  moodTags?: string[]
  projectStatus?: "in-progress" | "complete"
  commentsEnabled?: boolean
  listeningUrl: string
  playlistLinks?: string[]
  albums?: SoundtrackAlbum[]
  albumOrder?: string[]
  trackOrder?: string[]
  visibility: Visibility
  createdAt: string
  updatedAt: string
  collaborators: Record<string, 'view' | 'comment' | 'edit'>
  storyItems: StoryItem[]
  leitmotifs: Leitmotif[]
  tracks: Track[]
  boardPositions?: BoardPositions
  boardLayoutVersion?: number
  boardEdgeLabels?: Record<string, string>
}

export type SoundtrackEntity = StoryItem | Leitmotif | Track
