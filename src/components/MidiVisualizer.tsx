import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

type MidiNote = {
  pitch: number;
  startSeconds: number;
  endSeconds: number;
  startBeat: number;
  endBeat: number;
};

type ParsedMidi = {
  notes: MidiNote[];
  durationSeconds: number;
  trackCount: number;
  initialTempoBpm: number;
};

type TempoChange = { tick: number; microsecondsPerQuarter: number };
type PendingNote = { pitch: number; startTick: number };
type RawNote = { pitch: number; startTick: number; endTick: number };

const NOTE_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

function readVariableLength(bytes: Uint8Array, cursor: { value: number }, limit: number) {
  let value = 0;
  for (let count = 0; count < 4; count += 1) {
    if (cursor.value >= limit) throw new Error("The MIDI file is incomplete.");
    const byte = bytes[cursor.value++];
    value = (value << 7) | (byte & 0x7f);
    if ((byte & 0x80) === 0) return value;
  }
  throw new Error("The MIDI file contains an invalid event length.");
}

function parseMidi(buffer: ArrayBuffer): ParsedMidi {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const ascii = (offset: number, length: number) =>
    String.fromCharCode(...bytes.subarray(offset, offset + length));

  if (bytes.length < 14 || ascii(0, 4) !== "MThd") {
    throw new Error("This link did not return a standard MIDI file.");
  }

  const headerLength = view.getUint32(4);
  if (headerLength < 6 || 8 + headerLength > bytes.length) {
    throw new Error("The MIDI file has an invalid header.");
  }
  const trackCount = view.getUint16(10);
  const ticksPerQuarter = view.getUint16(12);
  if (!ticksPerQuarter || (ticksPerQuarter & 0x8000) !== 0) {
    throw new Error("This MIDI file uses an unsupported time division.");
  }

  const rawNotes: RawNote[] = [];
  const tempoChanges: TempoChange[] = [{ tick: 0, microsecondsPerQuarter: 500_000 }];
  let offset = 8 + headerLength;

  for (let trackIndex = 0; trackIndex < trackCount && offset + 8 <= bytes.length; trackIndex += 1) {
    if (ascii(offset, 4) !== "MTrk") {
      throw new Error("The MIDI file contains an invalid track.");
    }
    const trackLength = view.getUint32(offset + 4);
    const trackStart = offset + 8;
    const trackEnd = trackStart + trackLength;
    if (trackEnd > bytes.length) throw new Error("The MIDI file is incomplete.");
    offset = trackEnd;

    const cursor = { value: trackStart };
    const activeNotes = new Map<string, PendingNote[]>();
    let tick = 0;
    let runningStatus = 0;

    while (cursor.value < trackEnd) {
      tick += readVariableLength(bytes, cursor, trackEnd);
      if (cursor.value >= trackEnd) break;

      let status = bytes[cursor.value];
      if (status & 0x80) {
        cursor.value += 1;
        runningStatus = status < 0xf0 ? status : 0;
      } else {
        status = runningStatus;
        if (!status) throw new Error("The MIDI file contains an invalid running status.");
      }

      if (status === 0xff) {
        if (cursor.value >= trackEnd) throw new Error("The MIDI file is incomplete.");
        const metaType = bytes[cursor.value++];
        const length = readVariableLength(bytes, cursor, trackEnd);
        const end = cursor.value + length;
        if (end > trackEnd) throw new Error("The MIDI file contains an incomplete event.");
        if (metaType === 0x51 && length === 3) {
          tempoChanges.push({
            tick,
            microsecondsPerQuarter:
              (bytes[cursor.value] << 16) |
              (bytes[cursor.value + 1] << 8) |
              bytes[cursor.value + 2],
          });
        }
        cursor.value = end;
        continue;
      }

      if (status === 0xf0 || status === 0xf7) {
        cursor.value += readVariableLength(bytes, cursor, trackEnd);
        if (cursor.value > trackEnd) throw new Error("The MIDI file contains an incomplete event.");
        continue;
      }

      const eventType = status & 0xf0;
      const channel = status & 0x0f;
      const dataLength = eventType === 0xc0 || eventType === 0xd0 ? 1 : 2;
      if (cursor.value + dataLength > trackEnd) throw new Error("The MIDI file contains an incomplete event.");
      const first = bytes[cursor.value++];
      const second = dataLength === 2 ? bytes[cursor.value++] : 0;

      if (eventType === 0x90 && second > 0) {
        const key = `${channel}:${first}`;
        const pending = activeNotes.get(key) || [];
        pending.push({ pitch: first, startTick: tick });
        activeNotes.set(key, pending);
      } else if (eventType === 0x80 || (eventType === 0x90 && second === 0)) {
        const key = `${channel}:${first}`;
        const pending = activeNotes.get(key);
        const note = pending?.pop();
        if (note) rawNotes.push({ pitch: note.pitch, startTick: note.startTick, endTick: tick });
      }
    }

    for (const pending of activeNotes.values()) {
      for (const note of pending) {
        rawNotes.push({ pitch: note.pitch, startTick: note.startTick, endTick: tick });
      }
    }
  }

  if (!rawNotes.length) throw new Error("No playable notes were found in this MIDI file.");

  const tempos = tempoChanges.sort((first, second) => first.tick - second.tick);
  const temposAtStart = tempos.filter((change) => change.tick === 0);
  const tempoAtStart = temposAtStart[temposAtStart.length - 1] || tempos[0];
  const initialTempoBpm = Math.round((60_000_000 / tempoAtStart.microsecondsPerQuarter) * 100) / 100;
  const tickToSeconds = (targetTick: number) => {
    let seconds = 0;
    let previousTick = 0;
    let tempo = tempos[0].microsecondsPerQuarter;
    for (let index = 1; index < tempos.length; index += 1) {
      const change = tempos[index];
      if (change.tick >= targetTick) break;
      if (change.tick > previousTick) {
        seconds += ((change.tick - previousTick) * tempo) / ticksPerQuarter / 1_000_000;
        previousTick = change.tick;
      }
      tempo = change.microsecondsPerQuarter;
    }
    return seconds + ((targetTick - previousTick) * tempo) / ticksPerQuarter / 1_000_000;
  };

  const notes = rawNotes.map((note) => ({
    pitch: note.pitch,
    startSeconds: tickToSeconds(note.startTick),
    endSeconds: tickToSeconds(note.endTick),
    startBeat: note.startTick / ticksPerQuarter,
    endBeat: note.endTick / ticksPerQuarter,
  }));

  return {
    notes,
    durationSeconds: notes.reduce((maximum, note) => Math.max(maximum, note.endSeconds), 0),
    trackCount,
    initialTempoBpm,
  };
}

