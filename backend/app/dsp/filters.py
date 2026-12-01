"""Linear Time-Invariant (LTI) discrete-time system analysis and presets.

Mathematical foundation
-----------------------
An LTI system is completely characterized in the time domain by its impulse
response h[n] = T{delta[n]}. For any input x[n], output is given by convolution:
    y[n] = x[n] * h[n] = sum_{k=-inf}^{inf} x[k] * h[n - k]

In the frequency domain, the DTFT frequency response is:
    H(e^{j*omega}) = B(e^{j*omega}) / A(e^{j*omega})

Assumptions and limitations
---------------------------
- Presets cover causal FIR filters (Moving Average, First Difference, Echo,
  Custom) and the causal IIR First-Order Low-Pass system y[n] = a*y[n-1] + (1-a)*x[n]
  (truncated impulse response of length impulse_length for convolution preview,
  while freqz uses the exact rational IIR coefficients (b, a)).
- Causal BIBO stability holds iff sum_{n=0}^{inf} |h[n]| < infinity (equivalently
  |alpha| < 1 for the first-order IIR low-pass system).
"""

from __future__ import annotations

import math

import numpy as np
from scipy import signal as sp_signal

from app.core.exceptions import InvalidParameterError
from app.models.schemas import LTISystemRequest, LTISystemResponse


def _build_input_sequence(request: LTISystemRequest) -> tuple[list[int], np.ndarray]:
    n_len = request.input_length
    n_idx = np.arange(n_len, dtype=np.int64)

    if request.input_preset == "noisy_sine":
        # Low-frequency signal (0.04 cycles/sample) + high-frequency interference (0.38 cycles/sample)
        x = np.sin(2.0 * math.pi * 0.04 * n_idx) + 0.55 * np.sin(
            2.0 * math.pi * 0.38 * n_idx
        )
    elif request.input_preset == "unit_step":
        x = np.ones(n_len, dtype=np.float64)
    elif request.input_preset == "unit_impulse":
        x = np.zeros(n_len, dtype=np.float64)
        x[0] = 1.0
    elif request.input_preset == "square_pulse":
        x = np.where((n_idx >= 6) & (n_idx < min(26, n_len)), 1.0, 0.0)
    else:  # custom
        if not request.custom_x:
            raise InvalidParameterError("Custom input x[n] requires at least 1 sample.")
        x = np.asarray(request.custom_x, dtype=np.float64)
        if not bool(np.all(np.isfinite(x))):
            raise InvalidParameterError("Custom input x[n] must contain only finite numbers.")
        n_idx = np.arange(x.size, dtype=np.int64)

    return n_idx.tolist(), x


def analyze_lti_system(request: LTISystemRequest) -> LTISystemResponse:
    """Evaluate LTI system impulse response, convolution output, step response, and DTFT."""
    if request.system_preset == "moving_average":
        m = request.ma_order
        h = np.full(m, 1.0 / float(m), dtype=np.float64)
        b = h.copy()
        a = np.array([1.0], dtype=np.float64)
        system_name = f"{m}-Point Moving Average"
        diff_eq = f"y[n] = (1/{m}) · Σ_{{k=0}}^{{{m - 1}}} x[n - k]"
        description = (
            f"Causal {m}-tap FIR smoothing filter that averages the most recent {m} "
            "samples to attenuate high-frequency fluctuations while preserving DC gain = 1."
        )
        is_causal = True
        is_bibo = True

    elif request.system_preset == "first_order_lowpass":
        alpha = float(request.lowpass_alpha)
        b = np.array([1.0 - alpha], dtype=np.float64)
        a = np.array([1.0, -alpha], dtype=np.float64)
        n_imp = np.arange(request.impulse_length, dtype=np.int64)
        h = (1.0 - alpha) * (alpha ** n_imp)
        system_name = f"First-Order Low-Pass (α = {alpha:.2f})"
        diff_eq = f"y[n] = {alpha:.2f}·y[n - 1] + {1.0 - alpha:.2f}·x[n]"
        description = (
            "Causal first-order exponential smoothing IIR filter with impulse response "
            f"h[n] = (1 - α)·α^n·u[n]. Pole at z = {alpha:.2f}."
        )
        is_causal = True
        is_bibo = abs(alpha) < 1.0

    elif request.system_preset == "first_difference":
        h = np.array([1.0, -1.0], dtype=np.float64)
        b = h.copy()
        a = np.array([1.0], dtype=np.float64)
        system_name = "First-Difference High-Pass"
        diff_eq = "y[n] = x[n] - x[n - 1]"
        description = (
            "Discrete differentiator / high-pass FIR filter that blocks DC (gain = 0) "
            "and emphasizes rapid sample-to-sample transitions."
        )
        is_causal = True
        is_bibo = True

    elif request.system_preset == "echo":
        delay = request.echo_delay
        gain = float(request.echo_gain)
        h = np.zeros(delay + 1, dtype=np.float64)
        h[0] = 1.0
        h[delay] = gain
        b = h.copy()
        a = np.array([1.0], dtype=np.float64)
        system_name = f"Single-Tap Echo (D = {delay}, g = {gain:.2f})"
        diff_eq = f"y[n] = x[n] + {gain:.2f}·x[n - {delay}]"
        description = (
            f"FIR feedforward comb/echo filter adding a delayed replica at D = {delay} samples."
        )
        is_causal = True
        is_bibo = True

    else:  # custom
        if not request.custom_h:
            raise InvalidParameterError("Custom impulse response h[n] requires at least 1 sample.")
        h = np.asarray(request.custom_h, dtype=np.float64)
        if not bool(np.all(np.isfinite(h))):
            raise InvalidParameterError("Custom h[n] must contain only finite numbers.")
        b = h.copy()
        a = np.array([1.0], dtype=np.float64)
        system_name = f"Custom FIR System ({h.size} taps)"
        diff_eq = f"y[n] = Σ_{{k=0}}^{{{h.size - 1}}} h[k]·x[n - k]"
        description = "User-defined finite impulse response system evaluated via convolution."
        is_causal = True
        is_bibo = True

    x_n, x_arr = _build_input_sequence(request)
    h_n = list(range(h.size))
    y_arr = np.convolve(x_arr, h, mode="full")
    y_n = list(range(y_arr.size))
    step_arr = np.cumsum(h)
    step_n = list(range(step_arr.size))

    w, h_freq = sp_signal.freqz(b, a, worN=256)
    mag_lin = np.abs(h_freq)
    mag_db = 20.0 * np.log10(np.maximum(mag_lin, 1e-12))
    phase_rad = np.unwrap(np.angle(h_freq))
    dc_gain = float(np.real(np.sum(b) / np.sum(a)))

    return LTISystemResponse(
        system_name=system_name,
        difference_equation=diff_eq,
        description=description,
        is_causal=is_causal,
        is_bibo_stable=is_bibo,
        dc_gain=dc_gain,
        x_n=x_n,
        x_values=x_arr.tolist(),
        h_n=h_n,
        h_values=h.tolist(),
        y_n=y_n,
        y_values=y_arr.tolist(),
        step_n=step_n,
        step_values=step_arr.tolist(),
        freq_normalized=(w / math.pi).tolist(),
        freq_rad=w.tolist(),
        mag_linear=mag_lin.tolist(),
        mag_db=mag_db.tolist(),
        phase_rad=phase_rad.tolist(),
    )
