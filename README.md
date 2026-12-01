# WaveLab — Digital Signal Processing Studio

**Tagline:** *Explore. Understand. Process.*

**WaveLab (v1.0.0)** is a modular, desktop-first engineering web application combining an interactive **Signal & Systems Learning Studio** with a functional **Real-Time Audio Noise Suppression & Recording Workbench**, powered by a scientific Python DSP and native audio engine.

---

## 1. Core Architecture & Strict Module Separation

WaveLab keeps its two workspaces strictly independent in UX, state, and workflows, sharing only base design primitives and reusable Plotly chart components:

```
┌──────────────────────────────────────────────────────────────────────────┐
│                 Frontend (React 19 · TypeScript · Vite · Plotly.js)      │
│                                                                          │
│  Dashboard & Settings       Module A: Learning Studio   Module B: Audio  │
│  (/, /settings)             (/learning-studio/*)        (/audio-lab)     │
└──────────────┬──────────────────────────┬────────────────────────┬───────┘
               │ HTTP REST (/api/*)       │ HTTP REST              │ REST + WS (~20 Hz)
               ▼                          ▼                        ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                 Backend API Layer (FastAPI · Uvicorn · Pydantic v2)      │
└──────────────┬──────────────────────────┬────────────────────────┬───────┘
               │                          │                        │
               ▼                          ▼                        ▼
   JSON Preferences &          Mathematical DSP Engine     Real-Time Audio Engine
   Experiment Persistence      (NumPy · SciPy · SymPy)     (SoundDevice · SoundFile)
   backend/app_state/          backend/app/dsp/            backend/app/audio/
                                                             │
                                                             ├── Input Callback (Bounded Queue)
                                                             ├── DSP Worker Thread (COLA STFT)
                                                             ├── Opt-In Output Callback
                                                             └── Non-Blocking WAV Writer Thread
                                                                 → backend/recordings/
```

**Real-Time Audio Streaming Architecture Note:** Continuous microphone audio is captured and processed natively inside Python via SoundDevice (`PortAudio`) callbacks on dedicated producer/consumer threads — never via repeated HTTP polling. The browser receives compact, decimated waveforms (256 samples), 64-bin spectrogram frames, level meters, and live session/recording metrics over `WS /ws/audio/stream` (~20 Hz).

---

## 2. Features Overview

### Module A — Signal Learning Studio (`/learning-studio`)
1. **Signal Generator**: Synthesizes single or superposed signals (`sine`, `cosine`, `square`, `triangle`, `sawtooth`, `unit_impulse`, `unit_step`, `exponential`) with separate continuous reference curves, discrete stems, Dirac impulse markers, quantitative metrics (RMS, peak, energy), and Nyquist aliasing warnings.
2. **Signal Operations**: Analytical binary and coordinate transformations (`add`, `subtract`, `multiply`, `time_shift`, `time_scale`, `time_reversal`, `amplitude_scale`) with before/after overlays and metric deltas.
3. **Fourier Transform (CFT / DFT / FFT)**: Windowed single-sided magnitude & phase spectra (`hann`, `hamming`, `blackman`, `rectangular`), zero-padding comparison, DC removal, dominant peak table, resolution vs. bin spacing (`true_resolution_hz` vs. `bin_spacing_hz`), ENBW diagnostics, and CFT/DFT/FFT theory cards.
4. **Sampling & Aliasing**: Visualizes continuous waveforms overlaid with discrete samples, exact folded alias sinusoids, phase inversion indicators, Nyquist satisfaction vs. violation, and Whittaker–Shannon (`sinc`) vs. Zero-Order Hold (`zoh`) reconstruction with RMSE.
5. **Laplace Transform**: Symbolic forward $\mathcal{L}\{f(t)\}$ and inverse $\mathcal{L}^{-1}\{F(s)\}$ via SymPy, LaTeX formatting, Region of Convergence (ROC), rational $s$-plane pole-zero plot, step-by-step derivation, and time-domain preview ($t \in [0, 5]\text{ s}$).
6. **Z-Transform**: Forward sequences (`unit_impulse`, `unit_step`, `exponential`, `finite_sequence`) and causal proper rational inverse $Z$-transforms with `scipy.signal.lfilter` verification, $z$-plane pole-zero + unit circle + ROC exterior plot, and BIBO stability indicator.
7. **Convolution Explorer**: Step-by-step interactive discrete linear convolution $y[n] = \sum_k x[k]\,h[n - k]$ showing aligned sequences $x[k]$, flipped-and-shifted $h[n - k]$, pointwise products, cumulative output $y[n]$, and algebraic term breakdowns per shift index $n$.
8. **LTI System Explorer**: Interactive causal FIR/IIR presets (`moving_average`, `first_order_lowpass`, `first_difference`, `echo`, and `custom`) with difference equation, causality/BIBO badges, DC gain, impulse response $h[n]$, unit step response $s[n]$, output $y[n]$, and DTFT magnitude/phase frequency response.

