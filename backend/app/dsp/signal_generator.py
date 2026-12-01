"""Multi-component continuous-reference and discrete-time signal synthesis.

Mathematical foundation
-----------------------
Given an ordered list of components {phi_k(t)} and sampling rate f_s (Hz):
- Discrete time grid: t_d[n] = t_start + n / f_s,  n = 0, 1, ..., N - 1,
  where N = round(duration * f_s). Using exact t_start + n / f_s avoids the
  N/(N - 1) frequency distortion introduced by endpoint-inclusive linspace.
- Continuous reference grid: dense uniform grid t_c over [t_start, t_start + duration]
  used solely to display the underlying continuous mathematical curve x(t) alongside
  discrete stems x[n] = x(t_d[n]).

Supported waveforms
-------------------
1. sine:         A * sin(2*pi*f*t + phi)
2. cosine:       A * cos(2*pi*f*t + phi)
3. square:       A * sgn(sin(2*pi*f*t + phi)) via scipy.signal.square
4. triangle:     A * triangle(2*pi*f*t + phi) via scipy.signal.sawtooth(..., width=0.5)
5. sawtooth:     A * sawtooth(2*pi*f*t + phi) via scipy.signal.sawtooth(..., width=1.0)
6. unit_impulse: A * delta[n - n_0] on discrete grid; explicit Dirac marker on continuous view
7. unit_step:    A * u(t - t_0) where u(tau) = 1 for tau >= 0 else 0
8. exponential:  A * exp(alpha * (t - t_0)) [* u(t - t_0) if causal]

Assumptions and limitations
---------------------------
- Maximum discrete length per request is capped at 16,384 samples to keep
  interactive JSON serialization responsive.
- Exponential exponents |alpha * (t - t_0)| are bounded to 50.0 to prevent
  IEEE-754 float64 overflow.
- Time complexity is O(K * (M + N)) for K enabled components, M continuous
  reference points, and N discrete samples.
"""

from __future__ import annotations

import math

import numpy as np
from scipy import signal as sp_signal

from app.core.exceptions import InvalidParameterError
from app.models.schemas import (
    ComponentOutput,
    ImpulseMarker,
    SignalComponent,
    SignalGenerateRequest,
    SignalGenerateResponse,
    SignalMetrics,
)

MAX_DISCRETE_SAMPLES = 16384
MAX_EXPONENT_MAGNITUDE = 50.0
PERIODIC_SIGNAL_TYPES = frozenset({"sine", "cosine", "square", "triangle", "sawtooth"})


def _fmt_num(value: float) -> str:
    """Format floating-point coefficients concisely for mathematical expressions."""
    if abs(value) < 1e-12:
        return "0"
    rounded = round(value)
    if abs(value - rounded) < 1e-9:
        return str(int(rounded))
    return f"{value:.3g}"


def format_component_expression(component: SignalComponent) -> str:
    """Return a readable mathematical string for a single signal component."""
    amp = _fmt_num(component.amplitude)
    freq = _fmt_num(component.frequency_hz)
    t0 = component.time_offset_s

    if component.type in PERIODIC_SIGNAL_TYPES:
        fn_name = {
            "sine": "sin",
            "cosine": "cos",
            "square": "square",
            "triangle": "tri",
            "sawtooth": "saw",
        }[component.type]
        if abs(component.phase_rad) < 1e-9:
            phase_str = ""
        elif component.phase_rad > 0:
            phase_str = f" + {_fmt_num(component.phase_rad)}"
        else:
            phase_str = f" - {_fmt_num(abs(component.phase_rad))}"
        return f"{amp}·{fn_name}(2π·{freq}t{phase_str})"

    shift_str = (
        "t"
        if abs(t0) < 1e-9
        else (f"t - {_fmt_num(t0)}" if t0 > 0 else f"t + {_fmt_num(abs(t0))}")
    )

    if component.type == "unit_impulse":
        return f"{amp}·δ({shift_str})"
    if component.type == "unit_step":
        return f"{amp}·u({shift_str})"

    alpha = _fmt_num(component.decay_rate)
    arg = "t" if abs(t0) < 1e-9 else f"({shift_str})"
    causal_suffix = f"·u({shift_str})" if component.causal else ""
    return f"{amp}·exp({alpha}·{arg}){causal_suffix}"


