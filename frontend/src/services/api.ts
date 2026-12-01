import type {
  ApiErrorBody,
  AudioDevicesResponse,
  AudioMonitoringConfig,
  AudioSessionStatus,
  AudioStartRequest,
  CalibrationStatus,
  ConvolutionRequest,
  ConvolutionResponse,
  DashboardOverviewResponse,
  ExperimentSummary,
  FFTRequest,
  FFTResponse,
  HealthResponse,
  LaplaceRequest,
  LaplaceResponse,
  LTISystemRequest,
  LTISystemResponse,
  ModuleStatusResponse,
  NoiseSuppressionParams,
  RecordingListResponse,
  RecordingStartRequest,
  RecordingStatus,
  RecordingStopResponse,
  SamplingRequest,
  SamplingResponse,
  SignalGenerateRequest,
  SignalGenerateResponse,
  SignalOperationRequest,
  SignalOperationResponse,
  SystemInfoResponse,
  UserPreferences,
  ZTransformRequest,
  ZTransformResponse,
} from '../types/api';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export class ApiClientError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function parseErrorPayload(status: number, payload: unknown): ApiClientError {
  if (payload && typeof payload === 'object') {
    const body = payload as ApiErrorBody;
    if (body.error && typeof body.error.message === 'string') {
      return new ApiClientError(
        status,
        body.error.code ?? `HTTP_${status}`,
        body.error.message,
        body.error.details,
      );
    }
    if (Array.isArray(body.detail) && body.detail.length > 0) {
      const first = body.detail[0] as { msg?: string; loc?: unknown[] };
      const loc = Array.isArray(first.loc) ? first.loc.slice(1).join('.') : '';
      const msg = first.msg ?? 'Validation failed';
      return new ApiClientError(
        status,
        'VALIDATION_ERROR',
        loc ? `${loc}: ${msg}` : msg,
        { detail: body.detail },
      );
    }
    if (typeof body.detail === 'string') {
      return new ApiClientError(status, `HTTP_${status}`, body.detail);
    }
  }
  return new ApiClientError(status, `HTTP_${status}`, `Request failed with status ${status}`);
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 10000,
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
      signal: controller.signal,
    });

    const contentType = response.headers.get('content-type') ?? '';
    const isJson = contentType.includes('application/json');
    const body = isJson ? await response.json() : await response.text();

    if (!response.ok) {
      throw parseErrorPayload(response.status, body);
    }

    return body as T;
  } catch (err) {
    if (err instanceof ApiClientError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      if (timedOut) {
        throw new ApiClientError(0, 'TIMEOUT', `Request timed out after ${timeoutMs} ms`);
      }
      throw err;
    }
    const message =
      err instanceof Error ? err.message : 'Unable to reach WaveLab backend service';
    throw new ApiClientError(0, 'NETWORK_ERROR', message);
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

export function fetchHealth(): Promise<HealthResponse> {
  return request<HealthResponse>('/api/health');
}

export function fetchSystemInfo(): Promise<SystemInfoResponse> {
  return request<SystemInfoResponse>('/api/system/info');
}

export function fetchDashboardOverview(): Promise<DashboardOverviewResponse> {
  return request<DashboardOverviewResponse>('/api/dashboard/overview');
}

export function fetchSettings(): Promise<UserPreferences> {
  return request<UserPreferences>('/api/settings');
}

export function updateSettings(prefs: UserPreferences): Promise<UserPreferences> {
  return request<UserPreferences>('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(prefs),
  });
}

export function resetSettings(): Promise<UserPreferences> {
  return request<UserPreferences>('/api/settings/reset', {
    method: 'POST',
  });
}

export function fetchModuleStatus(
  modulePath:
    | '/api/signals/status'
    | '/api/transforms/status'
    | '/api/systems/status'
    | '/api/audio/status',
): Promise<ModuleStatusResponse> {
  return request<ModuleStatusResponse>(modulePath);
}

export function generateSignal(
  payload: SignalGenerateRequest,
  signal?: AbortSignal,
): Promise<SignalGenerateResponse> {
  return request<SignalGenerateResponse>('/api/signals/generate', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
  });
}

