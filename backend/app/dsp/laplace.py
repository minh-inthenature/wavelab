"""Symbolic forward and inverse unilateral Laplace Transform via SymPy.

Mathematical foundation
-----------------------
Unilateral Laplace Transform:
    F(s) = L{f(t)} = integral_{0-}^{infinity} f(t) * exp(-s * t) dt

Inverse Laplace Transform (Bromwich contour):
    f(t) = L^{-1}{F(s)} = (1 / (2*pi*j)) * integral_{sigma - j*inf}^{sigma + j*inf} F(s) * exp(s * t) ds

Assumptions and limitations
---------------------------
- Uses unilateral Laplace conventions assuming causal support t >= 0 for inverse
  transforms (indicated explicitly via Heaviside(t) / u(t)).
- Expressions without closed-form symbolic Laplace transforms (e.g., exp(t^2),
  tan(t)) are explicitly rejected rather than approximated.
- Pole-zero extraction and s-plane plots are populated strictly when F(s) is a
  rational function of s; transcendental expressions (such as exp(-2*s)/s) set
  is_rational=False with empty pole/zero lists.
- Numerical preview of f(t) over t in [0, 5] s is evaluated solely for plotting
  and omits expressions containing DiracDelta or unbounded float growth.
"""

from __future__ import annotations

import numpy as np
import sympy as sp

from app.core.exceptions import InvalidParameterError
from app.dsp._symbolic_utils import extract_rational_poles_zeros, parse_symbolic_expr
from app.models.schemas import ComplexPoint, LaplaceRequest, LaplaceResponse

_T = sp.Symbol("t", real=True)
_S = sp.Symbol("s")


def _evaluate_time_preview(
    expr_t: sp.Expr,
    *,
    t_max: float = 5.0,
    num_points: int = 201,
) -> tuple[list[float] | None, list[float] | None, str | None]:
    """Safely evaluate f(t) numerically on [0, t_max] for optional visualization."""
    if expr_t.has(sp.DiracDelta):
        return None, None, "Time-domain preview omitted because expression contains DiracDelta."

    try:
        fn = sp.lambdify(
            _T,
            expr_t,
            modules=[{"Heaviside": lambda x, _h0=1.0: np.where(x >= 0.0, 1.0, 0.0)}, "numpy"],
        )
        t_grid = np.linspace(0.0, t_max, num_points, dtype=np.float64)
        raw_y = fn(t_grid)
        y_arr = np.broadcast_to(np.asarray(raw_y), t_grid.shape)
        if np.iscomplexobj(y_arr):
            if float(np.max(np.abs(np.imag(y_arr)))) > 1e-6:
                return None, None, "Time-domain preview omitted because evaluation is complex-valued."
            y_arr = np.real(y_arr)
        y_float = np.asarray(y_arr, dtype=np.float64)
        if not bool(np.all(np.isfinite(y_float))) or float(np.max(np.abs(y_float))) > 1e6:
            return None, None, "Time-domain preview omitted due to unbounded values on [0, 5] s."
        return t_grid.tolist(), y_float.tolist(), None
    except Exception:
        return None, None, "Numerical preview unavailable for this symbolic expression."


