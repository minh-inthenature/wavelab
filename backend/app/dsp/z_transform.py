"""Discrete-time Z-Transform, pole-zero, ROC, and inverse Z-transform engine.

Mathematical foundation
-----------------------
Bilateral / Unilateral Z-Transform:
    X(z) = sum_{n=-inf}^{inf} x[n] * z^{-n}

Forward sequences supported:
- Unit impulse:   A * delta[n - n_0]      -> X(z) = A * z^{-n_0}
- Unit step:      A * u[n - n_0]          -> X(z) = A * z^{1 - n_0} / (z - 1), |z| > 1
- Exponential:    A * n^p * a^n * u[n]    -> p=0: A*z/(z-a); p=1: A*a*z/(z-a)^2, |z| > |a|
- Finite sequence: sum x[n] * z^{-n}

Inverse Z-Transform (causal right-sided rational X(z)):
- Numerically computes exact causal impulse sequence via scipy.signal.lfilter
  after converting rational X(z) into z^{-1} polynomial form.
- Symbolically decomposes X(z)/z via partial fractions (distinct/repeated real
  poles, 1/z^k delays, and complex-conjugate quadratic poles) and numerically
  cross-verifies symbolic x[n] against lfilter before returning symbolic_result.

Assumptions and limitations
---------------------------
- Inverse mode requires proper rational X(z) (deg(num) <= deg(den)) under causal
  ROC |z| > max|p_i|. Improper or irrational X(z) expressions are rejected.
- ROC and pole-zero sets are derived strictly from exact rational factors;
  unsupported higher-order repeated complex factors omit symbolic_result while
  still returning verified numerical x[n], poles, zeros, and ROC.
"""

from __future__ import annotations

import math

import numpy as np
from scipy import signal as sp_signal
import sympy as sp

from app.core.exceptions import InvalidParameterError
from app.dsp._symbolic_utils import extract_rational_poles_zeros, parse_symbolic_expr
from app.models.schemas import ZTransformRequest, ZTransformResponse

_Z = sp.Symbol("z")
_N = sp.Symbol("n", integer=True)


def _to_exact_rational(value: float) -> sp.Expr:
    rounded = round(value)
    if abs(value - rounded) < 1e-12:
        return sp.Integer(rounded)
    return sp.nsimplify(sp.Float(value), rational=True, tolerance=1e-9)


def _rationalize_expr_floats(expr: sp.Expr) -> sp.Expr:
    return expr.replace(
        lambda node: isinstance(node, sp.Float),
        lambda node: sp.nsimplify(node, rational=True, tolerance=1e-9),
    )


def _format_num(val: float) -> str:
    if abs(val) < 1e-12:
        return "0"
    rounded = round(val)
    if abs(val - rounded) < 1e-9:
        return str(int(rounded))
    return f"{val:.4g}"