### Module B — Real-Time Audio Lab (`/audio-lab`)
- **Device & Stream Management**: PortAudio input/output enumeration, sample rate negotiation (`48,000 Hz` default with automatic fallback when hardware rejects requested rate), selectable block sizes (`256`, `512`, `1024`, `2048`), live overflow/underflow monitoring, and automatic disconnect recovery.
- **Background Noise Calibration & Spectral Gating**: Capture an ambient noise floor profile over 1.5 s (or custom `0.5–5.0 s`), then attenuate stationary noise continuously using STFT spectral gating (`N = 1024`, `H = 256`, 75% overlap periodic $\sqrt{\text{Hann}}$ analysis/synthesis, exact COLA reconstruction) with live controls for strength, noise floor attenuation (dB), temporal smoothing, and active frequency band `[freq_min_hz, freq_max_hz]`.
- **Opt-In Monitoring Safeguard**: Output playback is **disabled by default** (`monitoring_enabled: false`) with explicit speaker feedback warnings, device selection, volume slider (`0–200%`), and instant mute toggle.
- **Live Analyzers**: Side-by-side Original vs. Processed decimated waveforms, rolling dBFS spectrograms, and RMS/peak level meters.
- **Dual-Stream WAV Recording & Export**: Simultaneously records original microphone input and processed output in 16-bit PCM (`PCM_16`) or 32-bit float (`FLOAT`) WAV files on a dedicated background writer thread (`wavelab-wav-writer`), auto-finalizes RIFF headers on capture stop, and provides inline `<audio>` A/B playback, direct WAV download, Dashboard listing, and deletion.

### Platform Dashboard (`/`) & Settings (`/settings`)
- **Dashboard**: Runtime Python/SciPy/SymPy/PortAudio overview, workspace launch cards, quick links, recent Signal Learning Studio experiments, recent WAV recordings with direct download buttons, and an 8-module readiness matrix.
- **Settings**: Runtime connection diagnostics, host library & PortAudio version probe, persisted default Learning Studio / Audio Lab preferences (`backend/app_state/preferences.json`), and factory reset.

---

## 3. Directory Structure

