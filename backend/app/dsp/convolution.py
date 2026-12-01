"""Step-by-step discrete-time linear convolution engine.

Mathematical foundation
-----------------------
For two finite discrete-time sequences x[n] (supported on [x_start, x_end])
and h[n] (supported on [h_start, h_end]), discrete linear convolution is:

    y[n] = (x * h)[n] = sum_{k=-inf}^{inf} x[k] * h[n - k]

Support of y[n] spans [x_start + h_start, x_end + h_end] with length L_x + L_h - 1.

Assumptions and limitations
---------------------------
- Both sequences must be finite (1 to 64 samples) with finite numeric values.
- At each shift index n, h[n - k] is evaluated on a shared dummy axis k spanning
  all overlap indices so flipping and sliding are visually exact.
- Complexity: O(L_x * L_h) for full convolution and step-by-step breakdown.
"""

from __future__ import annotations

import numpy as np

from app.core.exceptions import InvalidParameterError
from app.models.schemas import (
    ConvolutionRequest,
    ConvolutionResponse,
    ConvolutionStep,
)


def _fmt_val(val: float) -> str:
    if abs(val) < 1e-12:
        return "0"
    rounded = round(val)
    if abs(val - rounded) < 1e-9:
        return str(int(rounded))
    return f"{val:.3g}"


def compute_discrete_convolution(request: ConvolutionRequest) -> ConvolutionResponse:
    """Compute exact discrete convolution and every intermediate flip-shift step."""
    x_arr = np.asarray(request.x_values, dtype=np.float64)
    h_arr = np.asarray(request.h_values, dtype=np.float64)

    if not bool(np.all(np.isfinite(x_arr))) or not bool(np.all(np.isfinite(h_arr))):
        raise InvalidParameterError("Input sequences x[n] and h[n] must contain only finite numbers.")

    x_start = request.x_start
    h_start = request.h_start
    x_end = x_start + x_arr.size - 1
    h_end = h_start + h_arr.size - 1

    x_n = list(range(x_start, x_end + 1))
    h_n = list(range(h_start, h_end + 1))

    y_arr = np.convolve(x_arr, h_arr, mode="full")
    y_start = x_start + h_start
    y_end = x_end + h_end
    y_n = list(range(y_start, y_end + 1))

    k_min = min(x_start, y_start - h_end)
    k_max = max(x_end, y_end - h_start)
    k_axis = list(range(k_min, k_max + 1))

    x_map = {idx: float(val) for idx, val in zip(x_n, x_arr)}
    h_map = {idx: float(val) for idx, val in zip(h_n, h_arr)}
    x_aligned = [x_map.get(k, 0.0) for k in k_axis]

    steps: list[ConvolutionStep] = []
    for n_val, y_val in zip(y_n, y_arr):
        h_shifted = [h_map.get(n_val - k, 0.0) for k in k_axis]
        product = [xk * hk for xk, hk in zip(x_aligned, h_shifted)]

        nonzero_terms = [
            f"({_fmt_val(xk)})·({_fmt_val(hk)})"
            for xk, hk in zip(x_aligned, h_shifted)
            if abs(xk) > 1e-12 and abs(hk) > 1e-12
        ]
        if nonzero_terms:
            breakdown = f"y[{n_val}] = " + " + ".join(nonzero_terms) + f" = {_fmt_val(float(y_val))}"
        else:
            breakdown = f"y[{n_val}] = 0 (no nonzero overlap)"

        steps.append(
            ConvolutionStep(
                n=n_val,
                h_flipped_shifted=h_shifted,
                product=product,
                y_value=float(y_val),
                equation_breakdown=breakdown,
            )
        )

    return ConvolutionResponse(
        k_axis=k_axis,
        x_aligned=x_aligned,
        x_n=x_n,
        x_values=x_arr.tolist(),
        h_n=h_n,
        h_values=h_arr.tolist(),
        y_n=y_n,
        y_values=y_arr.tolist(),
        steps=steps,
        total_energy_y=float(np.sum(y_arr ** 2)),
    )