export function getMidiInitialTempoBpm(buffer: ArrayBuffer): number {
  return parseMidi(buffer).initialTempoBpm;
}

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remaining = (seconds % 60).toFixed(1).padStart(4, "0");
  return `${minutes}:${remaining}`;
}

export function MidiBannerPreview({
  url,
  noteColor,
  barCount = 4,
  beatsPerBar = 4,
}: {
  url: string;
  noteColor?: string;
  barCount?: number;
  beatsPerBar?: number;
}) {
  const [midi, setMidi] = useState<ParsedMidi | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setMidi(null);
    void (async () => {
      try {
        const parsedUrl = new URL(url);
        if (!["http:", "https:", "data:"].includes(parsedUrl.protocol)) return;
        const response = await fetch(parsedUrl, { signal: controller.signal });
        if (!response.ok) return;
        const parsed = parseMidi(await response.arrayBuffer());
        if (!controller.signal.aborted) setMidi(parsed);
      } catch {
        // Keep the standard staff banner if a MIDI preview cannot be loaded.
      }
    })();
    return () => controller.abort();
  }, [url]);

  const preview = useMemo(() => {
    if (!midi) return null;
    const minPitch = midi.notes.reduce((minimum, note) => Math.min(minimum, note.pitch), 127);
    const maxPitch = midi.notes.reduce((maximum, note) => Math.max(maximum, note.pitch), 0);
    const pitchCount = Math.max(12, maxPitch - minPitch + 1);
    const duration = Math.max(midi.durationSeconds, 0.1);
    const bars = Math.max(1, Math.min(128, Math.floor(barCount || 4)));
    const beats = Math.max(1, Math.min(16, Math.floor(beatsPerBar || 4)));
    const beatLines = Array.from({ length: bars * beats + 1 }, (_, index) => index)
      .filter((index) => index % beats !== 0)
      .map((index) => (index / (bars * beats)) * 700);
    const barLines = Array.from({ length: bars + 1 }, (_, index) => (index / bars) * 700);

    return { minPitch, maxPitch, pitchCount, duration, beatLines, barLines };
  }, [midi, barCount, beatsPerBar]);

  if (!midi || !preview) return null;

  const rowHeight = 124 / preview.pitchCount;
  return (
    <svg className="motif-midi-preview" viewBox="0 0 700 140" preserveAspectRatio="none" aria-hidden="true">
      <rect className="midi-roll-background" width="700" height="140" fill="var(--midi-roll-background, #fff)" />
      {Array.from({ length: preview.pitchCount }, (_, index) => {
        const pitch = preview.maxPitch - index;
        const pitchClass = pitch % 12;
        const isBlackKey = [1, 3, 6, 8, 10].includes(pitchClass);
        return (
          <rect
            className={`midi-roll-key${isBlackKey ? " is-black-key" : ""}`}
            key={`row-${pitch}`}
            x="0"
            y={8 + index * rowHeight}
            width="700"
            height={rowHeight}
            fill={isBlackKey ? "var(--midi-roll-black-key, #f2f1ed)" : "var(--midi-roll-white-key, #fff)"}
          />
        );
      })}
      {preview.beatLines.map((x) => (
        <line key={`beat-${x}`} x1={x} y1="8" x2={x} y2="132" stroke="var(--midi-roll-beat-line, #d8d6d0)" opacity="0.5" />
      ))}
      {preview.barLines.map((x) => (
        <line key={`bar-${x}`} x1={x} y1="8" x2={x} y2="132" stroke="var(--midi-roll-bar-line, #aaa69d)" />
      ))}
      {midi.notes.slice(0, 3000).map((note, index) => {
        const x = (note.startSeconds / preview.duration) * 700;
        const y = 8 + (preview.maxPitch - note.pitch) * rowHeight + Math.min(1, rowHeight * 0.12);
        const width = ((note.endSeconds - note.startSeconds) / preview.duration) * 700;
        return (
          <rect
            key={`${note.pitch}-${note.startSeconds}-${index}`}
            x={x}
            y={y}
            width={Math.max(1.5, width)}
            height={Math.max(1, rowHeight * 0.76)}
            rx="1"
            fill={noteColor || "var(--midi-note-color, #292929)"}
          />
        );
      })}
    </svg>
  );
}

