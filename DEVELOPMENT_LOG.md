# WaveLab Development Log

## 1. Architecture Summary

WaveLab is structured as a decoupled local web application separating presentation/visualization (React + TypeScript + Vite + Tailwind CSS + Plotly.js) from mathematical DSP computation and real-time audio processing (Python + FastAPI + Uvicorn):

- **Module Independence**:
  - **Module A (`Signal Learning Studio`)**: Isolated workspace for educational Signal & Systems computation (`/api/signals/*`, `/api/transforms/*`, `/api/systems/*`) powered by NumPy, SciPy, and SymPy.
  - **Module B (`Real-Time Audio Lab`)**: Isolated workspace for live microphone acquisition, STFT spectral gating, opt-in monitoring, and WAV recording (`/api/audio/*` + `/ws/audio/stream`) powered by SoundDevice and SoundFile.
  - Modules share only base UI primitives and reusable Plotly.js chart wrappers (`src/components/charts/`), never workflow state or mixed controls.
- **Real-Time Audio Pipeline Strategy (Phases 4–6)**:
  - Microphone capture and processed output run natively inside Python via `sounddevice` callbacks.
  - Callbacks only push/pop bounded frames without blocking DSP, locks, or network I/O (producer-consumer architecture).
  - Decimated waveforms, spectra, and level metrics stream over WebSocket (`/ws/audio/stream`) rather than HTTP polling.
- **Local Persistence**:
  - Workspace defaults are validated by Pydantic (`UserPreferences`) and stored locally in `backend/app_state/preferences.json`.
  - WAV exports will live in `backend/recordings/` (scanned dynamically by `GET /api/dashboard/overview`).

---

## 2. Platform & Dependency Audit

- **OS**: Ubuntu 24.04.5 LTS (`Linux-7.0.0-38-generic-x86_64-with-glibc2.39`)
- **Python Environment**: Python `3.12.3` with isolated `uv` virtual environment at `backend/.venv`:
  - `fastapi==0.165.0`, `uvicorn==0.54.0`, `pydantic==2.14.4`, `pydantic-settings==2.16.3`
  - `numpy==2.5.5`, `scipy==1.18.1`, `sympy==1.14.0`
  - `sounddevice==0.5.6`, `soundfile==0.14.0`
  - `pytest==9.2.0`, `httpx==0.28.1`
- **Node.js Toolchain**: `node` and `npm` were absent on the host initially; installed userspace Node.js `v24.22.3` (LTS) and `npm 11.19.1` under `/home/minh/.local/lib/node-v24.22.3-linux-x64` symlinked into `/home/minh/.local/bin`.
- **Native Audio Libraries & Devices**:
  - `libportaudio.so.2` and `libsndfile.so.1` are present on the host (`PortAudio V19.6.0-devel`).
  - `sounddevice` reports `3` input devices and `12` output devices (PipeWire/ALSA `default`, `HDA Intel PCH: ALC257 Analog`).
  - **Caveat**: On headless/sandboxed environments or sessions without active audio servers, PortAudio device enumeration can fail; `/api/system/info` and `/api/audio/status` wrap probing safely so the API remains operational and reports errors explicitly.

---

## 3. Phased Implementation Checklist

- [x] **Phase 1 — Project Foundation**
  - [x] Inspect workspace and audit toolchain/audio drivers
  - [x] Initialize modular `backend/` and `frontend/` directory layout
  - [x] Configure Python venv and Node/Vite dependencies
  - [x] Implement `/api/health`, `/api/system/info`, `/api/dashboard/overview`, `/api/settings` (+ `/reset`), and honest HTTP 501 / WS stubs for Phases 2–6
  - [x] Implement dark scientific design system (`#0B0D12`, `#11151D`, `#171C26`, `#35D6E8`, `#9B8CFF`, `Inter`, `JetBrains Mono`)
  - [x] Implement persistent sidebar, top bar, routing, Dashboard, Learning Studio shell, Audio Lab shell, and Settings page
  - [x] Verify backend pytest, TypeScript/Vite build, proxy connectivity, and live browser UI
- [x] **Phase 2 — Signal Learning Studio** (Signal Generator, Signal Operations, WaveformVisualizer, FrequencySpectrum, FFT analysis)
- [x] **Phase 3 — Advanced Mathematical Tools** (Laplace Transform, Z-Transform, Convolution Explorer, LTI System Explorer, Sampling/Aliasing)
- [x] **Phase 4 — Audio Acquisition** (Microphone discovery, non-blocking SoundDevice capture, ring buffering, WebSocket waveform streaming)
- [x] **Phase 5 — Real-Time Noise Suppression** (Noise calibration, STFT spectral gating, overlap-add reconstruction, opt-in monitoring, live spectrograms)
- [x] **Phase 6 — Recording and Optimization** (Dual-stream WAV recording, export, memory/CPU profiling, error handling polish)
- [x] **Phase 7 — Final Testing and Documentation** (Full test suite, `README.md`, DSP derivations, API docs, known limitations)

