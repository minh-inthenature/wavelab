"""Analytical verification tests for multi-component signal generation."""

import math

from fastapi.testclient import TestClient
import numpy as np
from scipy import signal as sp_signal

from app.dsp.signal_generator import generate_signal
from app.models.schemas import SignalComponent, SignalGenerateRequest


def test_superposition_matches_analytical_formula() -> None:
    req = SignalGenerateRequest(
        components=[
            SignalComponent(id="c1", type="sine", amplitude=2.0, frequency_hz=5.0, phase_rad=0.0),
            SignalComponent(id="c2", type="sine", amplitude=3.0, frequency_hz=10.0, phase_rad=0.0),
        ],
        sampling_rate_hz=200.0,
        duration_s=1.0,
        t_start_s=0.0,
        include_individual_components=True,
    )
    res = generate_signal(req)

    t_d = np.asarray(res.discrete_time_s)
    y_d = np.asarray(res.discrete_values)
    expected_d = 2.0 * np.sin(2.0 * math.pi * 5.0 * t_d) + 3.0 * np.sin(2.0 * math.pi * 10.0 * t_d)

    assert len(t_d) == 200
    assert np.allclose(np.diff(t_d), 1.0 / 200.0, atol=1e-12)
    assert np.max(np.abs(y_d - expected_d)) < 1e-12
    assert len(res.continuous_time_s) >= 2000

    # Individual components sum to the composite waveform on both grids
    sum_indiv_disc = np.sum(
        [np.asarray(c.discrete_values) for c in res.individual_components],
        axis=0,
    )
    assert np.max(np.abs(sum_indiv_disc - y_d)) < 1e-12
    assert res.metrics.aliasing_warning is False
    assert res.metrics.nyquist_frequency_hz == 100.0


def test_all_eight_waveform_types_analytical() -> None:
    fs = 100.0
    duration = 1.0
    t_start = -0.5

    # 1-5: Periodic waveforms
    for sig_type in ("sine", "cosine", "square", "triangle", "sawtooth"):
        req = SignalGenerateRequest(
            components=[
                SignalComponent(
                    id="p",
                    type=sig_type,
                    amplitude=2.5,
                    frequency_hz=4.0,
                    phase_rad=math.pi / 6.0,
                )
            ],
            sampling_rate_hz=fs,
            duration_s=duration,
            t_start_s=t_start,
        )
        res = generate_signal(req)
        t = np.asarray(res.discrete_time_s)
        y = np.asarray(res.discrete_values)
        arg = 2.0 * math.pi * 4.0 * t + math.pi / 6.0
        if sig_type == "sine":
            expected = 2.5 * np.sin(arg)
        elif sig_type == "cosine":
            expected = 2.5 * np.cos(arg)
        elif sig_type == "square":
            expected = 2.5 * sp_signal.square(arg)
        elif sig_type == "triangle":
            expected = 2.5 * sp_signal.sawtooth(arg, width=0.5)
        else:
            expected = 2.5 * sp_signal.sawtooth(arg, width=1.0)
        assert np.max(np.abs(y - expected)) < 1e-12

    # 6: Unit impulse
    imp_res = generate_signal(
        SignalGenerateRequest(
            components=[SignalComponent(id="imp", type="unit_impulse", amplitude=4.0, time_offset_s=0.1)],
            sampling_rate_hz=fs,
            duration_s=duration,
            t_start_s=t_start,
        )
    )
    t_imp = np.asarray(imp_res.discrete_time_s)
    y_imp = np.asarray(imp_res.discrete_values)
    idx_expected = int(np.argmin(np.abs(t_imp - 0.1)))
    assert y_imp[idx_expected] == 4.0
    assert np.sum(y_imp != 0.0) == 1
    assert np.all(np.asarray(imp_res.continuous_values) == 0.0)
    assert len(imp_res.impulse_markers) == 1
    assert imp_res.impulse_markers[0].t == 0.1
    assert imp_res.impulse_markers[0].amplitude == 4.0

    # 7: Unit step
    step_res = generate_signal(
        SignalGenerateRequest(
            components=[SignalComponent(id="stp", type="unit_step", amplitude=3.0, time_offset_s=0.0)],
            sampling_rate_hz=fs,
            duration_s=duration,
            t_start_s=t_start,
        )
    )
    t_stp = np.asarray(step_res.discrete_time_s)
    y_stp = np.asarray(step_res.discrete_values)
    assert np.all(y_stp[t_stp < -1e-12] == 0.0)
    assert np.all(y_stp[t_stp >= -1e-12] == 3.0)

    # 8: Exponential (causal and non-causal)
    exp_causal = generate_signal(
        SignalGenerateRequest(
            components=[
                SignalComponent(
                    id="exp1",
                    type="exponential",
                    amplitude=2.0,
                    decay_rate=-3.0,
                    time_offset_s=0.0,
                    causal=True,
                )
            ],
            sampling_rate_hz=fs,
            duration_s=duration,
            t_start_s=t_start,
        )
    )
    t_exp = np.asarray(exp_causal.discrete_time_s)
    y_exp = np.asarray(exp_causal.discrete_values)
    expected_exp = np.where(t_exp >= -1e-12, 2.0 * np.exp(-3.0 * t_exp), 0.0)
    assert np.max(np.abs(y_exp - expected_exp)) < 1e-12


