import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Circle,
  Download,
  FileAudio,
  RefreshCw,
  Square,
  Trash2,
} from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorBanner } from '../../components/common/ErrorBanner';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Button } from '../../components/controls/Button';
import { Select, type SelectOption } from '../../components/controls/Select';
import {
  ApiClientError,
  deleteAudioRecording,
  fetchAudioRecordings,
  getRecordingDownloadUrl,
  getRecordingPlaybackUrl,
  startAudioRecording,
  stopAudioRecording,
} from '../../services/api';
import type {
  RecordingStatus,
  RecordingSubtype,
  RecordingSummary,
  TrackType,
} from '../../types/api';
import {
  formatBytes,
  formatRecordingTimer,
  formatTimestamp,
} from '../../utils/format';

interface RecordingPanelProps {
  captureRunning: boolean;
  recordingStatus?: RecordingStatus;
}

const SUBTYPE_OPTIONS: SelectOption<RecordingSubtype>[] = [
  { value: 'PCM_16', label: '16-bit PCM WAV' },
  { value: 'FLOAT', label: '32-bit Float WAV' },
];

const TRACK_BADGE_MAP: Record<TrackType, { label: string; dotClass: string }> = {
  original: {
    label: 'Original Mic',
    dotClass: 'bg-[#71717A]',
  },
  processed: {
    label: 'Processed',
    dotClass: 'bg-[#F59E0B]',
  },
  unknown: {
    label: 'WAV',
    dotClass: 'bg-[#52525B]',
  },
};