---

## 4. Phase 1 Log Entry

### What Was Implemented
- **Root**: `.gitignore`, `DEVELOPMENT_LOG.md`.
- **Backend (`backend/`)**:
  - `requirements.txt`, `pyproject.toml`, `.venv/`
  - `app/main.py` (`create_app` factory, CORS, structured exception handlers)
  - `app/core/config.py`, `app/core/exceptions.py`, `app/core/preferences_store.py`
  - `app/models/schemas.py` (`HealthResponse`, `SystemInfoResponse`, `AudioSubsystemInfo`, `ModuleReadiness`, `UserPreferences`, `DashboardOverviewResponse`)
  - `app/api/routes/health.py` (health, runtime stack/PortAudio diagnostics, dashboard overview scanning `recordings_dir`, settings CRUD/reset)
  - `app/api/routes/signals.py`, `transforms.py`, `systems.py`, `audio.py` (status endpoints and structured HTTP 501 / WebSocket stubs)
  - Module scaffolds for `app/dsp/*` and `app/audio/*`
  - `tests/conftest.py` and `tests/test_health.py`
- **Frontend (`frontend/`)**:
  - Vite + React 19 + TypeScript (strict) + Tailwind CSS v4 + Framer Motion + Lucide React + `plotly.js-dist-min`
  - `vite.config.ts` proxying `/api` and `/ws` to `127.0.0.1:8000`
  - `src/services/api.ts`, `src/services/websocket.ts`, `src/types/api.ts`, `src/utils/format.ts`
  - `src/hooks/useBackendHealth.ts`, `src/hooks/useSettings.ts`
  - Reusable components: `StatusBadge`, `Tooltip`, `EmptyState`, `ErrorBanner`, `LoadingState`, `PhaseNotice`, `Button`, `Toggle`, `Select`, `NumberInput`, `PlotlyChart` + `plotlyTheme.ts`
  - Layout: `Sidebar`, `TopBar`, `AppLayout`
  - Pages: `DashboardPage`, `LearningStudioPage` (all 7 submodule tabs), `AudioLabPage` (real PortAudio hardware readiness + pipeline phase notices), `SettingsPage` (diagnostics + persisted defaults)

### Issues Discovered & Fixed During Phase 1 Verification
1. **`sounddevice._InputOutputPair` length check**: During live `/api/system/info` probing, `len(sd.default.device)` raised `object of type '_InputOutputPair' has no len()`. Fixed `probe_audio_subsystem()` in `backend/app/api/routes/health.py` to index `defaults[0]` and `defaults[1]` directly and added a regression assertion in `backend/tests/test_health.py`.
2. **HTML5 `step` validation on Settings Duration input**: During browser verification, `<input type="number" min={0.01} max={60} step={0.1} value={1}>` blocked form submission because `1.0` was not an exact `0.01 + 0.1*k` increment. Fixed `SettingsPage.tsx` to use `step={0.01}` for duration and `step={1}` for sampling rate, plus added `whitespace-nowrap` / grid responsiveness polish.

### Verification Results (All Executed After Final Edits)
- **Backend pytest (`backend/.venv/bin/pytest -v`)**: `21 passed, 1 warning in 0.38s` (0 failures).
- **Frontend TypeScript & Vite build (`npx tsc --noEmit && npm run build`)**: Exit code `0`, `2024 modules transformed`, built `dist/` cleanly (`index.html`, CSS, JS bundle).
- **Live HTTP / Vite Proxy Checks (`curl`)**: Verified `200 OK` JSON on `/api/health`, `/api/system/info` (`available: true`, `input_device_count: 3`, `output_device_count: 12`), `/api/dashboard/overview`, `/api/settings`, and HTTP `501 NOT_IMPLEMENTED` on `POST /api/signals/generate`.
- **Browser E2E Navigation & Interaction Check (1280×800)**:
  - Verified Dashboard rendering, dark theme, online status badges, and both workspace cards.
  - Verified Navigation to `/learning-studio`, all 7 submodule tabs, and live `GET /api/systems/status` inspection.
  - Verified `/audio-lab` real PortAudio readiness telemetry.
  - Verified `/settings` `Test Connection`, changing `Default FFT Size` to `2048`, `Save Preferences` (`PUT /api/settings` `200`, persisted across reload), and `Reset to Defaults` (`POST /api/settings/reset` `200`, restored `1024`).
  - `0` console errors, `0` uncaught page errors, `0` failed network requests.

### Known Limitations at End of Phase 1
- Educational DSP algorithms (Phases 2–3) and real-time audio capture/suppression/recording (Phases 4–6) are intentionally unimplemented and return structured HTTP 501 / honest phase readiness notices.
- `PlotlyChart` component is built and typechecked, and will receive live trace integration starting in Phase 2.

### Remaining Tasks
- Proceed to **Phase 2 — Signal Learning Studio** (Signal Generator, Signal Operations, WaveformVisualizer, FrequencySpectrum, FFT analysis) upon user approval.

