"""Real-time STFT spectral gating / spectral subtraction with COLA overlap-add.

Mathematical foundation
-----------------------
1. Short-Time Fourier Transform (STFT):
   Analysis uses a periodic square-root Hann window w_a[n] = sqrt(hann(N, sym=False))
   of length N = 1024 and hop H = 256 (75% overlap):
       Y_m[k] = rfft(w_a * y_m)

2. Spectral Gain Calculation:
   Given calibrated background noise power P_n[k] and noisy frame power P_y[k] = |Y_m[k]|^2,
   for frequencies f_k in [freq_min_hz, freq_max_hz]:
       G_raw[k] = max(G_floor, sqrt(max(0, 1 - alpha_eff * P_n[k] / P_y[k])))
   where alpha_eff = 3.0 * strength and G_floor = 10^(noise_floor_db / 20).
   Light 3-bin spectral smoothing ([0.2, 0.6, 0.2]) and asymmetric temporal
   smoothing reduce musical-noise artifacts while preserving transient speech onsets.

3. Overlap-Add (OLA) Reconstruction:
   Synthesis applies matching w_s[n] = w_a[n]:
       sum_m w_a[n - mH] * w_s[n - mH] = sum_m hann(N)[n - mH] = 2.0
   Dividing reconstructed frames by 2.0 guarantees exact Constant Overlap-Add (COLA)
   unity reconstruction (max error < 1e-5) when G[k] = 1.

Assumptions and limitations
---------------------------
- Introduces fixed algorithmic lookahead latency of (N - H) / fs (16.0 ms @ 48 kHz).
- Stationary spectral gating attenuates steady noise effectively but cannot track
  rapidly non-stationary background interference without recalibration.
- Complexity per STFT hop: O(N log N) via numpy.fft.rfft / irfft.
"""

from __future__ import annotations

import threading

import numpy as np
from scipy import signal as sp_signal

from app.audio.noise_estimator import NoiseEstimator
from app.models.schemas import NoiseSuppressionParams


def _ensure_scratch_capacity(buf: np.ndarray, used: int, extra: int) -> np.ndarray:
    needed = used + extra
    if needed <= buf.size:
        return buf
    resized = np.zeros(max(needed, buf.size * 2), dtype=np.float64)
    if used > 0:
        resized[:used] = buf[:used]
    return resized


