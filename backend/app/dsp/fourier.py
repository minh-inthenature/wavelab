"""Discrete Fourier Transform analysis computed via Fast Fourier Transform (FFT).

Mathematical foundation
-----------------------
1. Continuous Fourier Transform (CFT):
       X(j*Omega) = integral_{-inf}^{inf} x(t) * exp(-j*Omega*t) dt
   Applies to continuous-time aperiodic signals with continuous frequency axis.

2. Discrete Fourier Transform (DFT):
       X[k] = sum_{n=0}^{N-1} x_w[n] * exp(-j * 2*pi * k * n / N_fft)
   Samples the Discrete-Time Fourier Transform (DTFT) at N_fft discrete bins
   f_k = k * f_s / N_fft.

3. Fast Fourier Transform (FFT):
   An efficient O(N_fft log N_fft) divide-and-conquer algorithm (Cooley-Tukey and
   variants) for computing the exact DFT, NOT a distinct mathematical transform.

Single-sided amplitude normalization
------------------------------------
For a real-valued sequence x[n] of length N multiplied by taper window w[n]
(periodic DFT window, fftbins=True) with coherent sum S_1 = sum_{n=0}^{N-1} w[n]:
- DC (k = 0) and Nyquist (k = N_fft/2 when N_fft is even): |X[k]| / S_1
- Positive interior bins (0 < k < N_fft/2): 2 * |X[k]| / S_1
Under this convention, a bin-aligned tone A*cos(2*pi*f_k*t + phi) yields peak
magnitude A regardless of which window is chosen.

Assumptions and limitations
---------------------------
- Real-valued input only (uses numpy.fft.rfft for non-negative frequencies [0, f_s/2]).
- Non-integer cycles within the capture window introduce spectral leakage;
  windowing trades main-lobe width (ENBW) for reduced side-lobe leakage.
- Zero-padding (N_fft > N) interpolates the DTFT on a finer bin grid
  (bin_spacing = f_s / N_fft) without increasing true two-tone resolving power
  (true_resolution = f_s / N).
"""

from __future__ import annotations

import numpy as np
from scipy import signal as sp_signal

from app.core.exceptions import InvalidParameterError
from app.dsp.signal_generator import generate_signal
from app.models.schemas import (
    DominantPeak,
    FFTMetrics,
    FFTRequest,
    FFTResponse,
    FourierTheoryNote,
    SignalGenerateRequest,
    WindowFunction,
)

MAX_RAW_SAMPLES = 32768
MAX_FFT_SIZE = 65536


def get_analysis_window(
    window_name: WindowFunction,
    n_samples: int,
) -> tuple[np.ndarray, float, float]:
    """Return (window_array, coherent_gain, equivalent_noise_bandwidth_bins)."""
    scipy_name = "boxcar" if window_name == "rectangular" else window_name
    win = sp_signal.windows.get_window(scipy_name, n_samples, fftbins=True).astype(
        np.float64
    )
    s1 = float(np.sum(win))
    s2 = float(np.sum(win ** 2))
    coherent_gain = s1 / float(n_samples)
    enbw_bins = float(n_samples) * s2 / (s1 ** 2) if s1 > 0 else 1.0
    return win, coherent_gain, enbw_bins


def build_theory_notes() -> list[FourierTheoryNote]:
    """Return structured educational notes distinguishing CFT, DFT, and FFT."""
    return [
        FourierTheoryNote(
            id="cft",
            title="Continuous Fourier Transform (CFT)",
            equation="X(f) = ∫ x(t) e^(−j2πft) dt",
            description=(
                "Transforms an infinite-duration continuous-time signal x(t) into a "
                "continuous spectrum over all real frequencies f ∈ (−∞, +∞)."
            ),
        ),
        FourierTheoryNote(
            id="dft",
            title="Discrete Fourier Transform (DFT)",
            equation="X[k] = Σ_{n=0}^{N−1} x[n] e^(−j2πkn/N)",
            description=(
                "Computes N discrete frequency bins spaced by Δf = fs / N for a finite "
                "sampled sequence x[n], assuming periodic extension over N samples."
            ),
        ),
        FourierTheoryNote(
            id="fft",
            title="Fast Fourier Transform (FFT)",
            equation="O(N log N) algorithm → exact DFT",
            description=(
                "FFT is NOT a separate mathematical transform. It is a fast factorization "
                "algorithm that computes the exact DFT in O(N log N) operations instead of O(N²)."
            ),
        ),
    ]


def reconstruct_from_rfft(spectrum: np.ndarray, n_samples: int) -> np.ndarray:
    """Reconstruct a real-valued time-domain signal from its rfft spectrum."""
    return np.fft.irfft(spectrum, n=n_samples).astype(np.float64)