def format_combined_expression(
    components: list[SignalComponent],
    lhs: str = "x(t)",
) -> str:
    """Combine multiple component formulas into a single superposition expression."""
    if not components:
        return f"{lhs} = 0"

    parts: list[str] = []
    for idx, comp in enumerate(components):
        expr = format_component_expression(comp)
        if idx == 0:
            parts.append(expr)
        elif expr.startswith("-"):
            parts.append(f"- {expr[1:]}")
        else:
            parts.append(f"+ {expr}")
    return f"{lhs} = {' '.join(parts)}"


def evaluate_component_on_grid(
    component: SignalComponent,
    t_array: np.ndarray,
    *,
    is_discrete: bool,
    sampling_rate_hz: float,
) -> tuple[np.ndarray, list[ImpulseMarker]]:
    """Evaluate a single signal component on the supplied time grid."""
    if t_array.size == 0:
        return np.zeros(0, dtype=np.float64), []

    amp = float(component.amplitude)
    freq = float(component.frequency_hz)
    phase = float(component.phase_rad)
    t0 = float(component.time_offset_s)
    markers: list[ImpulseMarker] = []

    if component.type == "sine":
        values = amp * np.sin(2.0 * math.pi * freq * t_array + phase)
    elif component.type == "cosine":
        values = amp * np.cos(2.0 * math.pi * freq * t_array + phase)
    elif component.type == "square":
        values = amp * sp_signal.square(2.0 * math.pi * freq * t_array + phase)
    elif component.type == "triangle":
        values = amp * sp_signal.sawtooth(2.0 * math.pi * freq * t_array + phase, width=0.5)
    elif component.type == "sawtooth":
        values = amp * sp_signal.sawtooth(2.0 * math.pi * freq * t_array + phase, width=1.0)
    elif component.type == "unit_step":
        values = np.where(t_array >= t0 - 1e-12, amp, 0.0)
    elif component.type == "unit_impulse":
        values = np.zeros_like(t_array, dtype=np.float64)
        grid_step = (
            float(np.abs(t_array[1] - t_array[0]))
            if t_array.size > 1
            else 1.0 / sampling_rate_hz
        )
        t_min = float(np.min(t_array))
        t_max = float(np.max(t_array))
        in_window = (t0 >= t_min - 0.5 * grid_step - 1e-12) and (
            t0 <= t_max + 0.5 * grid_step + 1e-12
        )
        if in_window:
            if is_discrete:
                idx = int(np.argmin(np.abs(t_array - t0)))
                values[idx] = amp
            else:
                markers.append(
                    ImpulseMarker(
                        t=t0,
                        amplitude=amp,
                        label=component.label or format_component_expression(component),
                    )
                )
    elif component.type == "exponential":
        delta = t_array - t0
        if component.causal:
            active_mask = delta >= -1e-12
            exponents = component.decay_rate * delta[active_mask]
            if exponents.size > 0 and float(np.max(np.abs(exponents))) > MAX_EXPONENT_MAGNITUDE:
                raise InvalidParameterError(
                    "Exponential exponent |alpha * (t - t0)| exceeds safe limit (50.0).",
                    details={"decay_rate": component.decay_rate},
                )
            values = np.zeros_like(t_array, dtype=np.float64)
            values[active_mask] = amp * np.exp(exponents)
        else:
            exponents = component.decay_rate * delta
            if float(np.max(np.abs(exponents))) > MAX_EXPONENT_MAGNITUDE:
                raise InvalidParameterError(
                    "Exponential exponent |alpha * (t - t0)| exceeds safe limit (50.0).",
                    details={"decay_rate": component.decay_rate},
                )
            values = amp * np.exp(exponents)
    else:  # pragma: no cover - guarded by Pydantic Literal
        raise InvalidParameterError(f"Unsupported signal type: {component.type}")

    return np.asarray(values, dtype=np.float64), markers