class SpectralGateProcessor:
    """Stateful block-wise STFT spectral gate processor with COLA OLA reconstruction."""

    def __init__(
        self,
        sample_rate_hz: int = 48000,
        fft_size: int = 1024,
        hop_size: int = 256,
        params: NoiseSuppressionParams | None = None,
        telemetry_bins: int = 64,
    ) -> None:
        if fft_size % hop_size != 0:
            raise ValueError("fft_size must be an exact multiple of hop_size for COLA OLA.")

        self._lock = threading.Lock()
        self._sample_rate_hz = sample_rate_hz
        self._fft_size = fft_size
        self._hop_size = hop_size
        self._params = params or NoiseSuppressionParams()
        self._telemetry_bins = telemetry_bins

        hann = sp_signal.windows.hann(fft_size, sym=False).astype(np.float64)
        self._window = np.sqrt(hann)
        self._window_sum = float(np.sum(self._window))
        self._window_energy = float(np.sum(hann))
        # For periodic Hann with 75% overlap (N/H = 4), sum of squared sqrt-Hann == 2.0
        self._ola_norm = float(fft_size) / (2.0 * float(hop_size))

        self._freqs = np.fft.rfftfreq(fft_size, d=1.0 / float(sample_rate_hz))
        self._n_bins = self._freqs.size
        self._prev_gain = np.ones(self._n_bins, dtype=np.float64)

        # Preallocate contiguous scratch buffers with initial (N - H) zero prefix so
        # block-by-block OLA runs without per-block concatenation allocations.
        init_cap = max(4096, fft_size * 4)
        self._in_buf = np.zeros(init_cap, dtype=np.float64)
        self._in_len = fft_size - hop_size
        self._ola_buf = np.zeros(fft_size, dtype=np.float64)
        self._out_buf = np.zeros(init_cap, dtype=np.float64)
        self._out_len = 0

        # Precompute frequency bin pooling boundaries for compact spectrogram telemetry
        max_display_hz = min(8000.0, float(sample_rate_hz) / 2.0)
        display_mask = self._freqs <= max_display_hz
        self._display_indices = np.where(display_mask)[0]
        if self._display_indices.size == 0:
            self._display_indices = np.arange(self._n_bins)

        edges = np.linspace(0, self._display_indices.size, telemetry_bins + 1, dtype=np.int64)
        self._bin_slices = [
            (int(edges[i]), max(int(edges[i]) + 1, int(edges[i + 1])))
            for i in range(telemetry_bins)
        ]
        if (
            self._display_indices.size >= telemetry_bins
            and telemetry_bins > 0
            and int(edges[0]) == 0
            and bool(np.all(np.diff(edges[:telemetry_bins]) > 0))
            and int(edges[telemetry_bins - 1]) < self._display_indices.size
        ):
            self._reduce_starts: np.ndarray | None = edges[:telemetry_bins].copy()
        else:
            self._reduce_starts = None
        self._telemetry_freqs_hz = [
            round(
                float(
                    np.mean(
                        self._freqs[
                            self._display_indices[s0 : min(s1, self._display_indices.size)]
                        ]
                    )
                ),
                1,
            )
            for s0, s1 in self._bin_slices
        ]
        self._last_orig_spec_db = np.full(telemetry_bins, -80.0, dtype=np.float64)
        self._last_proc_spec_db = np.full(telemetry_bins, -80.0, dtype=np.float64)

    @property
    def algorithmic_latency_ms(self) -> float:
        """Return algorithmic lookahead latency in milliseconds."""
        return round(
            float(self._fft_size - self._hop_size) / float(self._sample_rate_hz) * 1000.0,
            2,
        )

    @property
    def window_energy(self) -> float:
        """Return sum(w^2) used for Parseval calibration power calculation."""
        return self._window_energy

    @property
    def telemetry_freqs_hz(self) -> list[float]:
        """Return center frequencies (Hz) for the 64-bin spectrogram telemetry."""
        return self._telemetry_freqs_hz

    def update_params(self, params: NoiseSuppressionParams) -> None:
        """Thread-safely update active spectral gating parameters."""
        with self._lock:
            self._params = params

    def get_params(self) -> NoiseSuppressionParams:
        """Return current spectral gating parameters."""
        with self._lock:
            return self._params

    def reset_state(self) -> None:
        """Reset overlap-add buffers and temporal gain memory."""
        with self._lock:
            self._prev_gain.fill(1.0)
            self._in_buf.fill(0.0)
            self._in_len = self._fft_size - self._hop_size
            self._ola_buf.fill(0.0)
            self._out_buf.fill(0.0)
            self._out_len = 0
            self._last_orig_spec_db.fill(-80.0)
            self._last_proc_spec_db.fill(-80.0)

    def _summarize_spectrum_db(self, spectrum: np.ndarray) -> np.ndarray:
        mags = 2.0 * np.abs(spectrum) / max(self._window_sum, 1e-12)
        disp = mags[self._display_indices]
        if self._reduce_starts is not None:
            peaks = np.maximum.reduceat(disp, self._reduce_starts)
            return np.clip(20.0 * np.log10(np.maximum(peaks, 1e-4)), -80.0, 0.0)
        pooled = np.empty(self._telemetry_bins, dtype=np.float64)
        for i, (s0, s1) in enumerate(self._bin_slices):
            slice_vals = disp[s0 : min(s1, disp.size)]
            peak = float(np.max(slice_vals)) if slice_vals.size > 0 else 1e-4
            pooled[i] = max(-80.0, min(0.0, 20.0 * float(np.log10(max(peak, 1e-4)))))
        return pooled

    def _compute_gain(
        self,
        frame_power: np.ndarray,
        noise_power: np.ndarray | None,
        params: NoiseSuppressionParams,
    ) -> np.ndarray:
        if not params.enabled or noise_power is None or params.strength <= 0.0:
            self._prev_gain = 0.5 * self._prev_gain + 0.5 * np.ones_like(self._prev_gain)
            return np.ones(self._n_bins, dtype=np.float64)

        alpha_eff = 3.0 * float(params.strength)
        g_floor = 10.0 ** (float(params.noise_floor_db) / 20.0)

        snr_term = 1.0 - (alpha_eff * noise_power) / np.maximum(frame_power, 1e-12)
        raw_gain = np.maximum(g_floor, np.sqrt(np.maximum(0.0, snr_term)))

        # Only apply suppression inside configured frequency range
        in_band = (self._freqs >= params.freq_min_hz) & (
            self._freqs <= params.freq_max_hz
        )
        target_gain = np.where(in_band, raw_gain, 1.0)

        # Gentle 3-bin spectral smoothing to mitigate musical noise
        if target_gain.size >= 3:
            smoothed_spec = target_gain.copy()
            smoothed_spec[1:-1] = (
                0.2 * target_gain[:-2]
                + 0.6 * target_gain[1:-1]
                + 0.2 * target_gain[2:]
            )
            target_gain = np.where(in_band, smoothed_spec, 1.0)

        # Asymmetric temporal smoothing: faster attack when speech energy rises
        beta = float(params.smoothing)
        attack_beta = 0.5 * beta
        alpha_t = np.where(target_gain > self._prev_gain, attack_beta, beta)
        gain = alpha_t * self._prev_gain + (1.0 - alpha_t) * target_gain
        gain = np.clip(gain, g_floor, 1.0)
        self._prev_gain = gain
        return gain

    def process_block(
        self,
        block: np.ndarray,
        noise_estimator: NoiseEstimator,
    ) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """Process one mono audio block and return (processed_f32, orig_spec_db, proc_spec_db)."""
        x = np.asarray(block, dtype=np.float64).reshape(-1)
        if x.size == 0:
            return (
                np.zeros(0, dtype=np.float32),
                self._last_orig_spec_db.copy(),
                self._last_proc_spec_db.copy(),
            )

        with self._lock:
            params = self._params

        noise_power = noise_estimator.get_noise_power()
        self._in_buf = _ensure_scratch_capacity(self._in_buf, self._in_len, x.size)
        self._in_buf[self._in_len : self._in_len + x.size] = x
        self._in_len += x.size

        in_read = 0
        while self._in_len - in_read >= self._fft_size:
            frame = self._in_buf[in_read : in_read + self._fft_size]
            in_read += self._hop_size

            spec_in = np.fft.rfft(frame * self._window)
            frame_power = np.real(spec_in * np.conj(spec_in))

            noise_estimator.ingest_frame_power(frame_power, self._window_energy)
            noise_power = noise_estimator.get_noise_power()

            gain = self._compute_gain(frame_power, noise_power, params)
            spec_out = spec_in * gain

            time_frame = np.fft.irfft(spec_out, n=self._fft_size) * self._window / self._ola_norm
            self._ola_buf += time_frame

            self._out_buf = _ensure_scratch_capacity(self._out_buf, self._out_len, self._hop_size)
            self._out_buf[self._out_len : self._out_len + self._hop_size] = self._ola_buf[
                : self._hop_size
            ]
            self._out_len += self._hop_size

            self._ola_buf[: -self._hop_size] = self._ola_buf[self._hop_size :]
            self._ola_buf[-self._hop_size :] = 0.0

            self._last_orig_spec_db = self._summarize_spectrum_db(spec_in)
            self._last_proc_spec_db = self._summarize_spectrum_db(spec_out)

        if in_read > 0:
            rem_in = self._in_len - in_read
            if rem_in > 0:
                self._in_buf[:rem_in] = self._in_buf[in_read : self._in_len]
            self._in_len = rem_in

        n_needed = x.size
        if self._out_len >= n_needed:
            out = self._out_buf[:n_needed].copy()
            rem_out = self._out_len - n_needed
            if rem_out > 0:
                self._out_buf[:rem_out] = self._out_buf[n_needed : self._out_len]
            self._out_len = rem_out
        else:
            out = np.zeros(n_needed, dtype=np.float64)
            if self._out_len > 0:
                out[n_needed - self._out_len :] = self._out_buf[: self._out_len]
                self._out_len = 0

        return (
            np.clip(out, -1.0, 1.0).astype(np.float32),
            self._last_orig_spec_db.copy(),
            self._last_proc_spec_db.copy(),
        )
