"""Symbolic and API tests for forward and inverse Laplace transforms."""

from fastapi.testclient import TestClient
import pytest
import sympy as sp

from app.dsp.laplace import compute_laplace_transform
from app.models.schemas import LaplaceRequest


@pytest.mark.parametrize(
    ("expr_str", "expected_s", "expected_roc_abscissa", "expected_pole_re"),
    [
        ("1", "1/s", 0.0, 0.0),
        ("t", "1/s**2", 0.0, 0.0),
        ("exp(-2*t)", "1/(s + 2)", -2.0, -2.0),
        ("sin(3*t)", "3/(s**2 + 9)", 0.0, 0.0),
        ("cos(5*t)", "s/(s**2 + 25)", 0.0, 0.0),
        ("t*exp(-3*t)", "1/(s + 3)**2", -3.0, -3.0),
    ],
)
def test_forward_laplace_analytical(
    expr_str: str,
    expected_s: str,
    expected_roc_abscissa: float,
    expected_pole_re: float,
) -> None:
    res = compute_laplace_transform(LaplaceRequest(expression=expr_str, direction="forward"))
    s = sp.Symbol("s")
    diff = sp.simplify(sp.sympify(res.symbolic_result) - sp.sympify(expected_s))
    assert diff == 0
    assert res.roc_abscissa == expected_roc_abscissa
    assert res.is_rational is True
    assert len(res.poles) >= 1
    assert any(abs(p.re - expected_pole_re) < 1e-6 for p in res.poles)
    assert res.numerical_preview_t is not None
    assert res.numerical_preview_y is not None


def test_forward_laplace_heaviside_nonrational() -> None:
    res = compute_laplace_transform(
        LaplaceRequest(expression="Heaviside(t - 2)", direction="forward")
    )
    s = sp.Symbol("s")
    assert sp.simplify(sp.sympify(res.symbolic_result) - sp.exp(-2 * s) / s) == 0
    assert res.is_rational is False
    assert res.poles == []
    assert res.zeros == []


@pytest.mark.parametrize(
    ("expr_s", "expected_t_at_1"),
    [
        ("1/(s + 2)", sp.exp(-2)),
        ("3/(s**2 + 9)", sp.sin(3)),
        ("s/(s**2 + 25)", sp.cos(5)),
        ("1/((s + 1)*(s + 2))", sp.exp(-1) - sp.exp(-2)),
    ],
)
def test_inverse_laplace_analytical(expr_s: str, expected_t_at_1: sp.Expr) -> None:
    res = compute_laplace_transform(LaplaceRequest(expression=expr_s, direction="inverse"))
    t = sp.Symbol("t", real=True)
    ft = sp.sympify(res.symbolic_result, locals={"t": t})
    val_at_1 = float(ft.subs(t, 1).evalf())
    assert abs(val_at_1 - float(expected_t_at_1.evalf())) < 1e-9
    assert res.is_rational is True
    assert res.numerical_preview_y is not None


@pytest.mark.parametrize(
    ("bad_expr", "direction"),
    [
        ("exp(t**2)", "forward"),
        ("tan(t)", "forward"),
        ("exp(-y)", "forward"),
        ("sin((", "forward"),
        ("exp(s**2)", "inverse"),
    ],
)
def test_laplace_rejects_unsupported_or_invalid_expressions(
    client: TestClient,
    bad_expr: str,
    direction: str,
) -> None:
    res = client.post(
        "/api/transforms/laplace",
        json={"expression": bad_expr, "direction": direction},
    )
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "INVALID_PARAMETER"