---

## 5. Phase 2 Log Entry

### What Was Implemented
- **Backend DSP Modules (`backend/app/dsp/`)**:
  - `signal_generator.py`: Exact evaluation of 8 signal types (`sine`, `cosine`, `square`, `triangle`, `sawtooth`, `unit_impulse`, `unit_step`, `exponential`), multi-component superposition, separate continuous reference (`t_c`) vs. discrete sample (`t_d[n] = t_start + n / f_s`) grids, Nyquist aliasing detection (`max_periodic_freq > f_s / 2`), and signal metrics (`peak`, `rms`, `mean`, `energy`).
  - `signal_operations.py`: Analytical evaluation of `add`, `subtract`, `multiply`, `time_shift`, `time_scale` (`a > 0`), `time_reversal`, and `amplitude_scale` with exact formula formatting, explanatory notes, impulse marker coordinate transforms, and before/after metric comparisons.
  - `fourier.py`: Single-sided windowed DFT via `numpy.fft.rfft`, coherent-gain amplitude normalization across `rectangular` (`boxcar`), `hann`, `hamming`, and `blackman` windows (`fftbins=True`), linear/dB magnitude, threshold-masked phase (`rad`/`deg`), `scipy.signal.find_peaks` dominant peak extraction, zero-padding support, CFT vs. DFT vs. FFT conceptual notes, and `reconstruct_from_rfft` for IFFT verification.
- **Backend State & API (`backend/app/`)**:
  - Updated `core/config.py` (`current_phase = 2`, `app_version = 0.2.0`), added `core/experiment_store.py` (`backend/app_state/experiments.json`), updated `main.py`.
  - Expanded `models/schemas.py` with Phase 2 request/response Pydantic models.
  - Implemented `POST /api/signals/generate`, `POST /api/signals/operate`, `POST /api/transforms/fft`, `POST /api/experiments`, `DELETE /api/experiments`, and updated module readiness status endpoints.
- **Backend Automated Tests (`backend/tests/`)**:
  - Updated `test_health.py`, and created `test_signal_generator.py`, `test_signal_operations.py`, and `test_fourier.py`.
- **Frontend Shared Visualizers, Controls & Module A Workspaces (`frontend/src/`)**:
  - Updated `vite.config.ts` (`manualChunks` for `plotly.js-dist-min`), `types/api.ts`, and `services/api.ts` (abortable Phase 2 endpoints + experiment saving).
  - Created `components/controls/SliderControl.tsx`, `components/controls/SignalComponentEditor.tsx`, `components/controls/SaveExperimentButton.tsx`, and updated `NumberInput.tsx` (`step="any"` + responsive `flex-wrap`).
  - Built reusable visualizers `components/charts/WaveformVisualizer.tsx` (distinct continuous lines, discrete stems/markers, and impulse markers) and `components/charts/FrequencySpectrum.tsx` (magnitude Linear/dB + peak markers + phase).
  - Implemented `features/signal-generator/SignalGeneratorWorkspace.tsx`, `features/signal-operations/SignalOperationsWorkspace.tsx`, and `features/fourier/FourierWorkspace.tsx`, wired into `LearningStudioPage.tsx`, `DashboardPage.tsx`, and `TopBar.tsx`.

### Issues Discovered & Fixed During Phase 2 Verification
1. **Plotly `ResizeObserver` uncaught promise error on unmount/tab switch**: Switching rapidly from Fourier Transform to Signal Operations triggered `Uncaught (in promise) Error: Resize must be passed a displayed plot div element.` Fixed `PlotlyChart.tsx` to check `disposed || !el.isConnected || el.clientWidth === 0 || el.clientHeight === 0` and attach `.catch()` to `Promise.resolve(PlotlyLib.Plots.resize(el))`.
2. **Narrow grid label overlap in `NumberInput`**: On 1280×800 in `SignalGeneratorWorkspace`, `[2 – 20000]` beside `Sampling Rate (fs)` slightly encroached on `Start Time`. Added `min-w-0` and `flex-wrap` in `NumberInput.tsx` so range hints wrap cleanly inside their column.

