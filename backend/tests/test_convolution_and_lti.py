"""Analytical tests for discrete-time convolution and LTI systems."""

import math

from fastapi.testclient import TestClient
import numpy as np

from app.dsp.convolution import compute_discrete_convolution
from app.dsp.filters import analyze_lti_system
from app.models.schemas import ConvolutionRequest, LTISystemRequest


def test_convolution_known_example_and_shifted_indices() -> None:
    # Example: x = [1, 2, 3] starting at n = -1 -> [-1, 0, 1]
    #          h = [2, 1]    starting at n = 1  -> [1, 2]
    # Output starts at n = 0 with values [2, 5, 8, 3]
    res = compute_discrete_convolution(
        ConvolutionRequest(
            x_values=[1.0, 2.0, 3.0],
            x_start=-1,
            h_values=[2.0, 1.0],
            h_start=1,
        )
    )
    assert res.y_n == [0, 1, 2, 3]
    assert np.allclose(res.y_values, [2.0, 5.0, 8.0, 3.0], atol=1e-12)
    assert len(res.steps) == 4
    for step in res.steps:
        assert math.isclose(sum(step.product), step.y_value, abs_tol=1e-12)


def test_lti_moving_average_and_lowpass_properties() -> None:
    ma = analyze_lti_system(
        LTISystemRequest(
            system_preset="moving_average",
            input_preset="unit_impulse",
            ma_order=5,
            input_length=16,
        )
    )
    assert ma.is_causal is True
    assert ma.is_bibo_stable is True
    assert math.isclose(ma.dc_gain, 1.0, rel_tol=1e-9)
    # Impulse invariance: output for unit impulse equals impulse response padded with zeros
    assert np.allclose(ma.y_values[:5], ma.h_values, atol=1e-12)
    assert np.allclose(ma.y_values[5:], 0.0, atol=1e-12)

    lp = analyze_lti_system(
        LTISystemRequest(
            system_preset="first_order_lowpass",
            input_preset="noisy_sine",
            lowpass_alpha=0.8,
        )
    )
    assert lp.is_bibo_stable is True
    assert math.isclose(lp.dc_gain, 1.0, rel_tol=1e-9)
    assert lp.mag_linear[0] > lp.mag_linear[-1]


def test_systems_api_routes(client: TestClient) -> None:
    conv = client.post(
        "/api/systems/convolution",
        json={"x_values": [1, 1, 1], "x_start": 0, "h_values": [1, 1, 1], "h_start": 0},
    )
    assert conv.status_code == 200
    assert conv.json()["y_values"] == [1.0, 2.0, 3.0, 2.0, 1.0]

    lti = client.post(
        "/api/systems/lti",
        json={"system_preset": "first_difference", "input_preset": "unit_step", "input_length": 16},
    )
    assert lti.status_code == 200
    assert math.isclose(lti.json()["dc_gain"], 0.0, abs_tol=1e-12)