def compute_laplace_transform(request: LaplaceRequest) -> LaplaceResponse:
    """Compute symbolic forward or inverse Laplace transform using SymPy."""
    if request.direction == "forward":
        expr_t = parse_symbolic_expr(
            request.expression,
            allowed_var=_T,
            extra_locals={
                "Heaviside": sp.Heaviside,
                "u": sp.Heaviside,
                "DiracDelta": sp.DiracDelta,
                "delta": sp.DiracDelta,
            },
        )
        try:
            transformed, abscissa, cond = sp.laplace_transform(
                expr_t,
                _T,
                _S,
                noconds=False,
            )
        except Exception as exc:
            raise InvalidParameterError(
                f"Failed to compute Laplace transform for '{request.expression}': {exc}"
            ) from exc

        if transformed.has(
            sp.LaplaceTransform,
            sp.InverseLaplaceTransform,
            sp.Integral,
            sp.meijerg,
            sp.nan,
            sp.zoo,
        ):
            raise InvalidParameterError(
                f"Unsupported or non-closed-form Laplace transform for '{request.expression}'."
            )

        simplified = sp.simplify(transformed)
        roc_abscissa: float | None = None
        roc_description: str | None = None
        if abscissa == -sp.oo and cond == True:  # noqa: E712
            roc_description = "All s ∈ ℂ (entire s-plane)"
        elif getattr(abscissa, "is_real", False) and abscissa.is_finite:
            roc_abscissa = float(abscissa.evalf())
            if abs(roc_abscissa) < 1e-12:
                roc_abscissa = 0.0
            roc_description = f"Re(s) > {roc_abscissa:g}"
        elif cond != True:  # noqa: E712
            roc_description = str(cond)

        is_rational, poles, zeros = extract_rational_poles_zeros(simplified, _S)

        steps = [
            f"Unilateral definition: F(s) = ∫₀⁻^∞ ({expr_t})·e^(−st) dt",
        ]
        terms = sp.Add.make_args(expr_t)
        if len(terms) > 1:
            steps.append(
                "Apply linearity across terms: "
                + " + ".join(f"L{{{term}}}" for term in terms)
            )
        steps.append(f"Symbolic evaluation: F(s) = {simplified}")
        if roc_description:
            steps.append(f"Region of Convergence (ROC): {roc_description}")

        notes: list[str] = ["Exact symbolic transform computed by SymPy."]
        if not is_rational:
            notes.append(
                "F(s) is non-rational (contains transcendental terms), so s-plane pole-zero extraction is omitted."
            )

        t_prev, y_prev, preview_note = _evaluate_time_preview(expr_t)
        if preview_note:
            notes.append(preview_note)

        return LaplaceResponse(
            direction="forward",
            input_expression=str(expr_t),
            input_latex=sp.latex(expr_t),
            symbolic_result=str(simplified),
            result_latex=sp.latex(simplified),
            roc_description=roc_description,
            roc_abscissa=roc_abscissa,
            is_rational=is_rational,
            poles=poles,
            zeros=zeros,
            derivation_steps=steps,
            numerical_preview_t=t_prev,
            numerical_preview_y=y_prev,
            notes=notes,
        )

    # Inverse Laplace: direction == "inverse"
    expr_s = parse_symbolic_expr(
        request.expression,
        allowed_var=_S,
    )
    try:
        expr_t = sp.inverse_laplace_transform(expr_s, _S, _T)
    except Exception as exc:
        raise InvalidParameterError(
            f"Failed to compute inverse Laplace transform for '{request.expression}': {exc}"
        ) from exc

    if expr_t.has(
        sp.InverseLaplaceTransform,
        sp.LaplaceTransform,
        sp.Integral,
        sp.meijerg,
        sp.nan,
        sp.zoo,
    ):
        raise InvalidParameterError(
            f"Unsupported or non-closed-form inverse Laplace transform for '{request.expression}'."
        )

    simplified_t = sp.simplify(expr_t)
    is_rational, poles, zeros = extract_rational_poles_zeros(expr_s, _S)

    roc_abscissa = None
    roc_description = None
    if is_rational:
        if poles:
            roc_abscissa = max(p.re for p in poles)
            if abs(roc_abscissa) < 1e-12:
                roc_abscissa = 0.0
            roc_description = f"Re(s) > {roc_abscissa:g} (causal right-sided inverse)"
        else:
            roc_description = "All s ∈ ℂ (entire s-plane)"

    steps = [
        f"Input spectrum: F(s) = {expr_s}",
    ]
    if is_rational:
        try:
            pfe = sp.apart(sp.cancel(expr_s), _S)
            steps.append(f"Partial fraction decomposition: F(s) = {pfe}")
        except Exception:
            pass
    steps.append(f"Inverse unilateral evaluation (t ≥ 0): f(t) = {simplified_t}")
    if roc_description:
        steps.append(f"Causal ROC: {roc_description}")

    notes = [
        "Exact symbolic inverse computed by SymPy assuming causal support t ≥ 0 (Heaviside(t))."
    ]
    t_prev, y_prev, preview_note = _evaluate_time_preview(simplified_t)
    if preview_note:
        notes.append(preview_note)

    return LaplaceResponse(
        direction="inverse",
        input_expression=str(expr_s),
        input_latex=sp.latex(expr_s),
        symbolic_result=str(simplified_t),
        result_latex=sp.latex(simplified_t),
        roc_description=roc_description,
        roc_abscissa=roc_abscissa,
        is_rational=is_rational,
        poles=poles,
        zeros=zeros,
        derivation_steps=steps,
        numerical_preview_t=t_prev,
        numerical_preview_y=y_prev,
        notes=notes,
    )