### Verification Results (All Executed After Final Edits)
- **Backend pytest (`backend/.venv/bin/pytest -v`)**: `35 passed, 1 warning in 0.55s` (0 failures), covering all 8 waveforms, superposition, Nyquist aliasing, all 7 signal operations, windowed FFT peak/amplitude/phase accuracy, IFFT reconstruction, Parseval identity, experiment persistence, and Phase 3–4 HTTP 501 stubs.
- **Frontend TypeScript & Vite build (`npx tsc --noEmit && npm run build`)**: Exit code `0`, `2037 modules transformed`, built `dist/` cleanly with separate `plotly` chunk (`4,843.01 kB`).
- **Browser E2E Verification (`http://127.0.0.1:5173` at `1280×800`)**:
  - **Signal Generator**: Verified default `x(t) = 2·sin(2π·5t) + 3·sin(2π·10t)`, discrete `N = 200`, `Nyquist = 100.0 Hz`, real Plotly SVG plot, adding a 3rd component, Aliasing Demo warning banner, saving experiment, and `"Analyze in FFT"` handoff.
  - **Fourier Transform**: Verified all 3 Plotly charts, peaks at `10.00 Hz` (`3.0000`) and `5.00 Hz` (`2.0000`), Hann → Blackman window (`ENBW 1.50 → 1.73 bins`), Linear ↔ dB toggle, and CFT vs. DFT vs. FFT theory cards.
  - **Signal Operations**: Verified `y(t) = x(t - 0.25)` → `y(t) = x(t + 0.5)`, binary `Multiplication` (`y(t) = x₁(t) · x₂(t)`), and `Stacked Split` dual-chart view.
  - **Dashboard & Stability**: Verified saved experiment under Recent Experiments, `Ready` status for Signal Generator & Fourier modules, `overlaps: false` on Signal Generator inputs, `0` console errors, `0` uncaught page errors, and `0` failed network requests.

### Known Limitations at End of Phase 2
- Phase 3 submodules (Laplace Transform, Z-Transform, Convolution Explorer, LTI System Explorer) and Phases 4–6 Real-Time Audio Lab remain intentionally unimplemented with HTTP 501 / honest phase readiness panels.
- FFT analysis operates on real-valued inputs (`rfft`) and capped raw sample arrays (`<= 32,768`).

### Remaining Tasks
- Proceed to **Phase 3 — Advanced Mathematical Tools** (Laplace Transform, Z-Transform, Convolution Explorer, LTI System Explorer, Sampling & Aliasing experiments) upon user approval.

---

## 6. Phase 3 Log Entry

### What Was Implemented
- **Backend DSP Modules (`backend/app/dsp/`)**:
  - `_symbolic_utils.py`: Safe SymPy expression parser (rejecting unsafe tokens/unknown symbols, supporting implicit multiplication and `^` exponent syntax) and rational complex root clustering (`group_complex_roots`, `extract_rational_poles_zeros`).
  - `laplace.py`: Symbolic forward $L\{f(t)\}$ and inverse $L^{-1}\{F(s)\}$ via SymPy with verified ROC extraction, explicit rejection of unevaluated transforms (`LaplaceTransform`, `InverseLaplaceTransform`, `Integral`, `meijerg`), rational s-plane poles/zeros, derivation steps, and bounded numerical time preview on $[0, 5]$ s.
  - `z_transform.py`: Forward Z-transforms (`unit_impulse`, `unit_step`, `exponential`, `finite_sequence`) and causal proper rational inverse Z-transforms with `scipy.signal.lfilter` sequence computation, verified ROC & BIBO stability, and partial-fraction symbolic inverse cross-verified numerically against `lfilter`.
  - `convolution.py`: Step-by-step discrete linear convolution $y[n] = x[n] * h[n]$ over arbitrary start indices, returning flipped-and-shifted $h[n - k]$, pointwise products, and algebraic equation breakdowns per shift $n$.
  - `filters.py`: LTI system explorer supporting `moving_average`, `first_order_lowpass`, `first_difference`, `echo`, and `custom` FIR impulse responses with exact DTFT frequency response via `scipy.signal.freqz`, step response, causality, BIBO stability, and DC gain.
  - `sampling.py`: Nyquist-Shannon sampling theorem experiments with exact frequency folding ($f_{\text{signed}} = f_0 - \text{round}(f_0/f_s)f_s$), phase-inversion detection, Whittaker-Shannon `sinc` vs. Zero-Order Hold (`zoh`) reconstruction, RMSE, and sampled magnitude spectrum.
- **Backend Schemas, Config & Routes**:
  - Updated `core/config.py` (`current_phase = 3`, `app_version = "0.3.0"`), expanded `models/schemas.py`, wired `POST /api/transforms/laplace`, `POST /api/transforms/z-transform`, `POST /api/systems/convolution`, `POST /api/systems/lti`, and `POST /api/systems/sampling`, and marked Phase 3 modules ready in `health.py`.
- **Backend Automated Tests (`backend/tests/`)**:
  - Updated `test_health.py`; created `test_laplace.py`, `test_z_transform.py`, `test_convolution_and_lti.py`, and `test_sampling.py`.
- **Frontend Shared Visualizers & Workspaces (`frontend/src/`)**:
  - Updated `types/api.ts`, `services/api.ts`, and `utils/format.ts` (`parseNumberSequence`).
  - Built reusable Plotly visualizers `DiscreteSignalVisualizer.tsx`, `PoleZeroPlot.tsx` (`s`-plane & `z`-plane with 1:1 aspect ratio, unit circle, and ROC overlays), and `SystemResponsePlot.tsx`.
  - Built `LaplaceWorkspace.tsx`, `ZTransformWorkspace.tsx`, `ConvolutionWorkspace.tsx`, `LTISystemWorkspace.tsx`, and `SamplingAliasingWorkspace.tsx`; wired all 8 Module A tabs in `LearningStudioPage.tsx` and updated `DashboardPage.tsx`.