def compute_continuous_grid(
    t_start_s: float,
    duration_s: float,
    max_periodic_freq_hz: float,
) -> np.ndarray:
    """Create a dense continuous-time reference grid scaled to the highest tone frequency."""
    points = min(
        max(2000, int(20 * max(max_periodic_freq_hz, 1.0) * duration_s)),
        4000,
    )
    return np.linspace(t_start_s, t_start_s + duration_s, points, dtype=np.float64)


def compute_discrete_grid(
    t_start_s: float,
    duration_s: float,
    sampling_rate_hz: float,
) -> np.ndarray:
    """Create an exact uniform discrete-time grid t[n] = t_start + n / fs."""
    n_samples = round(duration_s * sampling_rate_hz)
    if n_samples < 2 or n_samples > MAX_DISCRETE_SAMPLES:
        raise InvalidParameterError(
            f"Total discrete sample count ({n_samples}) must be between 2 and {MAX_DISCRETE_SAMPLES}. "
            "Adjust sampling rate or duration.",
            details={
                "sample_count": n_samples,
                "min_samples": 2,
                "max_samples": MAX_DISCRETE_SAMPLES,
            },
        )
    return t_start_s + np.arange(n_samples, dtype=np.float64) / sampling_rate_hz


def generate_signal(request: SignalGenerateRequest) -> SignalGenerateResponse:
    """Synthesize continuous-reference and discrete-time signals for a multi-component specification."""
    enabled = [c for c in request.components if c.enabled]
    if not enabled:
        raise InvalidParameterError(
            "At least one signal component must be enabled.",
            details={"component_count": len(request.components)},
        )

    max_periodic_freq = max(
        (c.frequency_hz for c in enabled if c.type in PERIODIC_SIGNAL_TYPES),
        default=0.0,
    )
    t_disc = compute_discrete_grid(
        request.t_start_s,
        request.duration_s,
        request.sampling_rate_hz,
    )
    t_cont = compute_continuous_grid(
        request.t_start_s,
        request.duration_s,
        max_periodic_freq,
    )

    y_cont = np.zeros_like(t_cont, dtype=np.float64)
    y_disc = np.zeros_like(t_disc, dtype=np.float64)
    all_markers: list[ImpulseMarker] = []
    individual_outputs: list[ComponentOutput] = []

    for idx, comp in enumerate(enabled):
        c_cont, c_markers = evaluate_component_on_grid(
            comp,
            t_cont,
            is_discrete=False,
            sampling_rate_hz=request.sampling_rate_hz,
        )
        c_disc, _ = evaluate_component_on_grid(
            comp,
            t_disc,
            is_discrete=True,
            sampling_rate_hz=request.sampling_rate_hz,
        )
        y_cont += c_cont
        y_disc += c_disc
        all_markers.extend(c_markers)

        if request.include_individual_components:
            expr = format_component_expression(comp)
            individual_outputs.append(
                ComponentOutput(
                    id=comp.id,
                    label=comp.label or f"Component {idx + 1}",
                    expression=expr,
                    continuous_values=c_cont.tolist(),
                    discrete_values=c_disc.tolist(),
                )
            )

    nyquist_hz = request.sampling_rate_hz / 2.0
    aliasing_warning = max_periodic_freq > nyquist_hz
    peak_amp = float(np.max(np.abs(y_disc)))
    rms_val = float(np.sqrt(np.mean(y_disc ** 2)))
    mean_val = float(np.mean(y_disc))
    energy_val = float(np.sum(y_disc ** 2))

    metrics = SignalMetrics(
        sample_count=int(t_disc.size),
        sampling_rate_hz=float(request.sampling_rate_hz),
        sampling_period_s=1.0 / float(request.sampling_rate_hz),
        nyquist_frequency_hz=nyquist_hz,
        max_component_frequency_hz=max_periodic_freq,
        aliasing_warning=aliasing_warning,
        peak_amplitude=peak_amp,
        rms=rms_val,
        mean=mean_val,
        energy=energy_val,
    )

    return SignalGenerateResponse(
        expression=format_combined_expression(enabled),
        continuous_time_s=t_cont.tolist(),
        continuous_values=y_cont.tolist(),
        discrete_time_s=t_disc.tolist(),
        discrete_values=y_disc.tolist(),
        impulse_markers=all_markers,
        individual_components=individual_outputs,
        metrics=metrics,
    )