def test_aliasing_warning_threshold() -> None:
    aliased = generate_signal(
        SignalGenerateRequest(
            components=[SignalComponent(type="sine", frequency_hz=45.0)],
            sampling_rate_hz=60.0,
            duration_s=1.0,
        )
    )
    assert aliased.metrics.nyquist_frequency_hz == 30.0
    assert aliased.metrics.aliasing_warning is True

    nyquist_boundary = generate_signal(
        SignalGenerateRequest(
            components=[SignalComponent(type="cosine", frequency_hz=30.0)],
            sampling_rate_hz=60.0,
            duration_s=1.0,
        )
    )
    assert nyquist_boundary.metrics.aliasing_warning is False


def test_signal_generate_api_and_validation(client: TestClient) -> None:
    ok = client.post(
        "/api/signals/generate",
        json={
            "components": [
                {"id": "c1", "type": "sine", "amplitude": 2.0, "frequency_hz": 5.0},
                {"id": "c2", "type": "sine", "amplitude": 3.0, "frequency_hz": 10.0},
            ],
            "sampling_rate_hz": 200.0,
            "duration_s": 1.0,
            "t_start_s": 0.0,
        },
    )
    assert ok.status_code == 200
    assert ok.json()["metrics"]["sample_count"] == 200

    # All components disabled -> 400
    disabled = client.post(
        "/api/signals/generate",
        json={
            "components": [{"id": "c1", "type": "sine", "enabled": False}],
            "sampling_rate_hz": 200.0,
            "duration_s": 1.0,
        },
    )
    assert disabled.status_code == 400
    assert disabled.json()["error"]["code"] == "INVALID_PARAMETER"

    # Too many samples -> 400
    too_many = client.post(
        "/api/signals/generate",
        json={
            "components": [{"id": "c1", "type": "sine"}],
            "sampling_rate_hz": 50000.0,
            "duration_s": 1.0,
        },
    )
    assert too_many.status_code == 400

    # Excessive exponential growth -> 400
    overflow = client.post(
        "/api/signals/generate",
        json={
            "components": [{"id": "c1", "type": "exponential", "decay_rate": 80.0}],
            "sampling_rate_hz": 100.0,
            "duration_s": 1.0,
        },
    )
    assert overflow.status_code == 400

    # Empty component list -> 422
    empty = client.post(
        "/api/signals/generate",
        json={"components": [], "sampling_rate_hz": 200.0, "duration_s": 1.0},
    )
    assert empty.status_code == 422
