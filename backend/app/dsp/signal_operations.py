"""Time-domain and amplitude-domain signal operations.

Mathematical foundation
-----------------------
Given primary signal x(t) = sum_k phi_k(t) and optional secondary signal x_2(t):
- Addition:          y(t) = x_1(t) + x_2(t)
- Subtraction:       y(t) = x_1(t) - x_2(t)
- Multiplication:    y(t) = x_1(t) * x_2(t)
- Time shifting:     y(t) = x(t - t_0)      [t_0 > 0 delays/shifts right; t_0 < 0 advances]
- Time scaling:      y(t) = x(a * t)        [a > 1 compresses; 0 < a < 1 expands]
- Time reversal:     y(t) = x(-t)           [reflects across t = 0]
- Amplitude scaling: y(t) = k * x(t)

Assumptions and limitations
---------------------------
- Time operations evaluate the analytical component definitions at the transformed
  coordinate t' rather than interpolating discrete samples, preventing resampling
  artifacts on continuous reference waveforms.
- Discrete samples satisfy y[n] = y(t_d[n]) on t_d[n] = t_start + n / f_s.
- Time scaling requires a > 0; negative scaling is represented explicitly via time
  reversal x(-t) (or combined cleanly in future extensions).
- Time complexity is O(K * (M + N)).
"""

from __future__ import annotations

import numpy as np

from app.core.exceptions import InvalidParameterError
from app.dsp.signal_generator import (
    PERIODIC_SIGNAL_TYPES,
    compute_continuous_grid,
    compute_discrete_grid,
    evaluate_component_on_grid,
    format_combined_expression,
)
from app.models.schemas import (
    ImpulseMarker,
    OperationMetrics,
    SignalComponent,
    SignalOperationRequest,
    SignalOperationResponse,
)

BINARY_OPERATIONS = frozenset({"add", "subtract", "multiply"})


def _fmt_op_num(value: float) -> str:
    if abs(value) < 1e-12:
        return "0"
    rounded = round(value)
    if abs(value - rounded) < 1e-9:
        return str(int(rounded))
    return f"{value:.3g}"


def _evaluate_superposition(
    components: list[SignalComponent],
    t_array: np.ndarray,
    *,
    is_discrete: bool,
    sampling_rate_hz: float,
) -> tuple[np.ndarray, list[ImpulseMarker]]:
    total = np.zeros_like(t_array, dtype=np.float64)
    markers: list[ImpulseMarker] = []
    for comp in components:
        vals, comp_markers = evaluate_component_on_grid(
            comp,
            t_array,
            is_discrete=is_discrete,
            sampling_rate_hz=sampling_rate_hz,
        )
        total += vals
        markers.extend(comp_markers)
    return total, markers