export function applySignalOperation(
  payload: SignalOperationRequest,
  signal?: AbortSignal,
): Promise<SignalOperationResponse> {
  return request<SignalOperationResponse>('/api/signals/operate', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
  });
}

export function computeFFT(
  payload: FFTRequest,
  signal?: AbortSignal,
): Promise<FFTResponse> {
  return request<FFTResponse>('/api/transforms/fft', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
  });
}

export function saveExperiment(
  title: string,
  module: string,
): Promise<ExperimentSummary> {
  return request<ExperimentSummary>('/api/experiments', {
    method: 'POST',
    body: JSON.stringify({ title, module }),
  });
}

export function computeLaplace(
  payload: LaplaceRequest,
  signal?: AbortSignal,
): Promise<LaplaceResponse> {
  return request<LaplaceResponse>('/api/transforms/laplace', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
  });
}

export function computeZTransform(
  payload: ZTransformRequest,
  signal?: AbortSignal,
): Promise<ZTransformResponse> {
  return request<ZTransformResponse>('/api/transforms/z-transform', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
  });
}

export function computeConvolution(
  payload: ConvolutionRequest,
  signal?: AbortSignal,
): Promise<ConvolutionResponse> {
  return request<ConvolutionResponse>('/api/systems/convolution', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
  });
}

export function analyzeLTISystem(
  payload: LTISystemRequest,
  signal?: AbortSignal,
): Promise<LTISystemResponse> {
  return request<LTISystemResponse>('/api/systems/lti', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
  });
}

export function analyzeSampling(
  payload: SamplingRequest,
  signal?: AbortSignal,
): Promise<SamplingResponse> {
  return request<SamplingResponse>('/api/systems/sampling', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
  });
}

export function fetchAudioDevices(): Promise<AudioDevicesResponse> {
  return request<AudioDevicesResponse>('/api/audio/devices');
}

export function fetchAudioStatus(): Promise<AudioSessionStatus> {
  return request<AudioSessionStatus>('/api/audio/status');
}

export function startAudioSession(
  payload: AudioStartRequest,
): Promise<AudioSessionStatus> {
  return request<AudioSessionStatus>('/api/audio/start', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function stopAudioSession(): Promise<AudioSessionStatus> {
  return request<AudioSessionStatus>('/api/audio/stop', {
    method: 'POST',
  });
}

export function updateAudioParams(
  payload: NoiseSuppressionParams,
): Promise<AudioSessionStatus> {
  return request<AudioSessionStatus>('/api/audio/params', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function updateAudioMonitoring(
  payload: AudioMonitoringConfig,
): Promise<AudioSessionStatus> {
  return request<AudioSessionStatus>('/api/audio/monitoring', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function startNoiseCalibration(
  durationS = 1.5,
): Promise<CalibrationStatus> {
  return request<CalibrationStatus>('/api/audio/calibrate', {
    method: 'POST',
    body: JSON.stringify({ duration_s: durationS }),
  });
}

export function resetNoiseCalibration(): Promise<CalibrationStatus> {
  return request<CalibrationStatus>('/api/audio/calibrate/reset', {
    method: 'POST',
  });
}

export function startAudioRecording(
  payload: RecordingStartRequest,
): Promise<RecordingStatus> {
  return request<RecordingStatus>('/api/audio/record/start', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function stopAudioRecording(): Promise<RecordingStopResponse> {
  return request<RecordingStopResponse>('/api/audio/record/stop', {
    method: 'POST',
  });
}

export function fetchAudioRecordings(): Promise<RecordingListResponse> {
  return request<RecordingListResponse>('/api/audio/recordings');
}

export function deleteAudioRecording(
  filename: string,
): Promise<{ deleted: boolean; filename: string }> {
  return request<{ deleted: boolean; filename: string }>(
    `/api/audio/recordings/${encodeURIComponent(filename)}`,
    {
      method: 'DELETE',
    },
  );
}

export function getRecordingPlaybackUrl(filename: string): string {
  return `/api/audio/recordings/${encodeURIComponent(filename)}`;
}

export function getRecordingDownloadUrl(filename: string): string {
  return `/api/audio/recordings/${encodeURIComponent(filename)}?download=1`;
}