```
project/
├── README.md
├── DEVELOPMENT_LOG.md
├── .gitignore
├── backend/
│   ├── pyproject.toml
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py                      # FastAPI factory & lifespan audio shutdown
│   │   ├── api/routes/
│   │   │   ├── health.py                # /api/health, /system/info, /dashboard/overview, /settings, /experiments
│   │   │   ├── signals.py               # /api/signals/generate, /api/signals/operate
│   │   │   ├── transforms.py            # /api/transforms/fft, /laplace, /z-transform
│   │   │   ├── systems.py               # /api/systems/convolution, /lti, /sampling
│   │   │   └── audio.py                 # /api/audio/* REST routes & WS /ws/audio/stream
│   │   ├── audio/
│   │   │   ├── audio_capture.py         # Non-blocking SoundDevice InputStream + rate negotiation
│   │   │   ├── audio_output.py          # Non-blocking SoundDevice OutputStream
│   │   │   ├── noise_estimator.py       # Calibration STFT noise power profiler
│   │   │   ├── spectral_gate.py         # COLA STFT spectral gate processor
│   │   │   ├── recorder.py              # Non-blocking dual-stream SoundFile WAV writer & export utils
│   │   │   └── audio_manager.py         # Producer-consumer orchestrator & telemetry snapshot builder
│   │   ├── core/
│   │   │   ├── config.py                # Pydantic Settings (WAVELAB_* env overrides)
│   │   │   ├── exceptions.py            # Structured JSON error hierarchy
│   │   │   ├── experiment_store.py      # Recent Learning Studio experiments persistence
│   │   │   └── preferences_store.py     # Persisted user defaults
│   │   ├── dsp/
│   │   │   ├── _symbolic_utils.py       # Safe SymPy parser & rational root clustering
│   │   │   ├── signal_generator.py      # Continuous-reference & discrete waveform synthesis
│   │   │   ├── signal_operations.py     # Analytical time & amplitude signal transformations
│   │   │   ├── fourier.py               # Windowed DFT/FFT & ENBW metrics
│   │   │   ├── laplace.py               # Symbolic forward/inverse Laplace & s-plane poles/zeros
│   │   │   ├── z_transform.py           # Forward & causal inverse Z-transform + ROC/BIBO checks
│   │   │   ├── convolution.py           # Step-by-step discrete linear convolution
│   │   │   ├── filters.py               # Causal FIR/IIR LTI presets & freqz response
│   │   │   └── sampling.py              # Nyquist aliasing & sinc/ZOH reconstruction
│   │   └── models/
│   │       └── schemas.py               # Pydantic v2 request/response schemas
│   └── tests/
│       ├── conftest.py
│       ├── test_health.py
│       ├── test_signal_generator.py
│       ├── test_signal_operations.py
│       ├── test_fourier.py
│       ├── test_laplace.py
│       ├── test_z_transform.py
│       ├── test_convolution_and_lti.py
│       ├── test_sampling.py
│       ├── test_audio_pipeline.py
│       ├── test_audio_recording.py
│       └── test_end_to_end_integration.py
└── frontend/
    ├── package.json
    ├── vite.config.ts                   # Proxies /api and /ws -> http://127.0.0.1:8000
    └── src/
        ├── App.tsx
        ├── components/
        │   ├── charts/                  # Plotly wrappers (Waveform, FFT, Spectrogram, Discrete, PoleZero, SystemResponse)
        │   ├── common/                  # ErrorBanner, ErrorBoundary, StatusBadge, LoadingState, EmptyState, Tooltip
        │   ├── controls/                # Button, Select, Toggle, SliderControl, NumberInput, SignalComponentEditor
        │   └── layout/                  # AppLayout, Sidebar, TopBar
        ├── features/
        │   ├── signal-generator/
        │   ├── signal-operations/
        │   ├── fourier/
        │   ├── sampling/
        │   ├── laplace/
        │   ├── z-transform/
        │   ├── convolution/
        │   ├── lti-system/
        │   ├── noise-cancellation/
        │   └── recording/
        ├── hooks/                       # useBackendHealth, useSettings
        ├── pages/                       # DashboardPage, LearningStudioPage, AudioLabPage, SettingsPage
        ├── services/                    # Typed REST fetch client & WebSocket client
        ├── types/                       # TypeScript API interfaces & Plotly declarations
        └── utils/                       # Number, timer, byte, and sequence formatters
```

---

## 4. Prerequisites & Local Installation

### System Dependencies
- **Python 3.12+** (tested on Python `3.12.3`)
- **Node.js 20+** and **npm** (tested on Node `v24.22.3` / npm `11.19.1`)
- **Native Audio Libraries** (required by `sounddevice` and `soundfile` on Linux):
  ```bash
  sudo apt-get update && sudo apt-get install -y libportaudio2 libsndfile1
  ```