export function RecordingPanel({
  captureRunning,
  recordingStatus,
}: RecordingPanelProps) {
  const [recordOriginal, setRecordOriginal] = useState(true);
  const [recordProcessed, setRecordProcessed] = useState(true);
  const [subtype, setSubtype] = useState<RecordingSubtype>('PCM_16');
  const [label, setLabel] = useState('');

  const [recordings, setRecordings] = useState<RecordingSummary[]>([]);
  const [recordingsDir, setRecordingsDir] = useState<string>('backend/recordings');
  const [loadingList, setLoadingList] = useState(true);
  const [busy, setBusy] = useState(false);
  const [deletingName, setDeletingName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const prevRecordingRef = useRef<boolean>(false);

  const loadRecordings = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await fetchAudioRecordings();
      setRecordings(res.recordings);
      if (res.recordings_dir) {
        setRecordingsDir(res.recordings_dir);
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to list saved WAV recordings.',
      );
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void loadRecordings();
  }, [loadRecordings]);

  // Auto-refresh list when recording transitions active -> finalized (including capture stop)
  useEffect(() => {
    const isNowRecording = recordingStatus?.recording ?? false;
    if (prevRecordingRef.current && !isNowRecording) {
      void loadRecordings();
    }
    prevRecordingRef.current = isNowRecording;
  }, [recordingStatus?.recording, loadRecordings]);

  const isRecording = recordingStatus?.recording ?? false;
  const noTrackSelected = !recordOriginal && !recordProcessed;

  const handleStartRecording = async () => {
    setBusy(true);
    setError(null);
    try {
      await startAudioRecording({
        record_original: recordOriginal,
        record_processed: recordProcessed,
        subtype,
        label: label.trim() || null,
      });
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to start WAV recording.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleStopRecording = async () => {
    setBusy(true);
    setError(null);
    try {
      await stopAudioRecording();
      await loadRecordings();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to finalize WAV recording.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (filename: string) => {
    setDeletingName(filename);
    setError(null);
    try {
      await deleteAudioRecording(filename);
      await loadRecordings();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : `Failed to delete '${filename}'.`,
      );
    } finally {
      setDeletingName(null);
    }
  };

  return (
    <section className="space-y-4 rounded-md border border-[#1F1F24] bg-[#0E0E11] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <FileAudio className="h-4 w-4 text-[#A1A1AA]" />
          <div>
            <h3 className="text-sm font-semibold tracking-[-0.02em] text-[#F4F4F5]">
              Dual-Stream Recording &amp; WAV Export
            </h3>
            <p className="text-[11px] text-[#A1A1AA]">
              Records sample-synchronized raw microphone input and STFT spectral-gated output via non-blocking SoundFile writer.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isRecording ? (
            <StatusBadge
              variant="error"
              label={`Recording · ${formatRecordingTimer(recordingStatus?.duration_seconds ?? 0)}`}
            />
          ) : (
            <StatusBadge variant="planned" label="Recorder Standby" />
          )}

          <Button
            variant="secondary"
            size="sm"
            loading={loadingList}
            onClick={() => void loadRecordings()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh List
          </Button>
        </div>
      </div>

      {/* Recording Controls (Flattened) */}
      <div className="grid grid-cols-1 gap-4 border-t border-zinc-800/80 pt-4 lg:grid-cols-12 lg:items-end">
        <div className="space-y-2 lg:col-span-4">
          <span className="block text-xs font-medium text-[#A1A1AA]">
            Tracks to Capture
          </span>
          <div className="flex flex-wrap items-center gap-4 py-1.5">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#F4F4F5]">
              <input
                type="checkbox"
                checked={recordOriginal}
                disabled={isRecording}
                onChange={(e) => setRecordOriginal(e.target.checked)}
                className="accent-[#F59E0B]"
              />
              <span>Original Mic (.wav)</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#F4F4F5]">
              <input
                type="checkbox"
                checked={recordProcessed}
                disabled={isRecording}
                onChange={(e) => setRecordProcessed(e.target.checked)}
                className="accent-[#F59E0B]"
              />
              <span>Processed (.wav)</span>
            </label>
          </div>
        </div>

        <div className="lg:col-span-3">
          <Select
            label="WAV Bit Depth"
            value={subtype}
            options={SUBTYPE_OPTIONS}
            disabled={isRecording}
            onChange={setSubtype}
          />
        </div>

        <div className="space-y-1.5 lg:col-span-3">
          <label
            htmlFor="recording-label-input"
            className="block text-xs font-medium text-[#A1A1AA]"
          >
            Session Label (Optional)
          </label>
          <input
            id="recording-label-input"
            type="text"
            maxLength={32}
            value={label}
            disabled={isRecording}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. desk_mic"
            className="h-9 w-full rounded-md border border-[#1F1F24] bg-[#141418] px-3 text-xs text-[#F4F4F5] placeholder-[#52525B] transition-colors hover:border-[#2E2E36] focus:border-[#F59E0B]/70 focus:outline-none disabled:opacity-45"
          />
        </div>

        <div className="flex justify-end lg:col-span-2">
          {isRecording ? (
            <Button
              variant="danger"
              size="md"
              loading={busy}
              className="w-full"
              onClick={() => void handleStopRecording()}
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop &amp; Save
            </Button>
          ) : (
            <Button
              variant="contrast"
              size="md"
              loading={busy}
              disabled={!captureRunning || noTrackSelected}
              className="w-full"
              onClick={() => void handleStartRecording()}
            >
              <Circle className="h-3 w-3 fill-red-500 text-red-500" />
              Start Recording
            </Button>
          )}
        </div>
      </div>

      {!captureRunning && !isRecording && (
        <p className="text-xs text-[#52525B]">
          Start microphone capture above to enable dual-stream WAV recording.
        </p>
      )}

      {noTrackSelected && !isRecording && (
        <p className="text-xs text-red-400">
          Select at least one audio track (Original Mic or Processed) before recording.
        </p>
      )}

      {/* Live Active Recording Telemetry Strip */}
      {isRecording && recordingStatus && (
        <div className="grid grid-cols-2 gap-3 rounded-md border border-red-500/25 bg-red-500/5 p-3.5 text-xs sm:grid-cols-4">
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Elapsed Time
            </div>
            <div className="tabular-nums-mono mt-0.5 text-sm font-semibold text-red-300">
              {formatRecordingTimer(recordingStatus.duration_seconds)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Frames Written
            </div>
            <div className="tabular-nums-mono mt-0.5 text-sm font-semibold text-[#F4F4F5]">
              {recordingStatus.frames_written.toLocaleString()}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Format
            </div>
            <div className="tabular-nums-mono mt-0.5 truncate text-sm font-semibold text-[#F4F4F5]">
              {recordingStatus.sample_rate_hz.toLocaleString()} Hz · {recordingStatus.subtype}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Active Files
            </div>
            <div className="tabular-nums-mono mt-0.5 truncate text-xs text-[#F4F4F5]">
              {[recordingStatus.original_filename, recordingStatus.processed_filename]
                .filter(Boolean)
                .join(' + ')}
            </div>
          </div>
        </div>
      )}

      {(error || recordingStatus?.last_error) && (
        <ErrorBanner
          title="Recording Pipeline Error"
          message={error ?? recordingStatus?.last_error ?? ''}
        />
      )}

      {/* Saved Recordings List (Flattened Dividers) */}
      <div className="space-y-3 border-t border-zinc-800/80 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold tracking-[-0.02em] text-[#F4F4F5]">
            Saved WAV Recordings
          </span>
          <span className="tabular-nums-mono text-[11px] text-zinc-500">
            {recordings.length} file{recordings.length === 1 ? '' : 's'} ·{' '}
            <span className="text-[#52525B]">{recordingsDir}</span>
          </span>
        </div>

        {recordings.length > 0 ? (
          <ul className="divide-y divide-zinc-800/80 border-t border-zinc-800/80">
            {recordings.map((rec) => {
              const badge = TRACK_BADGE_MAP[rec.track_type ?? 'unknown'];
              return (
                <li
                  key={rec.filename}
                  className="flex flex-col gap-3 py-3 text-xs last:pb-0 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[#27272A] bg-[#141418] px-2 py-0.5 text-[10px] font-medium text-[#A1A1AA]">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${badge.dotClass}`}
                          aria-hidden="true"
                        />
                        {badge.label}
                      </span>
                      <span className="tabular-nums-mono truncate font-medium text-[#F4F4F5]">
                        {rec.filename}
                      </span>
                    </div>
                    <div className="tabular-nums-mono flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#A1A1AA]">
                      <span>
                        {rec.duration_seconds !== null
                          ? `${rec.duration_seconds.toFixed(2)} s`
                          : '—'}
                      </span>
                      {rec.sample_rate_hz && (
                        <span>· {rec.sample_rate_hz.toLocaleString()} Hz</span>
                      )}
                      {rec.subtype && <span>· {rec.subtype}</span>}
                      <span>· {formatBytes(rec.size_bytes)}</span>
                      <span className="text-[#52525B]">· {formatTimestamp(rec.created_at)}</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <audio
                      controls
                      preload="none"
                      src={getRecordingPlaybackUrl(rec.filename)}
                      aria-label={`Play ${rec.filename}`}
                      className="h-8 w-52 max-w-full"
                    />
                    <a
                      href={getRecordingDownloadUrl(rec.filename)}
                      download={rec.filename}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#1F1F24] bg-[#141418] px-2.5 py-1.5 text-xs font-medium text-[#F4F4F5] transition-colors hover:border-[#2E2E36] hover:bg-[#1A1A20]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>
                    <Button
                      variant="danger"
                      size="sm"
                      loading={deletingName === rec.filename}
                      onClick={() => void handleDelete(rec.filename)}
                      aria-label={`Delete ${rec.filename}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            icon={FileAudio}
            title="No WAV recordings saved yet"
            description="Record microphone input and spectral-gated audio above to inspect playback and download WAV files."
          />
        )}
      </div>
    </section>
  );
}
