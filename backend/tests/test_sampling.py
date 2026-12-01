"""Analytical tests for Nyquist-Shannon sampling, aliasing, and reconstruction."""

from fastapi.testclient import TestClient
import numpy as np

from app.dsp.sampling import analyze_sampling
from app.models.schemas import SamplingRequest


def test_oversampled_sinc_reconstruction() -> None:
    res = analyze_sampling(
        SamplingRequest(
            signal_frequency_hz=4.0,
            sampling_rate_hz=40.0,
            duration_s=1.0,
            reconstruction="sinc",
        )
    )
    assert res.is_aliased is False
    assert res.apparent_frequency_hz == 4.0
    assert res.phase_inverted is False
    # Check interior samples away from finite window boundary match tightly
    orig = np.asarray(res.original_continuous)
    rec = np.asarray(res.reconstructed_continuous)
    interior_err = np.sqrt(np.mean((orig[200:-200] - rec[200:-200]) ** 2))
    assert interior_err < 0.05


def test_aliasing_folding_frequency_and_sample_equivalence() -> None:
    # f0 = 45 Hz sampled at fs = 60 Hz folds to 45 - 60 = -15 Hz (15 Hz inverted)
    res = analyze_sampling(
        SamplingRequest(
            signal_frequency_hz=45.0,
            sampling_rate_hz=60.0,
            duration_s=0.5,
            reconstruction="sinc",
        )
    )
    assert res.is_aliased is True
    assert res.nyquist_frequency_hz == 30.0
    assert res.apparent_frequency_hz == 15.0
    assert res.phase_inverted is True

    # Verify aliased continuous sinusoid passes identically through every discrete sample
    t_d = np.asarray(res.discrete_time_s)
    x_d = np.asarray(res.discrete_values)
    alias_at_td = np.sin(2.0 * np.pi * (-15.0) * t_d)
    assert np.max(np.abs(x_d - alias_at_td)) < 1e-12


def test_sampling_api_and_zoh(client: TestClient) -> None:
    res = client.post(
        "/api/systems/sampling",
        json={
            "signal_frequency_hz": 10.0,
            "sampling_rate_hz": 50.0,
            "duration_s": 0.4,
            "reconstruction": "zoh",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["is_aliased"] is False
    assert data["reconstruction_method"] == "zoh"
    assert len(data["spectrum_freqs_hz"]) > 0