### Backend Setup
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
```

### Frontend Setup
```bash
cd frontend
npm install
```

---

## 5. Running WaveLab Locally

Start the Python DSP & Audio backend on port `8000` and the Vite React frontend on port `5173` in two terminals:

**Terminal 1 — Backend (FastAPI + Uvicorn):**
```bash
cd backend
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
```

**Terminal 2 — Frontend (Vite Dev Server):**
```bash
cd frontend
npm run dev -- --host 127.0.0.1 --port 5173
```

Then open **http://127.0.0.1:5173** in Chrome/Chromium/Firefox. The Vite dev server automatically proxies `/api/*` and `/ws/*` to `127.0.0.1:8000`.

### Production Frontend Build
```bash
cd frontend
npx tsc --noEmit && npm run build
```

### Environment Variables (`WAVELAB_*`)
Optional runtime overrides read by `Settings` in [config.py](file:///home/minh/Documents/project/backend/app/core/config.py):
- `WAVELAB_HOST` (default `127.0.0.1`)
- `WAVELAB_PORT` (default `8000`)
- `WAVELAB_STATE_DIR` (default `backend/app_state`)
- `WAVELAB_RECORDINGS_DIR` (default `backend/recordings`)

---

## 6. DSP Algorithms & Mathematical Foundations

### 6.1 Signal Synthesis & Time/Amplitude Operations ([signal_generator.py](file:///home/minh/Documents/project/backend/app/dsp/signal_generator.py), [signal_operations.py](file:///home/minh/Documents/project/backend/app/dsp/signal_operations.py))
- **Discrete sampling grid**: $t_d[n] = t_{\text{start}} + n / f_s$ for $n = 0, \dots, N-1$ with $N = \text{round}(T \cdot f_s)$ (capped at `16,384` samples per request to keep interactive JSON serialization fast). Exponential exponents $|\alpha(t - t_0)|$ are bounded to `50.0` to prevent float64 overflow.
- **Analytical operations**: Shifting $x(t - t_0)$, scaling $x(a t)$ ($a > 0$), reversal $x(-t)$, amplitude gain $k\,x(t)$, and binary combination $x_1 \pm x_2, x_1 \cdot x_2$ are evaluated analytically on the transformed coordinate $t'$ rather than interpolating discrete samples, preventing resampling artifacts on continuous traces. Complexity: $O(K(M + N))$.

### 6.2 Fourier Transform — DFT / FFT & Windowing ([fourier.py](file:///home/minh/Documents/project/backend/app/dsp/fourier.py))
- Computes the real-input DFT $X[k] = \sum_{n=0}^{N-1} x[n]\,w[n]\,e^{-j 2\pi k n / N_{\text{fft}}}$ via `numpy.fft.rfft` in $O(N_{\text{fft}} \log N_{\text{fft}})$ time.
- Uses periodic DFT windows (`fftbins=True`) normalized by coherent gain $S_1 = \sum w[n]$ so a bin-aligned tone $A\cos(2\pi f_k t + \phi)$ exhibits exact single-sided peak amplitude $A$ (`2|X[k]|/S_1` for interior bins; `|X[k]|/S_1` for DC and even Nyquist bins).
- Explicitly reports **bin spacing** ($\Delta f_{\text{bin}} = f_s / N_{\text{fft}}$) separately from **true spectral resolution** ($\Delta f_{\text{true}} = f_s / N$) so students see that zero-padding interpolates bins without increasing two-tone resolving power.

### 6.3 Nyquist–Shannon Sampling & Aliasing ([sampling.py](file:///home/minh/Documents/project/backend/app/dsp/sampling.py))
- For $x(t) = A\sin(2\pi f_0 t + \phi)$ sampled at $f_s$, Nyquist frequency is $f_s/2$ and Nyquist rate is $2f_0$.
- Computes exact signed folded alias frequency in $[-f_s/2, f_s/2]$:
  $$f_{\text{signed}} = f_0 - \operatorname{round}(f_0 / f_s)\,f_s$$
  exhibiting phase inversion when $f_{\text{signed}} < 0$.
- Compares finite-window truncated Whittaker–Shannon interpolation $x_{\text{rec}}(t) = \sum_n x[n]\,\operatorname{sinc}(f_s(t - n/f_s))$ against Zero-Order Hold (`zoh`) via continuous RMSE.

### 6.4 Laplace Transform ([laplace.py](file:///home/minh/Documents/project/backend/app/dsp/laplace.py))
- Unilateral transform $\mathcal{L}\{f(t)\} = \int_{0^-}^{\infty} f(t)e^{-st}\,dt$ and inverse $\mathcal{L}^{-1}\{F(s)\}$ solved symbolically via SymPy with strict input sanitization (`_symbolic_utils.py`).
- Rejects expressions without closed-form symbolic solutions (`exp(t**2)`, `tan(t)`) rather than returning unverified expressions, extracts $s$-plane poles/zeros with multiplicities strictly for rational $F(s)$, and provides bounded $t \in [0, 5]\text{ s}$ numerical evaluation when finite.

### 6.5 Z-Transform ([z_transform.py](file:///home/minh/Documents/project/backend/app/dsp/z_transform.py))
- Evaluates forward common sequences and causal inverse proper rational $X(z)$ ($\deg(\text{num}) \le \deg(\text{den})$, ROC $|z| > \max|p_i|$).
- Computes exact causal discrete impulse response $x[n]$ via `scipy.signal.lfilter` and cross-verifies partial-fraction closed-form expressions against `lfilter` numerically before surfacing symbolic answers (higher-order repeated complex quadratic factors omit symbolic text while returning verified numerical samples, poles, zeros, ROC radius, and BIBO stability).

### 6.6 Discrete Convolution & LTI Systems ([convolution.py](file:///home/minh/Documents/project/backend/app/dsp/convolution.py), [filters.py](file:///home/minh/Documents/project/backend/app/dsp/filters.py))
- Finite linear convolution $y[n] = \sum_k x[k]\,h[n-k]$ on arbitrary start indices $[x_{\text{start}}, h_{\text{start}}]$ ($O(L_x L_h)$, sequences capped at 64 samples per axis for step-by-step inspection).
- LTI presets compute exact DTFT responses $H(e^{j\omega}) = B(e^{j\omega}) / A(e^{j\omega})$ via `scipy.signal.freqz` (`moving_average`, `first_order_lowpass` IIR, `first_difference`, `echo`, and `custom` FIR).

### 6.7 Real-Time COLA STFT Spectral Gating ([spectral_gate.py](file:///home/minh/Documents/project/backend/app/audio/spectral_gate.py), [noise_estimator.py](file:///home/minh/Documents/project/backend/app/audio/noise_estimator.py))
- **Calibration**: Averages per-bin power $P_{\text{noise}}[k] = \frac{1}{M}\sum_{m=0}^{M-1}|N_m[k]|^2$ over $T_{\text{cal}}$ seconds ($1.5\text{ s}$ default) of background silence.
- **STFT Analysis / Synthesis**: FFT length $N = 1024$, hop $H = 256$ (75% overlap), periodic square-root Hann analysis and synthesis windows $w_a[n] = w_s[n] = \sqrt{\operatorname{hann}(N)}$, overlap-add normalization factor `2.0` yielding exact Constant Overlap-Add (COLA) unity reconstruction (max error $< 10^{-5}$ when bypassed) with a fixed algorithmic lookahead latency $(N - H) / f_s = 16.0\text{ ms}$ @ $48\text{ kHz}$.
- **Spectral Gain Law**: Inside `[freq_min_hz, freq_max_hz]`, with oversubtraction $\alpha_{\text{eff}} = 3 \cdot \text{strength}$ and gain floor $G_{\text{floor}} = 10^{\text{noise\_floor\_db}/20}$:
  $$G_{\text{raw}}[k] = \max\!\left(G_{\text{floor}}, \sqrt{\max\!\left(0,\, 1 - \frac{\alpha_{\text{eff}} P_{\text{noise}}[k]}{|Y_m[k]|^2}\right)}\right)$$
  followed by light 3-bin spectral smoothing (`[0.2, 0.6, 0.2]`) and asymmetric temporal smoothing (faster attack on speech onset) to curb musical noise. Complexity per STFT hop: $O(N \log N)$.

---

## 7. API & WebSocket Reference

### System, Dashboard, Settings & Experiments
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Liveness, version (`1.0.0`), active phase (`7`), server uptime |
| `GET` | `/api/system/info` | Runtime Python/NumPy/SciPy/SymPy/Audio versions & PortAudio probe |
| `GET` | `/api/dashboard/overview` | Recent experiments, scanned on-disk WAVs, audio probe, module readiness |
| `GET` / `PUT` | `/api/settings` | Load or persist validated `UserPreferences` |
| `POST` | `/api/settings/reset` | Restore default preferences |
| `POST` / `DELETE` | `/api/experiments` | Save or clear Signal Learning Studio experiments |

### Module A — Signal Learning Studio
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/signals/status` | Module status & endpoint list |
| `POST` | `/api/signals/generate` | Multi-component waveform synthesis |
| `POST` | `/api/signals/operate` | Time- and amplitude-domain signal operations |
| `GET` | `/api/transforms/status` | Transform endpoints availability |
| `POST` | `/api/transforms/fft` | Windowed DFT magnitude, phase & peak detection via FFT |
| `POST` | `/api/transforms/laplace` | Symbolic forward/inverse Laplace, ROC & $s$-plane poles/zeros |
| `POST` | `/api/transforms/z-transform` | Forward/inverse Z-transform, ROC, BIBO stability & `lfilter` trace |
| `GET` | `/api/systems/status` | Convolution/LTI/Sampling endpoint list |
| `POST` | `/api/systems/convolution` | Step-by-step discrete linear convolution $x[n]*h[n]$ |
| `POST` | `/api/systems/lti` | LTI FIR/IIR impulse, step, output & DTFT frequency response |
| `POST` | `/api/systems/sampling` | Nyquist sampling, alias frequency folding & `sinc`/`zoh` reconstruction |

### Module B — Real-Time Audio Lab
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/audio/status` | Pipeline run state, active sample rate, metrics, calibration & recording state |
| `GET` | `/api/audio/devices` | Enumerated PortAudio input and output devices |
| `POST` | `/api/audio/start` | Negotiate rate and start non-blocking input + DSP worker (+ opt-in monitor) |
| `POST` | `/api/audio/stop` | Stop streams cleanly and auto-finalize any active WAV recording |
| `PUT` | `/api/audio/params` | Live update spectral gate parameters (`enabled`, `strength`, `noise_floor_db`, `smoothing`, band limits) |
| `PUT` | `/api/audio/monitoring` | Enable/disable processed audio playback, select device, set volume/mute |
| `POST` / `POST` | `/api/audio/calibrate` & `/calibrate/reset` | Start background noise profiling window or clear profile |
| `POST` | `/api/audio/record/start` | Begin dual-stream `PCM_16` or `FLOAT` WAV recording |
| `POST` | `/api/audio/record/stop` | Finalize WAV RIFF headers and return `RecordingSummary` metadata |
| `GET` | `/api/audio/recordings` | List saved WAV recordings on disk (`filename`, duration, rate, subtype, track type) |
| `GET` / `DELETE` | `/api/audio/recordings/{filename}` | Stream inline (`download=0`), download attachment (`?download=1`), or delete WAV safely |
| `WS` | `/ws/audio/stream` | Streams ~20 Hz JSON telemetry frames (`status`, 256-sample waveforms, 64-bin spectra, 64-bin freqs) |

### Structured Error Responses
Domain and validation errors return JSON with HTTP `400` / `404` / `422`:
```json
{
  "error": {
    "code": "INVALID_PARAMETER",
    "message": "Descriptive validation or domain error message",
    "details": {}
  }
}
```

---

## 8. Testing & Verification

Run the automated backend suite (10 test modules covering DSP mathematics, symbolic edge cases, COLA OLA reconstruction, synthetic SNR improvement, concurrency/disconnect recovery, dual-stream WAV recording/export security, `tracemalloc` memory stability, and cross-module integration):
```bash
cd backend
.venv/bin/pytest -v
```
Last verified result: **`71 passed, 1 warning in 5.78s`**.

Verify TypeScript compilation and the production Vite bundle:
```bash
cd frontend
npx tsc --noEmit && npm run build
```
Last verified result: **exit code `0`** (`2050 modules transformed`).

For detailed phase-by-phase notes and browser E2E verification evidence, see [DEVELOPMENT_LOG.md](file:///home/minh/Documents/project/DEVELOPMENT_LOG.md).

---

## 9. Known Limitations & Trade-Offs

1. **Stationary Noise Assumption**: The STFT spectral gate assumes background noise measured during calibration stays roughly stationary; sudden non-stationary sounds (keyboard clatter, passing vehicles) require recalibration, and aggressive settings (`strength` near `1.0`, deep floor) can cause mild speech attenuation or musical noise.
2. **Audio Hardware Dependency**: Audio device enumeration (`3` inputs / `12` outputs observed on the Ubuntu PipeWire/ALSA verification host) handles driver absence gracefully without crashing startup, though live microphone capture requires an accessible OS audio device and host PortAudio/libsndfile libraries.
3. **Interactive Bound Caps**: Module A enforces a `16,384`-sample ceiling for Signal Generator synthesis and `64` samples per axis for step-by-step Discrete Convolution to maintain sub-100 ms interactive rendering and step navigation.
4. **Inverse Z-Transform Symbolic Simplification**: Higher-order repeated complex quadratic factors omit symbolic text (`symbolic_result: null`) rather than emitting unverified formulas, while still returning exact `scipy.signal.lfilter` sequences, poles, zeros, ROC, and BIBO status.