### Issues Discovered & Fixed During Phase 3 Verification
1. **SymPy 1.14 `meijerg` and `Heaviside` `lambdify` signature**:
   - `sp.MeijerG` does not exist in SymPy 1.14 (`sp.meijerg` is lowercase).
   - `sp.lambdify` invokes `Heaviside(x, h0)` with two arguments, causing a 1-arg lambda override to fall back to unavailable preview. Updated override to `lambda x, _h0=1.0: np.where(x >= 0.0, 1.0, 0.0)`.
   - Passed `locals={"t": t}` in `test_laplace.py` `sp.sympify` calls so real-assumed `Symbol("t")` matched consistently.

### Verification Results (All Executed After Final Edits)
- **Backend pytest (`backend/.venv/bin/pytest -v`)**: `61 passed, 1 warning in 3.63s` (0 failures), covering all Phase 1–3 tests.
- **Frontend TypeScript & Vite build (`npx tsc --noEmit && npm run build`)**: Exit code `0`, `2045 modules transformed`, built `dist/` cleanly.
- **Browser E2E Verification (`http://127.0.0.1:5173` at `1280×800`)**:
  - **Dashboard**: Verified `Phase 3 · Advanced Math Tools`, `Module A Complete`, and `Ready` status for `Laplace & Z-Transform` and `Convolution & LTI Systems`.
  - **Sampling & Aliasing**: Verified `45 Hz @ 60 Hz` (`Aliased`, apparent `15.00 Hz`, phase inversion `Yes (180°)`) and `Oversampled (5 Hz @ 50 Hz)` (`Nyquist Satisfied`).
  - **Laplace Transform**: Verified forward `exp(-2*t)` (`1/(s + 2)`, `Re(s) > -2`, s-plane pole-zero + preview), inverse `3/(s^2 + 9)` (`sin(3*t)*Heaviside(t)`), and graceful HTTP 400 ErrorBanner on unsupported `exp(t**2)`.
  - **Z-Transform**: Verified forward `0.7^n u[n]` (`BIBO Stable`, z-plane unit circle + ROC `|z| > 0.7`) and inverse `z/(z - 0.5)` (`1·0.5^n·u[n]`).
  - **Convolution Explorer**: Verified all 5 stem plots and interactive `Next Step` / `Prev Step` updates across shift index `n` and equation breakdown.
  - **LTI System Explorer**: Verified `First-Order Low-Pass (IIR)` (`Causal`, `BIBO Stable`, `DC Gain: 1.00`, `x[n]`, `h[n]`, `y[n]`, `SystemResponsePlot`, and `s[n]`).
  - **Stability**: `0` console errors, `0` uncaught page errors, `0` unexpected HTTP failures.

### Known Limitations at End of Phase 3
- Inverse Z-transform closed-form symbolic text is omitted (`symbolic_result: null`) for higher-order repeated complex quadratic factors while exact `lfilter` numerical samples, poles, zeros, and ROC are still provided.
- Real-Time Audio Lab (Phases 4–6) remains intentionally unimplemented until Phase 4.

### Remaining Tasks
- Proceed to **Phase 4 — Audio Acquisition** (microphone discovery, non-blocking SoundDevice capture, ring buffering, WebSocket waveform streaming) upon user approval.

---

## 7. Phases 4 & 5 Log Entry

### What Was Implemented
- **Backend Real-Time Audio Engine (`backend/app/audio/`)**:
  - `audio_capture.py`: Non-blocking SoundDevice `InputStream` producer backed by a bounded `queue.Queue(maxsize=64)` (callback performs only overflow checks, slice copy, and `put_nowait`), plus `enumerate_audio_devices()` and `negotiate_input_sample_rate()` (48 kHz default with graceful fallback).
  - `noise_estimator.py`: Thread-safe `NoiseEstimator` accumulating per-bin STFT power spectra over a configurable calibration window (`duration_s = 1.5` default) and computing Parseval noise floor in dBFS.
  - `spectral_gate.py`: `SpectralGateProcessor` implementing `fft_size = 1024`, `hop_size = 256` (75% overlap) periodic square-root Hann analysis/synthesis COLA overlap-add (`16.0 ms` lookahead @ 48 kHz), spectral subtraction/gating with adjustable `strength`, `noise_floor_db`, `smoothing`, `[freq_min_hz, freq_max_hz]` band clamping, 3-bin spectral smoothing, asymmetric temporal smoothing, and 64-bin spectrogram summarization.
  - `audio_output.py`: Opt-in `AudioOutput` playback consumer stream with bounded queue, zero-fill underflow counter, volume scaling, and mute control.
  - `audio_manager.py`: Producer-consumer session orchestrator managing the dedicated DSP worker thread, stream error/disconnect recovery, injectable stream factories for deterministic testing, and decoupled decimated WebSocket telemetry snapshots.