def apply_signal_operation(
    request: SignalOperationRequest,
) -> SignalOperationResponse:
    """Apply an exact mathematical operation on one or two signal specifications."""
    primary = [c for c in request.primary_components if c.enabled]
    if not primary:
        raise InvalidParameterError("Primary signal must contain at least one enabled component.")

    secondary = [c for c in request.secondary_components if c.enabled]
    if request.operation in BINARY_OPERATIONS and not secondary:
        raise InvalidParameterError(
            f"Operation '{request.operation}' requires at least one enabled secondary signal component.",
            details={"operation": request.operation},
        )

    if request.operation == "time_scale" and request.time_scale <= 0.0:
        raise InvalidParameterError(
            "time_scale must be strictly greater than 0. Use 'time_reversal' to compute x(-t).",
            details={"time_scale": request.time_scale},
        )

    max_primary_freq = max(
        (c.frequency_hz for c in primary if c.type in PERIODIC_SIGNAL_TYPES),
        default=0.0,
    )
    max_secondary_freq = max(
        (c.frequency_hz for c in secondary if c.type in PERIODIC_SIGNAL_TYPES),
        default=0.0,
    )
    effective_max_freq = max(max_primary_freq, max_secondary_freq)
    if request.operation == "time_scale":
        effective_max_freq = max(effective_max_freq, max_primary_freq * request.time_scale)

    t_disc = compute_discrete_grid(
        request.t_start_s,
        request.duration_s,
        request.sampling_rate_hz,
    )
    t_cont = compute_continuous_grid(
        request.t_start_s,
        request.duration_s,
        effective_max_freq,
    )

    orig_cont, orig_markers = _evaluate_superposition(
        primary,
        t_cont,
        is_discrete=False,
        sampling_rate_hz=request.sampling_rate_hz,
    )
    orig_disc, _ = _evaluate_superposition(
        primary,
        t_disc,
        is_discrete=True,
        sampling_rate_hz=request.sampling_rate_hz,
    )

    sec_cont: np.ndarray | None = None
    sec_disc: np.ndarray | None = None
    sec_expr: str | None = None
    result_markers: list[ImpulseMarker] = []

    if request.operation in BINARY_OPERATIONS:
        sec_cont, sec_markers = _evaluate_superposition(
            secondary,
            t_cont,
            is_discrete=False,
            sampling_rate_hz=request.sampling_rate_hz,
        )
        sec_disc, _ = _evaluate_superposition(
            secondary,
            t_disc,
            is_discrete=True,
            sampling_rate_hz=request.sampling_rate_hz,
        )
        sec_expr = format_combined_expression(secondary, lhs="x₂(t)")
        primary_expr = format_combined_expression(primary, lhs="x₁(t)")

        if request.operation == "add":
            res_cont = orig_cont + sec_cont
            res_disc = orig_disc + sec_disc
            result_markers = [*orig_markers, *sec_markers]
            formula = "y(t) = x₁(t) + x₂(t)"
            explanation = "Pointwise superposition sums corresponding continuous values and discrete samples."
        elif request.operation == "subtract":
            res_cont = orig_cont - sec_cont
            res_disc = orig_disc - sec_disc
            neg_sec_markers = [
                ImpulseMarker(t=m.t, amplitude=-m.amplitude, label=f"-{m.label}")
                for m in sec_markers
            ]
            result_markers = [*orig_markers, *neg_sec_markers]
            formula = "y(t) = x₁(t) - x₂(t)"
            explanation = "Pointwise difference subtracts x₂(t) from x₁(t) at every instant."
        else:  # multiply
            res_cont = orig_cont * sec_cont
            res_disc = orig_disc * sec_disc
            result_markers = []
            formula = "y(t) = x₁(t) · x₂(t)"
            explanation = "Pointwise modulation multiplies instantaneous amplitudes of x₁(t) and x₂(t)."
    else:
        primary_expr = format_combined_expression(primary, lhs="x(t)")

        if request.operation == "time_shift":
            t0 = request.time_shift_s
            res_cont, raw_markers = _evaluate_superposition(
                primary,
                t_cont - t0,
                is_discrete=False,
                sampling_rate_hz=request.sampling_rate_hz,
            )
            res_disc, _ = _evaluate_superposition(
                primary,
                t_disc - t0,
                is_discrete=True,
                sampling_rate_hz=request.sampling_rate_hz,
            )
            result_markers = [
                ImpulseMarker(t=m.t + t0, amplitude=m.amplitude, label=m.label)
                for m in raw_markers
                if request.t_start_s <= m.t + t0 <= request.t_start_s + request.duration_s
            ]
            if abs(t0) < 1e-12:
                formula = "y(t) = x(t)"
                explanation = "Zero shift leaves the waveform unchanged."
            elif t0 > 0:
                formula = f"y(t) = x(t - {_fmt_op_num(t0)})"
                explanation = f"Positive shift delays the signal to the right by {_fmt_op_num(t0)} s."
            else:
                formula = f"y(t) = x(t + {_fmt_op_num(abs(t0))})"
                explanation = f"Negative shift advances the signal to the left by {_fmt_op_num(abs(t0))} s."
        elif request.operation == "time_scale":
            a = request.time_scale
            res_cont, raw_markers = _evaluate_superposition(
                primary,
                a * t_cont,
                is_discrete=False,
                sampling_rate_hz=request.sampling_rate_hz,
            )
            res_disc, _ = _evaluate_superposition(
                primary,
                a * t_disc,
                is_discrete=True,
                sampling_rate_hz=request.sampling_rate_hz,
            )
            result_markers = [
                ImpulseMarker(t=m.t / a, amplitude=m.amplitude, label=m.label)
                for m in raw_markers
                if request.t_start_s <= m.t / a <= request.t_start_s + request.duration_s
            ]
            formula = f"y(t) = x({_fmt_op_num(a)}t)"
            if a > 1.0:
                explanation = f"Time scaling a = {_fmt_op_num(a)} > 1 compresses the signal in time and scales frequencies by {a:g}×."
            elif a < 1.0:
                explanation = f"Time scaling 0 < a = {_fmt_op_num(a)} < 1 stretches the signal in time and lowers frequencies by {a:g}×."
            else:
                explanation = "Unit time scale a = 1 leaves the time axis unchanged."
        elif request.operation == "time_reversal":
            res_cont, raw_markers = _evaluate_superposition(
                primary,
                -t_cont,
                is_discrete=False,
                sampling_rate_hz=request.sampling_rate_hz,
            )
            res_disc, _ = _evaluate_superposition(
                primary,
                -t_disc,
                is_discrete=True,
                sampling_rate_hz=request.sampling_rate_hz,
            )
            result_markers = [
                ImpulseMarker(t=-m.t, amplitude=m.amplitude, label=m.label)
                for m in raw_markers
                if request.t_start_s <= -m.t <= request.t_start_s + request.duration_s
            ]
            formula = "y(t) = x(-t)"
            explanation = "Time reversal reflects the signal across the vertical axis t = 0 (odd terms negate; even terms remain unchanged)."
        else:  # amplitude_scale
            k = request.amplitude_scale
            res_cont = k * orig_cont
            res_disc = k * orig_disc
            result_markers = [
                ImpulseMarker(t=m.t, amplitude=k * m.amplitude, label=m.label)
                for m in orig_markers
            ]
            formula = f"y(t) = {_fmt_op_num(k)} · x(t)"
            explanation = (
                f"Amplitude scaling multiplies every value by k = {_fmt_op_num(k)} "
                f"(scaling total signal energy by k² = {_fmt_op_num(k * k)})."
            )

    metrics = OperationMetrics(
        original_peak=float(np.max(np.abs(orig_disc))),
        result_peak=float(np.max(np.abs(res_disc))),
        original_rms=float(np.sqrt(np.mean(orig_disc ** 2))),
        result_rms=float(np.sqrt(np.mean(res_disc ** 2))),
        original_energy=float(np.sum(orig_disc ** 2)),
        result_energy=float(np.sum(res_disc ** 2)),
        sample_count=int(t_disc.size),
        sampling_rate_hz=float(request.sampling_rate_hz),
    )

    return SignalOperationResponse(
        operation=request.operation,
        formula=formula,
        explanation=explanation,
        primary_expression=primary_expr,
        secondary_expression=sec_expr,
        continuous_time_s=t_cont.tolist(),
        original_continuous=orig_cont.tolist(),
        secondary_continuous=sec_cont.tolist() if sec_cont is not None else None,
        result_continuous=res_cont.tolist(),
        discrete_time_s=t_disc.tolist(),
        original_discrete=orig_disc.tolist(),
        secondary_discrete=sec_disc.tolist() if sec_disc is not None else None,
        result_discrete=res_disc.tolist(),
        original_impulse_markers=orig_markers,
        result_impulse_markers=result_markers,
        metrics=metrics,
    )