def compute_fft(request: FFTRequest) -> FFTResponse:
    """Compute windowed single-sided magnitude, phase, and dominant peaks via rfft."""
    if request.components is not None and len(request.components) > 0:
        generated = generate_signal(
            SignalGenerateRequest(
                components=request.components,
                sampling_rate_hz=request.sampling_rate_hz,
                duration_s=request.duration_s,
                t_start_s=request.t_start_s,
                include_individual_components=False,
            )
        )
        t_disc = np.asarray(generated.discrete_time_s, dtype=np.float64)
        x_raw = np.asarray(generated.discrete_values, dtype=np.float64)
        expression: str | None = generated.expression
    elif request.samples is not None:
        if len(request.samples) < 4 or len(request.samples) > MAX_RAW_SAMPLES:
            raise InvalidParameterError(
                f"Raw sample array length ({len(request.samples)}) must be between 4 and {MAX_RAW_SAMPLES}."
            )
        x_raw = np.asarray(request.samples, dtype=np.float64)
        if not bool(np.all(np.isfinite(x_raw))):
            raise InvalidParameterError("Input samples must contain only finite real numbers.")
        t_disc = (
            request.t_start_s
            + np.arange(x_raw.size, dtype=np.float64) / request.sampling_rate_hz
        )
        expression = None
    else:
        raise InvalidParameterError(
            "Provide either non-empty 'components' or 'samples' to compute FFT."
        )

    n_samples = int(x_raw.size)
    if n_samples < 4:
        raise InvalidParameterError("At least 4 samples are required for FFT analysis.")

    n_fft = int(request.fft_size) if request.fft_size is not None else n_samples
    if n_fft < n_samples:
        raise InvalidParameterError(
            f"fft_size ({n_fft}) must be >= sample_count ({n_samples}) so input data is not truncated.",
            details={"fft_size": n_fft, "sample_count": n_samples},
        )
    if n_fft > MAX_FFT_SIZE:
        raise InvalidParameterError(f"fft_size ({n_fft}) cannot exceed {MAX_FFT_SIZE}.")

    x_proc = x_raw - float(np.mean(x_raw)) if request.remove_dc else x_raw.copy()
    win, coherent_gain, enbw_bins = get_analysis_window(request.window, n_samples)
    x_windowed = x_proc * win

    spectrum = np.fft.rfft(x_windowed, n=n_fft)
    freqs = np.fft.rfftfreq(n_fft, d=1.0 / request.sampling_rate_hz)

    s1 = float(np.sum(win))
    mag_linear = np.abs(spectrum) / s1
    if n_fft % 2 == 0 and mag_linear.size > 2:
        mag_linear[1:-1] *= 2.0
    elif n_fft % 2 == 1 and mag_linear.size > 1:
        mag_linear[1:] *= 2.0

    mag_db = 20.0 * np.log10(np.maximum(mag_linear, 1e-12))

    max_mag = float(np.max(mag_linear)) if mag_linear.size > 0 else 0.0
    phase_threshold = max(max_mag * 1e-6, 1e-12)
    raw_phase_rad = np.angle(spectrum)
    phase_rad = np.where(mag_linear >= phase_threshold, raw_phase_rad, 0.0)
    phase_deg = np.degrees(phase_rad)

    peak_indices: set[int] = set()
    if max_mag > 1e-12:
        interior_peaks, _ = sp_signal.find_peaks(
            mag_linear,
            height=0.05 * max_mag,
            prominence=0.02 * max_mag,
        )
        peak_indices.update(int(i) for i in interior_peaks)
        if mag_linear[0] >= 0.05 * max_mag and (
            mag_linear.size == 1 or mag_linear[0] > mag_linear[1]
        ):
            peak_indices.add(0)
        last_idx = int(mag_linear.size - 1)
        if last_idx > 0 and mag_linear[last_idx] >= 0.05 * max_mag and (
            mag_linear[last_idx] > mag_linear[last_idx - 1]
        ):
            peak_indices.add(last_idx)

    sorted_peaks = sorted(
        peak_indices,
        key=lambda idx: float(mag_linear[idx]),
        reverse=True,
    )[:10]

    dominant_peaks = [
        DominantPeak(
            bin_index=idx,
            frequency_hz=float(freqs[idx]),
            magnitude_linear=float(mag_linear[idx]),
            magnitude_db=float(mag_db[idx]),
            phase_rad=float(phase_rad[idx]),
            phase_deg=float(phase_deg[idx]),
        )
        for idx in sorted_peaks
    ]

    fs = float(request.sampling_rate_hz)
    metrics = FFTMetrics(
        sample_count=n_samples,
        fft_size=n_fft,
        sampling_rate_hz=fs,
        nyquist_hz=fs / 2.0,
        bin_spacing_hz=fs / float(n_fft),
        true_resolution_hz=fs / float(n_samples),
        window=request.window,
        window_coherent_gain=coherent_gain,
        window_enbw_bins=enbw_bins,
        zero_padded=n_fft > n_samples,
        dc_removed=request.remove_dc,
    )

    return FFTResponse(
        expression=expression,
        time_s=t_disc.tolist(),
        time_values=x_proc.tolist(),
        windowed_values=x_windowed.tolist(),
        frequencies_hz=freqs.tolist(),
        magnitude_linear=mag_linear.tolist(),
        magnitude_db=mag_db.tolist(),
        phase_rad=phase_rad.tolist(),
        phase_deg=phase_deg.tolist(),
        dominant_peaks=dominant_peaks,
        metrics=metrics,
        theory_notes=build_theory_notes(),
    )