- **Backend Config, Schemas & Routes**:
  - Updated `core/config.py` (`current_phase = 5`, `app_version = "0.5.0"`), expanded `models/schemas.py`, added FastAPI `lifespan` cleanup in `main.py`, wired `GET /api/audio/status`, `GET /api/audio/devices`, `POST /api/audio/start`, `POST /api/audio/stop`, `PUT /api/audio/params`, `PUT /api/audio/monitoring`, `POST /api/audio/calibrate`, `POST /api/audio/calibrate/reset`, and `WS /ws/audio/stream` in `routes/audio.py` (while keeping `/api/audio/record/start` and `/stop` on Phase 6 HTTP 501 stubs).
- **Backend Automated Tests (`backend/tests/`)**:
  - Updated `test_health.py`; created `test_audio_pipeline.py` testing COLA unity reconstruction (`< 1e-5`), synthetic speech + white noise calibration & SNR gain (`> +5 dB`, `+6.07 dB` observed with `r = 0.9606`), out-of-band preservation, DSP block latency (`< 5 ms`), sample rate fallback negotiation, WebSocket telemetry, and simulated stream disconnect recovery.
- **Frontend Module B (`frontend/src/`)**:
  - Added Audio Lab interfaces and typed API callers in `types/api.ts` and `services/api.ts`.
  - Created `components/charts/SpectrogramVisualizer.tsx` (Plotly heatmap over rolling frames and 64 frequency bins).
  - Created `features/noise-cancellation/AudioLevelMeter.tsx` and `RealTimeAudioWorkspace.tsx`; updated `AudioLabPage.tsx` and `DashboardPage.tsx`.

### Issues Discovered & Fixed During Phases 4 & 5 Verification
1. **Default `freq_max_hz = 8000` vs. 48 kHz broadband noise**: With Nyquist at 24 kHz, capping gating at 8 kHz left 67% of uniform broadband noise unattenuated (`+1.42 dB` total SNR gain). Widened default `freq_max_hz` to `20000.0` Hz (`freq_min_hz = 60.0` Hz), raising broadband SNR gain on synthetic speech + 5 dB white noise to `+6.07 dB` (`corr = 0.9606`).
2. **Boundary transient in frequency-band test**: Checking `out_80[delay:]` from sample 0 included the `t = 0` step-onset Hann sidelobe transient (`0.0126`); verified steady-state out-of-band pass-through cleanly after the initial `fft_size`-sample startup edge (`< 1e-3`).

### Verification Results (All Executed After Final Edits)
- **Backend pytest (`backend/.venv/bin/pytest -v`)**: `66 passed, 1 warning in 4.50s` (0 failures), covering all Phase 1–5 tests.
- **Frontend TypeScript & Vite build (`npx tsc --noEmit && npm run build`)**: Exit code `0`, `2049 modules transformed`, built `dist/` cleanly.
- **Live Hardware & Browser E2E Verification (`http://127.0.0.1:5173` at `1280×800`)**:
  - **Dashboard**: Confirmed `Phase 5 · Real-Time Suppression`, `Phases 4–5 Active`, and `Ready` status for `Microphone Acquisition` and `Real-Time Noise Suppression`.
  - **Real-Time Audio Lab (`/audio-lab`)**: Verified 3 input / 12 output PortAudio devices loaded, `WS: connected`, opt-in monitoring OFF by default, live 48 kHz microphone capture (`0 / 0` overflows/underflows, `1.35–3.51 ms` DSP block time, `16.0 ms` STFT lookahead, `2191` blocks processed), live level meters & all 4 Plotly waveform/spectrogram plots, background noise calibration (`100%`, `Gating Active`), live `PUT /api/audio/params` bypass/enable toggle, `Stop Capture`, and `Reset` calibration.
  - **Stability**: `0` console errors, `0` uncaught page errors, `0` failed network requests.

### Known Limitations at End of Phase 5
- Stationary STFT spectral gating attenuates steady noise effectively when calibrated in silence, but rapid non-stationary background transients require recalibration; excessive strength/low floor can introduce mild speech attenuation or musical-noise artifacts.
- Dual-stream WAV recording and export (Phase 6) remain intentionally unimplemented (`501 NOT_IMPLEMENTED`).

### Remaining Tasks
- Proceed to **Phase 6 — Recording and Optimization** (dual-stream original/processed WAV recording, export, memory/CPU optimization, error handling & UI refinement) upon user approval.

---

## 8. Phase 6 Log Entry