def _forward_z_transform(request: ZTransformRequest) -> ZTransformResponse:
    seq_n = list(range(request.preview_length))
    amp_sym = _to_exact_rational(request.amplitude)
    amp = float(request.amplitude)

    if request.sequence_type == "unit_impulse":
        n0 = request.delay_n0
        x_z = amp_sym * (_Z ** (-n0)) if n0 > 0 else amp_sym
        seq_vals = [amp if n == n0 else 0.0 for n in seq_n]
        roc_type = "all" if n0 == 0 else "all_except_zero"
        roc_inner = None if n0 == 0 else 0.0
        roc_desc = "All z ∈ ℂ" if n0 == 0 else "|z| > 0"
        desc = f"{_format_num(amp)}·δ[n{f' - {n0}' if n0 > 0 else ''}]"
        steps = [
            f"Input sequence: x[n] = {desc}",
            f"Apply Z-transform sum Σ x[n]·z^(−n): X(z) = {sp.cancel(x_z)}",
            f"Region of Convergence: {roc_desc}",
        ]
        bibo = True

    elif request.sequence_type == "unit_step":
        n0 = request.delay_n0
        x_z = sp.cancel(amp_sym * (_Z ** (1 - n0)) / (_Z - 1))
        seq_vals = [amp if n >= n0 else 0.0 for n in seq_n]
        roc_type = "exterior"
        roc_inner = 1.0
        roc_desc = "|z| > 1"
        desc = f"{_format_num(amp)}·u[n{f' - {n0}' if n0 > 0 else ''}]"
        steps = [
            f"Input sequence: x[n] = {desc}",
            f"Geometric series Σ_{{n={n0}}}^∞ z^(−n) converges for |z| > 1",
            f"Closed-form rational X(z) = {x_z}",
        ]
        bibo = False

    elif request.sequence_type == "exponential":
        a = float(request.base_a)
        if abs(a) < 1e-12:
            raise InvalidParameterError(
                "Exponential base 'a' must be non-zero (use Unit Impulse for δ[n])."
            )
        a_sym = _to_exact_rational(a)
        if request.n_power == 0:
            x_z = sp.cancel(amp_sym * _Z / (_Z - a_sym))
            seq_vals = [amp * (a ** n) for n in seq_n]
            desc = f"{_format_num(amp)}·({_format_num(a)})^n·u[n]"
        else:
            x_z = sp.cancel(amp_sym * a_sym * _Z / ((_Z - a_sym) ** 2))
            seq_vals = [amp * n * (a ** n) for n in seq_n]
            desc = f"{_format_num(amp)}·n·({_format_num(a)})^n·u[n]"

        roc_type = "exterior"
        roc_inner = abs(a)
        roc_desc = f"|z| > {roc_inner:g}"
        bibo = roc_inner < 1.0
        steps = [
            f"Input sequence: x[n] = {desc}",
            f"Power series converges when |{a:g}·z⁻¹| < 1 ⇒ |z| > {roc_inner:g}",
            f"Closed-form rational X(z) = {x_z}",
            f"BIBO Stability (unit circle |z|=1 inside ROC): {'Stable' if bibo else 'Unstable'}",
        ]

    else:  # finite_sequence
        vals = request.finite_values
        if not vals:
            raise InvalidParameterError("Finite sequence must contain at least 1 value.")
        arr = np.asarray(vals, dtype=np.float64)
        if not bool(np.all(np.isfinite(arr))):
            raise InvalidParameterError("Finite sequence values must be finite numbers.")

        seq_n = [request.n_start + idx for idx in range(len(vals))]
        seq_vals = [float(v) for v in vals]

        terms = [
            _to_exact_rational(v) * (_Z ** (-n))
            for n, v in zip(seq_n, seq_vals)
            if abs(v) > 1e-12
        ]
        x_z = sp.cancel(sum(terms, sp.Integer(0)))

        has_pos_n = any(n > 0 and abs(v) > 1e-12 for n, v in zip(seq_n, seq_vals))
        has_neg_n = any(n < 0 and abs(v) > 1e-12 for n, v in zip(seq_n, seq_vals))
        if has_pos_n and has_neg_n:
            roc_type = "finite_nonzero"
            roc_inner = 0.0
            roc_desc = "0 < |z| < ∞"
        elif has_pos_n:
            roc_type = "all_except_zero"
            roc_inner = 0.0
            roc_desc = "|z| > 0"
        elif has_neg_n:
            roc_type = "unknown"
            roc_inner = None
            roc_desc = "|z| < ∞ (entire finite plane)"
        else:
            roc_type = "all"
            roc_inner = None
            roc_desc = "All z ∈ ℂ"

        bibo = True
        desc = f"Finite sequence n ∈ [{seq_n[0]}, {seq_n[-1]}]"
        steps = [
            f"Input sequence length {len(vals)} starting at n = {request.n_start}",
            f"Direct polynomial sum: X(z) = {x_z}",
            f"Region of Convergence: {roc_desc}",
        ]

    _is_rat, poles, zeros = extract_rational_poles_zeros(x_z, _Z)

    return ZTransformResponse(
        mode="forward",
        input_description=desc,
        symbolic_result=str(x_z),
        result_latex=sp.latex(x_z),
        roc_description=roc_desc,
        roc_type=roc_type,
        roc_inner_radius=roc_inner,
        is_bibo_stable=bibo,
        sequence_n=seq_n,
        sequence_values=seq_vals,
        poles=poles,
        zeros=zeros,
        derivation_steps=steps,
        notes=["Exact symbolic Z-transform, poles, zeros, and ROC."],
    )


def _binomial_str(m: int) -> str:
    if m == 1:
        return ""
    if m == 2:
        return "n·"
    return f"C(n, {m - 1})·"


