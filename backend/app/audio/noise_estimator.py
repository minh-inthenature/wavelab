"""Background noise profile calibration and spectral power floor estimation.

Mathematical foundation
-----------------------
During calibration mode over M STFT frames (covering duration T_cal seconds),
the estimator accumulates the average per-bin magnitude-squared spectrum:

    P_noise[k] = (1 / M) * sum_{m=0}^{M-1} |N_m[k]|^2

This stationary reference profile serves as the baseline noise power spectrum
for STFT spectral gating / spectral subtraction.

Assumptions and limitations
---------------------------
- Assumes the noise captured during calibration is approximately stationary
  across the active listening environment; users should recalibrate when the
  acoustic environment changes.
- Assumes speech/target signal is absent during the short calibration window.
"""

from __future__ import annotations

from datetime import datetime, timezone
import math
import threading

import numpy as np

from app.models.schemas import CalibrationStatus


class NoiseEstimator:
    """Thread-safe accumulator for calibrating a per-bin STFT background noise profile."""

    def __init__(
        self,
        sample_rate_hz: int = 48000,
        fft_size: int = 1024,
        hop_size: int = 256,
    ) -> None:
        self._lock = threading.Lock()
        self._sample_rate_hz = sample_rate_hz
        self._fft_size = fft_size
        self._hop_size = hop_size
        self._n_bins = fft_size // 2 + 1
        self._state: str = "uncalibrated"
        self._frames_target = 0
        self._frames_collected = 0
        self._accum_power = np.zeros(self._n_bins, dtype=np.float64)
        self._noise_power: np.ndarray | None = None
        self._noise_floor_db: float | None = None
        self._calibrated_at_utc: str | None = None

    def configure(
        self,
        sample_rate_hz: int,
        fft_size: int,
        hop_size: int,
    ) -> None:
        """Update STFT geometry and reset profile if bin dimensions change."""
        with self._lock:
            n_bins = fft_size // 2 + 1
            geometry_changed = (
                sample_rate_hz != self._sample_rate_hz
                or fft_size != self._fft_size
                or hop_size != self._hop_size
            )
            self._sample_rate_hz = sample_rate_hz
            self._fft_size = fft_size
            self._hop_size = hop_size
            self._n_bins = n_bins
            if geometry_changed:
                self._state = "uncalibrated"
                self._frames_target = 0
                self._frames_collected = 0
                self._accum_power = np.zeros(n_bins, dtype=np.float64)
                self._noise_power = None
                self._noise_floor_db = None
                self._calibrated_at_utc = None

    def start_calibration(self, duration_s: float = 1.5) -> CalibrationStatus:
        """Begin collecting frames for a new background noise profile."""
        with self._lock:
            target = max(
                1,
                math.ceil(duration_s * float(self._sample_rate_hz) / float(self._hop_size)),
            )
            self._state = "calibrating"
            self._frames_target = target
            self._frames_collected = 0
            self._accum_power = np.zeros(self._n_bins, dtype=np.float64)
            self._noise_power = None
            self._noise_floor_db = None
            self._calibrated_at_utc = None
            return self._build_status_unlocked()

    def reset(self) -> CalibrationStatus:
        """Clear any calibrated noise profile."""
        with self._lock:
            self._state = "uncalibrated"
            self._frames_target = 0
            self._frames_collected = 0
            self._accum_power = np.zeros(self._n_bins, dtype=np.float64)
            self._noise_power = None
            self._noise_floor_db = None
            self._calibrated_at_utc = None
            return self._build_status_unlocked()

    def ingest_frame_power(
        self,
        frame_power: np.ndarray,
        window_energy: float,
    ) -> bool:
        """Accumulate one STFT frame power spectrum when calibrating. Returns True on completion."""
        with self._lock:
            if self._state != "calibrating" or frame_power.size != self._n_bins:
                return False

            self._accum_power += frame_power
            self._frames_collected += 1

            if self._frames_collected >= self._frames_target:
                avg_power = self._accum_power / float(self._frames_collected)
                self._noise_power = avg_power.astype(np.float64)

                # Parseval mean-square sample power across rfft spectrum
                if avg_power.size > 2:
                    total_spec_energy = float(
                        avg_power[0] + 2.0 * np.sum(avg_power[1:-1]) + avg_power[-1]
                    )
                else:
                    total_spec_energy = float(np.sum(avg_power))

                denom = max(float(self._fft_size) * window_energy, 1e-12)
                mean_sq = max(total_spec_energy / denom, 1e-10)
                self._noise_floor_db = round(10.0 * math.log10(mean_sq), 2)
                self._state = "calibrated"
                self._calibrated_at_utc = datetime.now(timezone.utc).isoformat()
                return True
            return False

    def get_noise_power(self) -> np.ndarray | None:
        """Return calibrated per-bin power spectrum (read-only copy) or None."""
        with self._lock:
            return self._noise_power.copy() if self._noise_power is not None else None

    def get_status(self) -> CalibrationStatus:
        """Return current calibration progress and noise floor metadata."""
        with self._lock:
            return self._build_status_unlocked()

    def _build_status_unlocked(self) -> CalibrationStatus:
        if self._state == "calibrated":
            progress = 1.0
        elif self._state == "calibrating" and self._frames_target > 0:
            progress = min(1.0, float(self._frames_collected) / float(self._frames_target))
        else:
            progress = 0.0

        return CalibrationStatus(
            state=self._state,  # type: ignore[arg-type]
            progress=round(progress, 3),
            frames_collected=self._frames_collected,
            frames_target=self._frames_target,
            noise_floor_db=self._noise_floor_db,
            calibrated_at_utc=self._calibrated_at_utc,
        )