### What Was Implemented
- **Backend Dual-Stream Non-Blocking WAV Recorder (`backend/app/audio/recorder.py`)**:
  - `AudioRecorder`: Queues sample-synchronized original microphone and processed spectral-gated mono blocks onto a bounded `queue.Queue(maxsize=128)` drained by a dedicated `wavelab-wav-writer` background thread so disk I/O never runs inside PortAudio callbacks or stalls the DSP worker.
  - Supports `PCM_16` (16-bit PCM WAV) and `FLOAT` (32-bit float WAV), configurable original/processed track selection, sanitized optional labels (`sanitize_recording_label`), and guaranteed `SoundFile.flush()` + `SoundFile.close()` inside `finally` blocks on manual stop, capture stop, or stream disconnect.
  - Path-safe filename and inspection utilities (`infer_track_type`, `resolve_recording_path`, `inspect_recording_file`, `list_recordings`) rejecting path separators, `..`, and non-WAV suffixes.
- **Backend Optimization, Routes & Schemas**:
  - `SpectralGateProcessor` (`backend/app/audio/spectral_gate.py`): Replaced per-block/per-hop `np.concatenate` allocations with preallocated contiguous float64 scratch buffers shifted once per block, and vectorized 64-bin spectrogram pooling with `np.maximum.reduceat`.
  - `AudioManager` (`backend/app/audio/audio_manager.py`) & `main.py`: Precomputed `_DECIMATE_2048_IDX` decimation indices, direct `np.dot` RMS energy computation in `_level_dbfs`, single pre-lock `_device_enumerator()` lookup on `start()`, `recordings_dir` constructor injection, and `start_recording` / `stop_recording` / `list_recordings` / `get_recording_path` / `delete_recording` methods.
  - `routes/audio.py`, `routes/health.py`, `core/config.py` (`current_phase = 6`, `app_version = "0.6.0"`), and `models/schemas.py`: Replaced Phase 6 HTTP 501 stubs with live `POST /api/audio/record/start`, `POST /api/audio/record/stop`, `GET /api/audio/recordings`, `GET /api/audio/recordings/{filename}` (inline range streaming and `?download=1` attachment download), and `DELETE /api/audio/recordings/{filename}`; offloaded WebSocket telemetry snapshots to `asyncio.to_thread`; marked `recording-export` `ready`.
- **Backend Tests (`backend/tests/`)**:
  - Updated `test_health.py` (`phase == 6`, all 8 modules `ready`).
  - Added `test_audio_recording.py` testing dual-stream WAV validity (`soundfile.info` / `read`), inline & `?download=1` export, safe deletion & path traversal guards, validation & single-track `FLOAT` recording, auto-finalization when capture stops mid-recording, and 250-block `tracemalloc` steady-state memory stability.
- **Frontend Recording & Export UI, Optimization & Polish (`frontend/src/`)**:
  - Updated `types/api.ts`, `utils/format.ts` (`formatRecordingTimer`), and `services/api.ts`.
  - Created `features/recording/RecordingPanel.tsx` and `components/common/ErrorBoundary.tsx` (wrapping `<Routes>` in `App.tsx`).
  - Memoized `SpectrogramVisualizer.tsx` and `AudioLevelMeter.tsx`; hoisted `WAVEFORM_X_AXIS` and throttled spectrogram heatmap matrix updates to ~10 Hz while keeping waveforms, level meters, and recording counters at ~20 Hz in `RealTimeAudioWorkspace.tsx`.
  - Updated `DashboardPage.tsx` (`Module B Complete`, track badges & direct WAV download links under `Recent Audio Recordings`) and refined 1280px layout labels in `RealTimeAudioWorkspace.tsx` and `TopBar.tsx`.

### Issues Discovered & Fixed During Phase 6 Verification
1. **Event-loop latency spike (`2723–3955 ms` `API Latency`) & aborted `/api/health` request during capture start**:
   - `_resolve_device_name()` inside `AudioManager.start()` called `self._device_enumerator()` twice while holding `self._lock`, contending with `get_telemetry_frame()` on the WebSocket loop.
   - Moved single `_device_enumerator()` lookup outside `self._lock` in `AudioManager.start()` and offloaded `manager.get_telemetry_frame` via `asyncio.to_thread()` in `routes/audio.py`. Post-polish browser verification showed `9–72 ms` `API Latency` during active capture/idle navigation (`0` failed/aborted HTTP requests).
2. **TopBar phase badge wrapping at compact viewport widths**:
   - Added `shrink-0 whitespace-nowrap` to the phase badge in `TopBar.tsx`; confirmed `"Phase 6 · Recording & Export"` renders cleanly on a single line (`223.61 × 26 px`).

