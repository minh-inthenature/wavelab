"""Analytical and numerical cross-verification tests for Z-transform."""

import math

from fastapi.testclient import TestClient
import numpy as np
import pytest
import sympy as sp

from app.dsp.z_transform import analyze_z_transform
from app.models.schemas import ZTransformRequest


def test_forward_unit_impulse_and_unit_step() -> None:
    z = sp.Symbol("z")
    imp0 = analyze_z_transform(
        ZTransformRequest(mode="forward", sequence_type="unit_impulse", amplitude=2.5, delay_n0=0)
    )
    assert sp.simplify(sp.sympify(imp0.symbolic_result) - sp.Rational(5, 2)) == 0
    assert imp0.roc_type == "all"
    assert imp0.is_bibo_stable is True

    imp2 = analyze_z_transform(
        ZTransformRequest(mode="forward", sequence_type="unit_impulse", amplitude=1.0, delay_n0=2)
    )
    assert sp.simplify(sp.sympify(imp2.symbolic_result) - z ** (-2)) == 0
    assert imp2.roc_type == "all_except_zero"
    assert len(imp2.poles) == 1
    assert imp2.poles[0].multiplicity == 2

    step = analyze_z_transform(
        ZTransformRequest(mode="forward", sequence_type="unit_step", amplitude=1.0, delay_n0=0)
    )
    assert sp.simplify(sp.sympify(step.symbolic_result) - z / (z - 1)) == 0
    assert step.roc_inner_radius == 1.0
    assert step.is_bibo_stable is False


def test_forward_exponential_stability_and_finite_sequence() -> None:
    stable = analyze_z_transform(
        ZTransformRequest(mode="forward", sequence_type="exponential", amplitude=1.0, base_a=0.5)
    )
    assert stable.roc_inner_radius == 0.5
    assert stable.is_bibo_stable is True
    assert abs(stable.poles[0].re - 0.5) < 1e-9

    unstable = analyze_z_transform(
        ZTransformRequest(mode="forward", sequence_type="exponential", amplitude=1.0, base_a=1.5)
    )
    assert unstable.roc_inner_radius == 1.5
    assert unstable.is_bibo_stable is False

    finite = analyze_z_transform(
        ZTransformRequest(
            mode="forward",
            sequence_type="finite_sequence",
            finite_values=[1.0, -2.0, 3.0],
            n_start=-1,
        )
    )
    assert finite.sequence_n == [-1, 0, 1]
    assert finite.roc_type == "finite_nonzero"
    assert finite.is_bibo_stable is True


@pytest.mark.parametrize(
    ("expr_z", "expected_fn"),
    [
        ("z/(z - 0.5)", lambda n: 0.5 ** n),
        ("z/((z - 0.5)*(z - 0.25))", lambda n: 4.0 * (0.5 ** n - 0.25 ** n) if n >= 0 else 0.0),
        ("z/(z - 0.5)**2", lambda n: n * (0.5 ** (n - 1)) if n >= 1 else 0.0),
        ("1 + 2*z**(-1) - 3*z**(-2)", lambda n: {0: 1.0, 1: 2.0, 2: -3.0}.get(n, 0.0)),
        ("z**2/(z**2 - z + 0.5)", lambda n: (math.sqrt(0.5) ** n) * (math.cos(n * math.pi / 4.0) + math.sin(n * math.pi / 4.0))),
    ],
)
def test_inverse_z_transform_matches_exact_sequences(expr_z: str, expected_fn) -> None:
    res = analyze_z_transform(
        ZTransformRequest(mode="inverse", expression=expr_z, preview_length=16)
    )
    expected = np.array([expected_fn(n) for n in range(16)], dtype=np.float64)
    actual = np.asarray(res.sequence_values, dtype=np.float64)
    assert np.max(np.abs(actual - expected)) < 1e-9
    assert res.symbolic_result is not None


def test_z_transform_api_validation(client: TestClient) -> None:
    ok = client.post(
        "/api/transforms/z-transform",
        json={"mode": "inverse", "expression": "z/(z - 0.5)"},
    )
    assert ok.status_code == 200
    assert ok.json()["is_bibo_stable"] is True

    improper = client.post(
        "/api/transforms/z-transform",
        json={"mode": "inverse", "expression": "z**2/(z - 0.5)"},
    )
    assert improper.status_code == 400
    assert improper.json()["error"]["code"] == "INVALID_PARAMETER"

    irrational = client.post(
        "/api/transforms/z-transform",
        json={"mode": "inverse", "expression": "exp(z)"},
    )
    assert irrational.status_code == 400
