"""Nyquist-Shannon sampling, aliasing, and reconstruction experiments.

Mathematical foundation
-----------------------
For a continuous sinusoid x(t) = A * sin(2*pi*f_0*t + phi) sampled at f_s Hz:
- Nyquist rate: 2 * f_0 (minimum rate to avoid aliasing)
- Nyquist frequency (folding limit): f_Nyquist = f_s / 2
- Folded (signed) alias frequency in [-f_s/2, f_s/2]:
      f_signed = f_0 - round(f_0 / f_s) * f_s
  Because sin(2*pi*f_0*n/f_s + phi) = sin(2*pi*f_signed*n/f_s + phi),
  sampling cannot distinguish f_0 from f_signed when f_0 > f_s / 2.
  When f_signed < 0, the apparent sinusoid at |f_signed| exhibits phase reversal.

Reconstruction modes
--------------------
- sinc: truncated Whittaker-Shannon interpolation
        x_rec(t) = sum_n x[n] * sinc(f_s * (t - n/f_s))
- zoh:  Zero-Order Hold piecewise constant DAC approximation.

Assumptions and limitations
---------------------------
- Uses finite window [0, duration_s], so ideal sinc interpolation shows boundary
  truncation error near t = 0 and t = duration_s even when f_0 < f_s / 2.
"""

from __future__ import annotations

import math

import numpy as np

from app.core.exceptions import InvalidParameterError
from app.models.schemas import SamplingRequest, SamplingResponse

MAX_SAMPLING_DISCRETE = 2048


def analyze_sampling(request: SamplingRequest) -> SamplingResponse:
    """Compute exact sampling, aliasing frequency folding, and signal reconstruction."""
    f0 = float(request.signal_frequency_hz)
    fs = float(request.sampling_rate_hz)
    amp = float(request.amplitude)
    phi = float(request.phase_rad)
    duration = float(request.duration_s)

    n_samples = round(duration * fs)
    if n_samples < 2 or n_samples > MAX_SAMPLING_DISCRETE:
        raise InvalidParameterError(
            f"Sample count ({n_samples}) must be between 2 and {MAX_SAMPLING_DISCRETE}. "
            "Adjust sampling rate or duration."
        )

    nyquist_freq = fs / 2.0
    nyquist_rate = 2.0 * f0
    nyquist_ratio = fs / f0
    is_aliased = f0 > nyquist_freq

    k_fold = round(f0 / fs)
    f_signed = f0 - k_fold * fs
    apparent_freq = abs(f_signed)
    phase_inverted = f_signed < 0.0

    t_disc = np.arange(n_samples, dtype=np.float64) / fs
    x_disc = amp * np.sin(2.0 * math.pi * f0 * t_disc + phi)

    t_cont = np.linspace(0.0, duration, 1200, dtype=np.float64)
    orig_cont = amp * np.sin(2.0 * math.pi * f0 * t_cont + phi)
    alias_cont = amp * np.sin(2.0 * math.pi * f_signed * t_cont + phi)

    if request.reconstruction == "sinc":
        # Vectorized Whittaker-Shannon sum: (M, N)
        diff = fs * (t_cont[:, None] - t_disc[None, :])
        reconstructed = np.sinc(diff) @ x_disc
    else:  # zoh
        indices = np.clip(np.floor(t_cont * fs + 1e-12).astype(np.int64), 0, n_samples - 1)
        reconstructed = x_disc[indices]

    rmse = float(np.sqrt(np.mean((reconstructed - orig_cont) ** 2)))

    # Single-sided normalized DFT spectrum of discrete samples (rectangular window)
    spectrum = np.fft.rfft(x_disc)
    spec_freqs = np.fft.rfftfreq(n_samples, d=1.0 / fs)
    spec_mag = np.abs(spectrum) / float(n_samples)
    if n_samples % 2 == 0 and spec_mag.size > 2:
        spec_mag[1:-1] *= 2.0
    elif n_samples % 2 == 1 and spec_mag.size > 1:
        spec_mag[1:] *= 2.0

    if not is_aliased:
        explanation = (
            f"Sampling criterion satisfied: fs = {fs:g} Hz ≥ 2·f₀ = {nyquist_rate:g} Hz "
            f"(Nyquist limit {nyquist_freq:g} Hz). Discrete samples uniquely represent {f0:g} Hz."
        )
    else:
        inv_note = " with 180° phase inversion" if phase_inverted else ""
        explanation = (
            f"Aliasing occurs because f₀ = {f0:g} Hz > fs/2 = {nyquist_freq:g} Hz. "
            f"Every sample x[n] is identical to a folded sinusoid at {apparent_freq:g} Hz{inv_note}."
        )

    return SamplingResponse(
        signal_frequency_hz=f0,
        sampling_rate_hz=fs,
        nyquist_frequency_hz=nyquist_freq,
        nyquist_rate_hz=nyquist_rate,
        nyquist_ratio=nyquist_ratio,
        is_aliased=is_aliased,
        apparent_frequency_hz=apparent_freq,
        phase_inverted=phase_inverted,
        reconstruction_method=request.reconstruction,
        continuous_time_s=t_cont.tolist(),
        original_continuous=orig_cont.tolist(),
        aliased_continuous=alias_cont.tolist(),
        reconstructed_continuous=reconstructed.tolist(),
        discrete_time_s=t_disc.tolist(),
        discrete_values=x_disc.tolist(),
        spectrum_freqs_hz=spec_freqs.tolist(),
        spectrum_magnitude=spec_mag.tolist(),
        reconstruction_rmse=rmse,
        explanation=explanation,
    )