def _derive_causal_symbolic_inverse(
    expr_z: sp.Expr,
    expected_vals: np.ndarray,
) -> tuple[str | None, str | None, str | None]:
    """Symbolically invert causal proper rational X(z) via partial fractions of X(z)/z."""
    try:
        expanded = sp.apart(sp.cancel(expr_z / _Z), _Z, full=False)
        terms = sp.Add.make_args(expanded)

        symbolic_total = sp.Integer(0)
        text_parts: list[str] = []

        def eval_term_at_n(n_arr: np.ndarray) -> np.ndarray:
            return np.zeros_like(n_arr, dtype=np.float64)

        eval_fn = eval_term_at_n

        for term in terms:
            num_t, den_t = sp.fraction(sp.cancel(term))
            p_num = sp.Poly(num_t, _Z)
            p_den = sp.Poly(den_t, _Z)

            if p_den.degree() == 0:
                return None, None, None

            # Check if denominator is c * (a*z + b)^m
            factors = sp.factor_list(den_t, _Z)
            coeff_lead = factors[0]
            factor_pairs = factors[1]

            if len(factor_pairs) != 1:
                return None, None, None

            base_poly, mult = factor_pairs[0]
            p_base = sp.Poly(base_poly, _Z)
            deg_base = p_base.degree()

            if deg_base == 1 and p_num.degree() == 0:
                a_c, b_c = p_base.all_coeffs()
                pole = sp.simplify(-b_c / a_c)
                c_eff = sp.simplify(num_t / (coeff_lead * (a_c ** mult)))

                if pole == 0:
                    # c_eff / z^mult -> c_eff * delta[n - (mult - 1)]
                    delay = mult - 1
                    c_float = float(c_eff.evalf())
                    prev_fn = eval_fn

                    def next_fn(
                        n_arr: np.ndarray,
                        prev=prev_fn,
                        d=delay,
                        cf=c_float,
                    ) -> np.ndarray:
                        return prev(n_arr) + np.where(n_arr == d, cf, 0.0)

                    eval_fn = next_fn
                    if delay == 0:
                        text_parts.append(f"{_format_num(c_float)}·δ[n]")
                        symbolic_total += c_eff * sp.KroneckerDelta(_N, 0)
                    else:
                        text_parts.append(f"{_format_num(c_float)}·δ[n - {delay}]")
                        symbolic_total += c_eff * sp.KroneckerDelta(_N, delay)
                else:
                    # c_eff / (z - p)^m -> c_eff * C(n, m-1) * p^(n - m + 1) * u[n - (m-1)]
                    c_float = float(c_eff.evalf())
                    p_float = float(pole.evalf())
                    shift = mult - 1
                    prev_fn = eval_fn

                    def next_fn(
                        n_arr: np.ndarray,
                        prev=prev_fn,
                        cf=c_float,
                        pf=p_float,
                        m=mult,
                        sh=shift,
                    ) -> np.ndarray:
                        out = np.zeros_like(n_arr, dtype=np.float64)
                        mask = n_arr >= sh
                        for idx in np.where(mask)[0]:
                            nv = int(n_arr[idx])
                            out[idx] = cf * math.comb(nv, m - 1) * (pf ** (nv - sh))
                        return prev(n_arr) + out

                    eval_fn = next_fn
                    u_str = "u[n]" if shift == 0 else f"u[n - {shift}]"
                    p_str = f"({_format_num(p_float)})" if p_float < 0 else _format_num(p_float)
                    exp_str = "n" if shift == 0 else f"(n - {shift})"
                    text_parts.append(
                        f"{_format_num(c_float)}·{_binomial_str(mult)}{p_str}^{exp_str}·{u_str}"
                    )
                    if mult == 1:
                        symbolic_total += c_eff * (pole ** _N) * sp.Heaviside(_N, 1)
                    else:
                        symbolic_total += (
                            c_eff
                            * sp.binomial(_N, mult - 1)
                            * (pole ** (_N - shift))
                            * sp.Heaviside(_N - shift, 1)
                        )

            elif deg_base == 2 and mult == 1 and p_num.degree() <= 1:
                # Irreducible quadratic factor: (B*z + C) / (a*z^2 + b*z + d)
                a2, b2, d2 = [float(x.evalf()) for x in p_base.all_coeffs()]
                lead_f = float(coeff_lead.evalf()) * a2
                beta = b2 / a2
                gamma = d2 / a2
                disc = beta * beta - 4.0 * gamma
                if disc >= 0 or gamma <= 0:
                    return None, None, None

                num_coeffs = [float(x.evalf()) for x in p_num.all_coeffs()]
                B_val = (num_coeffs[0] if len(num_coeffs) == 2 else 0.0) / lead_f
                C_val = (num_coeffs[-1]) / lead_f

                r = math.sqrt(gamma)
                cos_th = max(-1.0, min(1.0, -beta / (2.0 * r)))
                theta = math.acos(cos_th)
                p1 = complex(-beta / 2.0, r * math.sin(theta))
                residue = (B_val * p1 + C_val) / (p1 - p1.conjugate())
                amp_cos = 2.0 * abs(residue)
                phi = math.atan2(residue.imag, residue.real)

                prev_fn = eval_fn

                def next_fn(
                    n_arr: np.ndarray,
                    prev=prev_fn,
                    ac=amp_cos,
                    rv=r,
                    th=theta,
                    ph=phi,
                ) -> np.ndarray:
                    vals = ac * (rv ** n_arr) * np.cos(th * n_arr + ph)
                    return prev(n_arr) + vals

                eval_fn = next_fn
                phi_str = "" if abs(phi) < 1e-6 else (f" + {phi:.4g}" if phi > 0 else f" - {abs(phi):.4g}")
                text_parts.append(
                    f"{amp_cos:.4g}·({r:.4g})^n·cos({theta:.4g}·n{phi_str})·u[n]"
                )
                symbolic_total += (
                    sp.Float(amp_cos, 6)
                    * (sp.Float(r, 6) ** _N)
                    * sp.cos(sp.Float(theta, 6) * _N + sp.Float(phi, 6))
                    * sp.Heaviside(_N, 1)
                )
            else:
                return None, None, None

        n_test = np.arange(expected_vals.size, dtype=np.int64)
        sym_vals = eval_fn(n_test)
        if float(np.max(np.abs(sym_vals - expected_vals))) >= 1e-7:
            return None, None, "Partial fraction symbolic check exceeded numerical tolerance."

        human_expr = " + ".join(text_parts).replace("+ -", "- ")
        return human_expr, sp.latex(symbolic_total), None
    except Exception:
        return None, None, None


