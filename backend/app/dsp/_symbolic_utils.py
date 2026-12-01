"""Shared SymPy parsing and rational pole-zero extraction helpers."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import sympy as sp
from sympy.parsing.sympy_parser import (
    convert_xor,
    implicit_multiplication_application,
    parse_expr,
    standard_transformations,
)

from app.core.exceptions import InvalidParameterError
from app.models.schemas import ComplexPoint

FORBIDDEN_TOKENS = ("__", ";", "import", "lambda", "eval", "exec", "open", "os.", "sys.")

SAFE_SYMPY_GLOBALS: dict[str, Any] = {
    "__builtins__": {},
    "Integer": sp.Integer,
    "Float": sp.Float,
    "Rational": sp.Rational,
    "Symbol": sp.Symbol,
}

TRANSFORMATIONS = standard_transformations + (
    implicit_multiplication_application,
    convert_xor,
)


def parse_symbolic_expr(
    raw: str,
    allowed_var: sp.Symbol,
    extra_locals: dict[str, Any] | None = None,
) -> sp.Expr:
    """Safely parse a mathematical expression string into a SymPy expression."""
    cleaned = raw.strip()
    if not cleaned:
        raise InvalidParameterError("Mathematical expression cannot be empty.")
    if len(cleaned) > 200:
        raise InvalidParameterError("Mathematical expression cannot exceed 200 characters.")

    lowered = cleaned.lower()
    for token in FORBIDDEN_TOKENS:
        if token in lowered:
            raise InvalidParameterError(
                f"Disallowed token '{token}' in mathematical expression."
            )

    local_dict: dict[str, Any] = {
        allowed_var.name: allowed_var,
        "pi": sp.pi,
        "E": sp.E,
        "e": sp.E,
        "I": sp.I,
        "sin": sp.sin,
        "cos": sp.cos,
        "tan": sp.tan,
        "sinh": sp.sinh,
        "cosh": sp.cosh,
        "exp": sp.exp,
        "log": sp.log,
        "sqrt": sp.sqrt,
    }
    if extra_locals:
        local_dict.update(extra_locals)

    try:
        expr = parse_expr(
            cleaned,
            local_dict=local_dict,
            global_dict=SAFE_SYMPY_GLOBALS,
            transformations=TRANSFORMATIONS,
        )
    except Exception as exc:
        raise InvalidParameterError(
            f"Unable to parse expression '{cleaned}': {exc}"
        ) from exc

    if not isinstance(expr, sp.Basic):
        raise InvalidParameterError(f"Invalid expression '{cleaned}'.")

    sp_expr = sp.sympify(expr)
    extra_syms = sp_expr.free_symbols - {allowed_var}
    if extra_syms:
        names = ", ".join(sorted(sym.name for sym in extra_syms))
        raise InvalidParameterError(
            f"Unsupported symbol(s) {{{names}}} in expression '{cleaned}'. "
            f"Expected variable '{allowed_var.name}'."
        )

    return sp_expr


def _clean_float(val: float) -> float:
    return 0.0 if abs(val) < 1e-10 else float(val)


def group_complex_roots(roots: np.ndarray, tol: float = 1e-5) -> list[ComplexPoint]:
    """Group numerical polynomial roots within tolerance into ComplexPoint items."""
    clusters: list[tuple[complex, int]] = []
    for raw_root in roots:
        root = complex(raw_root)
        matched_idx: int | None = None
        for idx, (center, _count) in enumerate(clusters):
            if abs(root - center) <= tol:
                matched_idx = idx
                break
        if matched_idx is None:
            clusters.append((root, 1))
        else:
            prev_center, prev_count = clusters[matched_idx]
            new_count = prev_count + 1
            clusters[matched_idx] = (
                (prev_center * prev_count + root) / new_count,
                new_count,
            )

    points: list[ComplexPoint] = []
    for center, count in clusters:
        re = _clean_float(center.real)
        im = _clean_float(center.imag)
        mag = math.hypot(re, im)
        ang = 0.0 if mag < 1e-12 else math.atan2(im, re)
        points.append(
            ComplexPoint(
                re=re,
                im=im,
                magnitude=mag,
                angle_rad=ang,
                multiplicity=count,
            )
        )

    points.sort(key=lambda pt: (round(pt.re, 6), round(pt.im, 6)))
    return points


def extract_rational_poles_zeros(
    expr: sp.Expr,
    var: sp.Symbol,
) -> tuple[bool, list[ComplexPoint], list[ComplexPoint]]:
    """Extract complex poles and zeros if expr is a rational function of var."""
    cancelled = sp.cancel(expr)
    num, den = sp.fraction(cancelled)
    if not num.is_polynomial(var) or not den.is_polynomial(var):
        return False, [], []

    p_num = sp.Poly(num, var)
    p_den = sp.Poly(den, var)

    zeros_arr = (
        np.roots([complex(c.evalf()) for c in p_num.all_coeffs()])
        if p_num.degree() >= 1
        else np.array([], dtype=np.complex128)
    )
    poles_arr = (
        np.roots([complex(c.evalf()) for c in p_den.all_coeffs()])
        if p_den.degree() >= 1
        else np.array([], dtype=np.complex128)
    )
    return True, group_complex_roots(poles_arr), group_complex_roots(zeros_arr)
