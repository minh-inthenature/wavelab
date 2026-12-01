"""Analytical tests for time-domain and amplitude-domain signal operations."""

import math

from fastapi.testclient import TestClient
import numpy as np

from app.dsp.signal_operations import apply_signal_operation
from app.models.schemas import SignalComponent, SignalOperationRequest


def test_binary_operations_exact() -> None:
    c1 = [SignalComponent(id="a", type="sine", amplitude=2.0, frequency_hz=3.0)]
    c2 = [SignalComponent(id="b", type="cosine", amplitude=1.5, frequency_hz=7.0)]

    for op in ("add", "subtract", "multiply"):
        res = apply_signal_operation(
            SignalOperationRequest(
                operation=op,
                primary_components=c1,
                secondary_components=c2,
                sampling_rate_hz=200.0,
                duration_s=1.0,
                t_start_s=0.0,
            )
        )
        t = np.asarray(res.discrete_time_s)
        x1 = 2.0 * np.sin(2.0 * math.pi * 3.0 * t)
        x2 = 1.5 * np.cos(2.0 * math.pi * 7.0 * t)
        expected = x1 + x2 if op == "add" else (x1 - x2 if op == "subtract" else x1 * x2)
        assert np.max(np.abs(np.asarray(res.result_discrete) - expected)) < 1e-12
        assert res.secondary_expression is not None


def test_time_shift_quarter_period_identities() -> None:
    # For f = 1 Hz, T = 1 s; sin(2*pi*(t - 0.25)) == -cos(2*pi*t)
    delayed = apply_signal_operation(
        SignalOperationRequest(
            operation="time_shift",
            primary_components=[SignalComponent(type="sine", amplitude=1.0, frequency_hz=1.0)],
            sampling_rate_hz=100.0,
            duration_s=2.0,
            t_start_s=-1.0,
            time_shift_s=0.25,
        )
    )
    t = np.asarray(delayed.discrete_time_s)
    assert np.max(np.abs(np.asarray(delayed.result_discrete) - (-np.cos(2.0 * math.pi * t)))) < 1e-12
    assert "x(t - 0.25)" in delayed.formula

    # Advance: sin(2*pi*(t + 0.25)) == +cos(2*pi*t)
    advanced = apply_signal_operation(
        SignalOperationRequest(
            operation="time_shift",
            primary_components=[SignalComponent(type="sine", amplitude=1.0, frequency_hz=1.0)],
            sampling_rate_hz=100.0,
            duration_s=2.0,
            t_start_s=-1.0,
            time_shift_s=-0.25,
        )
    )
    assert np.max(np.abs(np.asarray(advanced.result_discrete) - np.cos(2.0 * math.pi * t))) < 1e-12
    assert "x(t + 0.25)" in advanced.formula


def test_time_scale_and_time_reversal_and_amplitude_scale() -> None:
    # Time scale a = 2 doubles frequency: cos(2*pi*5*(2t)) == cos(2*pi*10t)
    scaled = apply_signal_operation(
        SignalOperationRequest(
            operation="time_scale",
            primary_components=[SignalComponent(type="cosine", amplitude=1.0, frequency_hz=5.0)],
            sampling_rate_hz=200.0,
            duration_s=1.0,
            t_start_s=-0.5,
            time_scale=2.0,
        )
    )
    t = np.asarray(scaled.discrete_time_s)
    assert np.max(np.abs(np.asarray(scaled.result_discrete) - np.cos(2.0 * math.pi * 10.0 * t))) < 1e-12

    # Time reversal: odd sin negates, even cos invariant
    rev_sin = apply_signal_operation(
        SignalOperationRequest(
            operation="time_reversal",
            primary_components=[SignalComponent(type="sine", amplitude=2.0, frequency_hz=3.0)],
            sampling_rate_hz=150.0,
            duration_s=1.0,
            t_start_s=-0.5,
        )
    )
    assert np.max(np.abs(np.asarray(rev_sin.result_discrete) + np.asarray(rev_sin.original_discrete))) < 1e-12

    rev_cos = apply_signal_operation(
        SignalOperationRequest(
            operation="time_reversal",
            primary_components=[SignalComponent(type="cosine", amplitude=2.0, frequency_hz=3.0)],
            sampling_rate_hz=150.0,
            duration_s=1.0,
            t_start_s=-0.5,
        )
    )
    assert np.max(np.abs(np.asarray(rev_cos.result_discrete) - np.asarray(rev_cos.original_discrete))) < 1e-12

    # Amplitude scaling by k = -2.5 scales values by -2.5 and energy by 6.25
    amp_scaled = apply_signal_operation(
        SignalOperationRequest(
            operation="amplitude_scale",
            primary_components=[SignalComponent(type="sine", amplitude=1.2, frequency_hz=4.0)],
            sampling_rate_hz=100.0,
            duration_s=1.0,
            t_start_s=0.0,
            amplitude_scale=-2.5,
        )
    )
    orig = np.asarray(amp_scaled.original_discrete)
    res = np.asarray(amp_scaled.result_discrete)
    assert np.max(np.abs(res - (-2.5 * orig))) < 1e-12
    assert math.isclose(
        amp_scaled.metrics.result_energy,
        6.25 * amp_scaled.metrics.original_energy,
        rel_tol=1e-9,
    )


def test_signal_operations_api_and_validation(client: TestClient) -> None:
    ok = client.post(
        "/api/signals/operate",
        json={
            "operation": "time_shift",
            "primary_components": [{"type": "sine", "amplitude": 1.0, "frequency_hz": 2.0}],
            "sampling_rate_hz": 100.0,
            "duration_s": 2.0,
            "t_start_s": -1.0,
            "time_shift_s": 0.25,
        },
    )
    assert ok.status_code == 200
    assert ok.json()["formula"] == "y(t) = x(t - 0.25)"

    # Non-positive time_scale -> 400
    bad_scale = client.post(
        "/api/signals/operate",
        json={
            "operation": "time_scale",
            "primary_components": [{"type": "sine"}],
            "time_scale": 0.0,
        },
    )
    assert bad_scale.status_code == 400
    assert bad_scale.json()["error"]["code"] == "INVALID_PARAMETER"

    # Binary op missing secondary -> 400
    missing_sec = client.post(
        "/api/signals/operate",
        json={
            "operation": "multiply",
            "primary_components": [{"type": "sine"}],
            "secondary_components": [],
        },
    )
    assert missing_sec.status_code == 400