def _inverse_z_transform(request: ZTransformRequest) -> ZTransformResponse:
    if not request.expression or not request.expression.strip():
        raise InvalidParameterError("Provide a rational Z-domain expression X(z) for inverse mode.")

    raw_expr = parse_symbolic_expr(request.expression, allowed_var=_Z)
    expr_z = _rationalize_expr_floats(raw_expr)
    cancelled = sp.cancel(expr_z)
    num, den = sp.fraction(cancelled)
    if not num.is_polynomial(_Z) or not den.is_polynomial(_Z):
        raise InvalidParameterError(
            "Inverse Z-transform requires a rational function X(z) = N(z)/D(z)."
        )

    p_num = sp.Poly(num, _Z)
    p_den = sp.Poly(den, _Z)
    if p_num.degree() > p_den.degree():
        raise InvalidParameterError(
            "Improper rational X(z) (numerator degree > denominator degree) is non-causal "
            "and contains positive powers of z."
        )

    deg_den = p_den.degree()
    num_coeffs = [float(c.evalf()) for c in p_num.all_coeffs()]
    den_coeffs = [float(c.evalf()) for c in p_den.all_coeffs()]
    if abs(den_coeffs[0]) < 1e-14:
        raise InvalidParameterError("Denominator leading coefficient cannot be zero.")

    # Convert to descending powers of z^{-1} by dividing top & bottom by z^deg_den
    b_desc = np.asarray(([0.0] * (deg_den + 1 - len(num_coeffs))) + num_coeffs, dtype=np.float64)
    a_desc = np.asarray(den_coeffs, dtype=np.float64)

    delta = np.zeros(request.preview_length, dtype=np.float64)
    delta[0] = 1.0
    seq_vals = sp_signal.lfilter(b_desc, a_desc, delta)
    seq_n = list(range(request.preview_length))

    _is_rat, poles, zeros = extract_rational_poles_zeros(cancelled, _Z)
    if not poles:
        roc_type = "all"
        roc_inner = None
        roc_desc = "All z ∈ ℂ"
        bibo = True
    else:
        max_mag = max(p.magnitude for p in poles)
        if max_mag < 1e-9:
            roc_type = "all_except_zero"
            roc_inner = 0.0
            roc_desc = "|z| > 0"
            bibo = True
        else:
            roc_type = "exterior"
            roc_inner = max_mag
            roc_desc = f"|z| > {max_mag:g} (causal)"
            bibo = max_mag < 1.0

    symbolic_str, latex_str, sym_note = _derive_causal_symbolic_inverse(cancelled, seq_vals)

    steps = [
        f"Simplified rational X(z) = {cancelled}",
        f"Computed exact causal sequence x[0..{request.preview_length - 1}] via difference equation / lfilter.",
    ]
    if symbolic_str:
        steps.append(f"Partial-fraction inverse (verified against numerical sequence): x[n] = {symbolic_str}")
    if roc_desc:
        steps.append(f"Causal ROC: {roc_desc}")

    notes = ["Causal right-sided inverse assumed (x[n] = 0 for n < 0)."]
    if symbolic_str is None:
        notes.append(
            sym_note
            or "Symbolic closed-form omitted for this higher-order factor; exact numerical sequence, poles, zeros, and ROC are shown."
        )

    return ZTransformResponse(
        mode="inverse",
        input_description=f"X(z) = {cancelled}",
        symbolic_result=symbolic_str,
        result_latex=latex_str,
        roc_description=roc_desc,
        roc_type=roc_type,
        roc_inner_radius=roc_inner,
        is_bibo_stable=bibo,
        sequence_n=seq_n,
        sequence_values=seq_vals.tolist(),
        poles=poles,
        zeros=zeros,
        derivation_steps=steps,
        notes=notes,
    )


def analyze_z_transform(request: ZTransformRequest) -> ZTransformResponse:
    """Dispatch forward or inverse Z-transform analysis."""
    if request.mode == "forward":
        return _forward_z_transform(request)
    return _inverse_z_transform(request)