### Verification Results (Executed After Final Code Edits Unless Noted)
- **Backend pytest (`backend/.venv/bin/pytest -v`)**: `67 passed, 1 warning in 4.59s` (0 failures), covering all Phase 1–6 DSP, concurrency, WAV recording, export security, and `tracemalloc` tests.
- **Frontend TypeScript & Vite build (`npx tsc --noEmit && npm run build`)**: Exit code `0`, `2050 modules transformed`, built `dist/` in `21.13s`.
- **Post-Polish Live Hardware & Browser E2E Verification (`http://127.0.0.1:5173` at `1280×800`)**:
  - **Dashboard**: Verified single-line `Phase 6 · Recording & Export`, `Version v0.6.0`, `Module B Complete`, and all 8 platform modules `Ready`.
  - **Real-Time Audio Lab (`/audio-lab`)**: Verified `48,000 Hz` live capture (`DSP Time: 0.46–0.71 ms`, `Blocks: 5,599`, `In / Out Drops: 0 / 0`), dual-stream `PCM_16` recording with label `verify` (timer past `00:01.0` to `00:17.6`, `Frames Written: 846,336`), both `*_verify_original.wav` and `*_verify_processed.wav` listed cleanly (`28.17 s`, `2.58 MB` each), UI `Delete` cleanup returning `backend/recordings/` to empty, `0` console errors, `0` uncaught page errors, and `0` failed/aborted HTTP requests. (Inline `/api/audio/recordings/{file}` range `206`, `?download=1` `audio/wav` download, and Dashboard `Recent Audio Recordings` listing were also verified in the pre-polish E2E pass and by `test_audio_recording.py` after final edits.)

### Known Limitations at End of Phase 6
- Full `README.md`, system architecture overview, DSP mathematical derivations, API reference, and final comprehensive verification pass remain for **Phase 7**.
- Under heavy host CPU contention or non-stationary background shifts, PortAudio OS input overflows can occur on single-machine browser + backend workloads and stationary spectral gating requires quiet recalibration.

### Remaining Tasks
- Proceed to **Phase 7 — Final Testing and Documentation** upon user approval.

---

## 9. Phase 7 Log Entry — Final Testing, Documentation & Release 1.0.0

### What Was Implemented
- **Release Hygiene & Placeholder Cleanup**:
  - Updated `backend/app/core/config.py` (`app_version = "1.0.0"`, `current_phase = 7`), `frontend/package.json` (`"version": "1.0.0"`), and generalized `FeatureNotImplementedError` wording in `backend/app/core/exceptions.py`.
  - Removed unused `frontend/src/components/common/PhaseNotice.tsx` and all 9 leftover `.gitkeep` placeholder files under `frontend/src/features/*/`.
- **Cross-Module Integration Tests (`backend/tests/`)**:
  - Updated `test_health.py` (`version == "1.0.0"`, `phase == 7`).
  - Added `test_end_to_end_integration.py` verifying full OpenAPI route coverage (`/openapi.json`), Signal Generator -> Windowed FFT peak & Parseval energy consistency, LTI Moving-Average step response vs. Discrete Convolution equivalence, Laplace/Z-Transform/Sampling invariants, full Module B capture -> calibrate -> params -> record -> auto-finalize -> export -> delete lifecycle, and strict Module A / Module B state isolation + settings persistence.
- **Comprehensive Documentation (`README.md`)**:
  - Authored complete project documentation in `README.md` detailing architecture, real-time streaming strategy, directory layout, installation & `WAVELAB_*` configuration, DSP mathematical foundations (equations, assumptions, complexity), REST & WebSocket API reference, error contract, testing instructions, and known limitations.

### Verification Results (All Executed After Final Code Edits)
- **Backend pytest (`backend/.venv/bin/pytest -v`)**: **`71 passed, 1 warning in 5.78s`** (`0` failures across all 10 test modules).
- **Frontend TypeScript & Vite build (`npx tsc --noEmit && npm run build`)**: Exit code **`0`**, `2050 modules transformed`, `dist/` built cleanly.
- **Release 1.0.0 Live Browser Verification (`http://127.0.0.1:5173` at `1280×800`)**:
  - Verified all 4 primary routes (`/`, `/learning-studio`, `/audio-lab`, `/settings`): `Phase 7 · Complete`, `Version v1.0.0`, `Module A Complete`, `Module B Complete`, `8/8` modules `Ready`, live Plotly plots across Signal Generator / Fourier / Laplace / Convolution, `WS: connected` & `Monitor: Off` on Audio Lab, and runtime library/PortAudio diagnostics on Settings (`Python 3.12.3`, `FastAPI 0.165.0`, `NumPy 2.5.5`, `SciPy 1.18.1`, `SymPy 1.14.0`, `SoundDevice 0.5.6`, `SoundFile 0.14.0`, `PortAudio V19.6.0-devel`).
  - **Stability**: **`0` console errors**, **`0` uncaught page errors**, **`0` failed/aborted HTTP requests** across `50` tracked requests; zero background daemons or stray recordings left on disk.

### Known Limitations at Release 1.0.0
- Spectral noise suppression assumes stationary calibrated ambient noise during listening; sudden transient noise requires recalibration.
- Hardware microphone capture depends on host PortAudio/libsndfile drivers (fails gracefully without crashing backend diagnostics if absent).
- Signal Generator synthesis caps discrete arrays at `16,384` samples per request and step-by-step Discrete Convolution caps sequences at `64` samples per axis for responsive interactive inspection.