export default function MidiVisualizer({
  url,
  fileName,
  noteColor,
  barCount,
  beatsPerBar,
  defaultTempoBpm,
}: {
  url: string;
  fileName?: string;
  noteColor?: string;
  barCount: number;
  beatsPerBar: number;
  defaultTempoBpm?: number;
}) {
  const [midi, setMidi] = useState<ParsedMidi | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [tempo, setTempo] = useState("120");
  const [volume, setVolume] = useState(75);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackError, setPlaybackError] = useState("");
  const audioContextRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const audioNodesRef = useRef<OscillatorNode[]>([]);
  const completionTimerRef = useRef<number | null>(null);
  const playbackEndRef = useRef(0);
  const pausedRef = useRef(false);

  function stopPlayback() {
    if (completionTimerRef.current !== null) {
      window.clearInterval(completionTimerRef.current);
      completionTimerRef.current = null;
    }
    for (const oscillator of audioNodesRef.current) {
      try {
        oscillator.stop();
      } catch {
        // The note may already have ended.
      }
    }
    audioNodesRef.current = [];
    const context = audioContextRef.current;
    audioContextRef.current = null;
    masterGainRef.current = null;
    if (context && context.state !== "closed") void context.close();
    pausedRef.current = false;
    setIsPlaying(false);
  }

  useEffect(() => () => {
    if (completionTimerRef.current !== null) window.clearInterval(completionTimerRef.current);
    for (const oscillator of audioNodesRef.current) {
      try {
        oscillator.stop();
      } catch {
        // The note may already have ended.
      }
    }
    if (audioContextRef.current && audioContextRef.current.state !== "closed") {
      void audioContextRef.current.close();
    }
  }, []);

  async function togglePlayback() {
    if (!midi || loading || error) return;
    setPlaybackError("");

    if (audioContextRef.current && pausedRef.current) {
      await audioContextRef.current.resume();
      pausedRef.current = false;
      setIsPlaying(true);
      return;
    }
    if (audioContextRef.current) {
      await audioContextRef.current.suspend();
      pausedRef.current = true;
      setIsPlaying(false);
      return;
    }

    try {
      const context = new AudioContext();
      audioContextRef.current = context;
      await context.resume();
      const masterGain = context.createGain();
      masterGain.gain.value = volume / 100;
      masterGain.connect(context.destination);
      masterGainRef.current = masterGain;
      const selectedTempo = Number(tempo);
      const playbackTempo = Number.isFinite(selectedTempo) && selectedTempo > 0 ? selectedTempo : 120;
      setTempo(String(playbackTempo));
      const beatSeconds = 60 / playbackTempo;
      const startAt = context.currentTime + 0.04;
      const endBeat = midi.notes.reduce((maximum, note) => Math.max(maximum, note.endBeat), 0);
      const partials = new Float32Array([0, 1, 0.42, 0.2, 0.1, 0.045]);
      const phases = new Float32Array(partials.length);
      const pianoWave = context.createPeriodicWave(phases, partials);

      for (const note of midi.notes) {
        const noteStart = startAt + note.startBeat * beatSeconds;
        const noteEnd = noteStart + Math.max((note.endBeat - note.startBeat) * beatSeconds, 0.08);
        const oscillator = context.createOscillator();
        const envelope = context.createGain();
        oscillator.setPeriodicWave(pianoWave);
        oscillator.frequency.setValueAtTime(440 * 2 ** ((note.pitch - 69) / 12), noteStart);
        envelope.gain.setValueAtTime(0.0001, noteStart);
        envelope.gain.exponentialRampToValueAtTime(0.18, noteStart + 0.008);
        envelope.gain.exponentialRampToValueAtTime(0.045, Math.min(noteStart + 0.06, noteEnd - 0.01));
        envelope.gain.setValueAtTime(0.045, noteEnd - 0.01);
        envelope.gain.exponentialRampToValueAtTime(0.0001, noteEnd);
        oscillator.connect(envelope);
        envelope.connect(masterGain);
        oscillator.start(noteStart);
        oscillator.stop(noteEnd + 0.02);
        audioNodesRef.current.push(oscillator);
      }

      playbackEndRef.current = startAt + endBeat * beatSeconds + 0.1;
      setIsPlaying(true);
      completionTimerRef.current = window.setInterval(() => {
        if (context.currentTime >= playbackEndRef.current) stopPlayback();
      }, 100);
    } catch {
      stopPlayback();
      setPlaybackError("Could not start MIDI playback in this browser.");
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    stopPlayback();
    setMidi(null);
    setError("");
    setLoading(true);
    setTempo("120");

    void (async () => {
      try {
        const parsedUrl = new URL(url);
        if (
          parsedUrl.protocol !== "https:" &&
          parsedUrl.protocol !== "http:" &&
          parsedUrl.protocol !== "data:"
        ) {
          throw new Error("Use a direct HTTP or HTTPS link or upload a MIDI file.");
        }
        const response = await fetch(parsedUrl, { signal: controller.signal });
        if (!response.ok) throw new Error(`The MIDI link returned HTTP ${response.status}.`);
        const parsed = parseMidi(await response.arrayBuffer());
        setMidi(parsed);
        setTempo(String(
          Number.isFinite(defaultTempoBpm) && defaultTempoBpm! > 0
            ? defaultTempoBpm
            : parsed.initialTempoBpm,
        ));
      } catch (loadError) {
        if (controller.signal.aborted) return;
        const message = loadError instanceof Error ? loadError.message : "";
        const isMidiFormatError = ["Use a direct", "This link", "This MIDI", "The MIDI", "No playable"]
          .some((prefix) => message.startsWith(prefix));
        setError(isMidiFormatError
          ? message
        : "Could not load this MIDI file. Upload a .mid or .midi file, or use a direct link from a server that allows browser access.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();

    return () => controller.abort();
  }, [url, defaultTempoBpm]);

  const chart = useMemo(() => {
    if (!midi) return null;
    const minPitch = midi.notes.reduce((minimum, note) => Math.min(minimum, note.pitch), Number.POSITIVE_INFINITY);
    const maxPitch = midi.notes.reduce((maximum, note) => Math.max(maximum, note.pitch), Number.NEGATIVE_INFINITY);
    const pitchCount = Math.max(12, maxPitch - minPitch + 1);
    const rowHeight = 12;
    const innerWidth = 700;
    const width = innerWidth;
    const height = pitchCount * rowHeight;
    const duration = Math.max(midi.durationSeconds, 0.1);
    const visibleNotes = midi.notes.slice(0, 3000);
    const numberOfBars = Math.max(1, Math.min(128, Math.floor(barCount || 4)));
    const numberOfBeatsPerBar = Math.max(1, Math.min(16, Math.floor(beatsPerBar || 4)));
    const timeMarks = Array.from(
      { length: numberOfBars + 1 },
      (_, index) => duration * index / numberOfBars,
    );
    const totalBeats = numberOfBars * numberOfBeatsPerBar;
    const beatMarks = Array.from(
      { length: totalBeats + 1 },
      (_, index) => duration * index / totalBeats,
    ).filter((_, index) => index % numberOfBeatsPerBar !== 0);
    const pitches = Array.from({ length: pitchCount }, (_, index) => maxPitch - index);

    return { minPitch, maxPitch, pitchCount, rowHeight, innerWidth, width, height, duration, visibleNotes, timeMarks, beatMarks, pitches };
  }, [midi, barCount, beatsPerBar]);

  return (
    <section className="midi-visualizer" aria-label="MIDI visualization">
      {loading && <p className="midi-visualizer-status">Loading MIDI file…</p>}
      {error && <p className="midi-visualizer-error" role="status">{error}</p>}
      {chart && midi && (
        <>
        <div className="midi-playback-controls">
          <button
            className="button button-outline midi-playback-button"
            type="button"
            onClick={() => void togglePlayback()}
            aria-label={isPlaying ? "Pause MIDI playback" : "Play MIDI playback"}
          >
            {isPlaying
              ? <Pause size={16} fill="currentColor" />
              : <Play size={16} fill="currentColor" />}
          </button>
          <label className="midi-tempo-control">
            <span>Tempo</span>
            <input
              type="number"
              min="1"
              step="0.1"
              value={tempo}
              onChange={(event) => {
                stopPlayback();
                setTempo(event.target.value);
              }}
              onBlur={() => {
                const value = Number(tempo);
                setTempo(String(Number.isFinite(value) && value > 0 ? value : 120));
              }}
              aria-label="MIDI playback tempo in beats per minute"
            />
            <span>BPM</span>
          </label>
          <label className="midi-volume-control">
            <span>Volume</span>
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              value={volume}
              onChange={(event) => {
                const nextVolume = Number(event.target.value);
                setVolume(nextVolume);
                const context = audioContextRef.current;
                if (context && masterGainRef.current) {
                  masterGainRef.current.gain.setTargetAtTime(nextVolume / 100, context.currentTime, 0.015);
                }
              }}
              aria-label="MIDI playback volume"
              aria-valuetext={`${volume}%`}
            />
            <output>{volume}%</output>
          </label>
        </div>
        {playbackError && <p className="midi-visualizer-error" role="status">{playbackError}</p>}
        <div className="midi-piano-roll-scroll">
          <svg
            className="midi-piano-roll"
            viewBox={`0 0 ${chart.width} ${chart.height}`}
            role="img"
            aria-label="MIDI notes"
          >
            <rect
              className="midi-roll-background"
              width={chart.width}
              height={chart.height}
              fill="var(--midi-roll-background, #fff)"
            />
            {chart.pitches.map((pitch, index) => {
              const y = index * chart.rowHeight;
              const pitchClass = pitch % 12;
              const isBlackKey = [1, 3, 6, 8, 10].includes(pitchClass);
              return (
                <g key={pitch}>
                  <rect
                    className={`midi-roll-key${isBlackKey ? " is-black-key" : ""}`}
                    x="0"
                    y={y}
                    width={chart.innerWidth}
                    height={chart.rowHeight}
                    fill={isBlackKey ? "var(--midi-roll-black-key, #f2f1ed)" : "var(--midi-roll-white-key, #fff)"}
                  />
                  <line x1="0" y1={y + chart.rowHeight} x2={chart.innerWidth} y2={y + chart.rowHeight} stroke="var(--midi-roll-grid-line, #dedbd4)" strokeWidth="1" />
                </g>
              );
            })}
            <line
              x1="0"
              y1="0"
              x2={chart.innerWidth}
              y2="0"
              stroke="var(--midi-roll-grid-line, #dedbd4)"
              strokeWidth="1"
            />
            {chart.beatMarks.map((seconds) => {
              const x = chart.innerWidth * (seconds / chart.duration);
              return (
                <line
                  key={`beat-${seconds}`}
                  x1={x}
                  y1="0"
                  x2={x}
                  y2={chart.pitchCount * chart.rowHeight}
                  stroke="var(--midi-roll-beat-line, #d8d6d0)"
                  opacity="0.35"
                />
              );
            })}
            {chart.timeMarks.map((seconds) => {
              const x = chart.innerWidth * (seconds / chart.duration);
              return (
                <g key={seconds}>
                  <line x1={x} y1="0" x2={x} y2={chart.pitchCount * chart.rowHeight} stroke="var(--midi-roll-bar-line, #aaa69d)" />
                </g>
              );
            })}
            {chart.visibleNotes.map((note, index) => {
              const x = (note.startSeconds / chart.duration) * chart.innerWidth;
              const row = chart.maxPitch - note.pitch;
              const y = row * chart.rowHeight + 2;
              const rawWidth = ((note.endSeconds - note.startSeconds) / chart.duration) * chart.innerWidth;
              return (
                <rect
                  key={`${note.pitch}-${note.startSeconds}-${index}`}
                  x={x}
                  y={y}
                  width={Math.max(2, rawWidth)}
                  height={chart.rowHeight - 4}
                  rx="2"
                  fill={noteColor || "var(--midi-note-color, #292929)"}
                  opacity="0.9"
                >
                  <title>{`${NOTE_NAMES[note.pitch % 12]}${Math.floor(note.pitch / 12) - 1} · ${formatTime(note.startSeconds)} to ${formatTime(note.endSeconds)}`}</title>
                </rect>
              );
            })}
          </svg>
        </div>
        </>
      )}
      {midi && midi.notes.length > 3000 && (
        <p className="midi-visualizer-status">Showing the first 3,000 notes to keep the visualization responsive.</p>
      )}
      <div className="midi-visualizer-footer">
        <a
          href={url}
          download={fileName || undefined}
          target={fileName ? undefined : "_blank"}
          rel={fileName ? undefined : "noreferrer"}
        >
          {fileName ? "Download MIDI file" : "Open MIDI file"}
        </a>
      </div>
    </section>
  );
}
