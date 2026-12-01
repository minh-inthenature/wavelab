"""Analytical tests for windowed DFT/FFT normalization, phase, and IFFT reconstruction."""

import math

from fastapi.testclient import TestClient
import numpy as np
import pytest

from app.dsp.fourier import compute_fft, reconstruct_from_rfft
from app.models.schemas import FFTRequest, SignalComponent, WindowFunction


@pytest.mark.parametrize(
    ("window", "tol"),
    [
        ("rectangular", 1e-9),
        ("hann", 1e-3),
        ("hamming", 5e-3),
        ("blackman", 1e-3),
    ],
)
def test_single_tone_frequency_and_amplitude_across_windows(
    window: WindowFunction,
    tol: float,
) -> None:
    res = compute_fft(
        FFTRequest(
            components=[SignalComponent(type="sine", amplitude=3.0, frequency_hz=12.0)],
            sampling_rate_hz=128.0,
            duration_s=1.0,
            window=window,
        )
    )
    assert len(res.dominant_peaks) >= 1
    top = res.dominant_peaks[0]
    assert top.frequency_hz == 12.0
    assert abs(top.magnitude_linear - 3.0) < tol


def test_two_tone_fft_identifies_both_peaks() -> None:
    res = compute_fft(
        FFTRequest(
            components=[
                SignalComponent(id="c1", type="sine", amplitude=2.0, frequency_hz=5.0),
                SignalComponent(id="c2", type="sine", amplitude=3.0, frequency_hz=10.0),
            ],
            sampling_rate_hz=200.0,
            duration_s=1.0,
            window="hann",
        )
    )
    peaks = res.dominant_peaks
    assert len(peaks) >= 2
    assert peaks[0].frequency_hz == 10.0
    assert abs(peaks[0].magnitude_linear - 3.0) < 1e-3
    assert peaks[1].frequency_hz == 5.0
    assert abs(peaks[1].magnitude_linear - 2.0) < 1e-3


def test_phase_accuracy_and_dc_removal() -> None:
    # cos(2*pi*8t + pi/4) has exact phase +pi/4 at bin k = 8
    res = compute_fft(
        FFTRequest(
            components=[
                SignalComponent(type="cosine", amplitude=2.0, frequency_hz=8.0, phase_rad=math.pi / 4.0)
            ],
            sampling_rate_hz=128.0,
            duration_s=1.0,
            window="rectangular",
        )
    )
    top = res.dominant_peaks[0]
    assert top.frequency_hz == 8.0
    assert abs(top.phase_rad - math.pi / 4.0) < 1e-9

    # DC offset removal test
    fs = 128.0
    t = np.arange(128) / fs
    samples = (2.5 + 1.0 * np.cos(2.0 * math.pi * 10.0 * t)).tolist()

    with_dc = compute_fft(
        FFTRequest(samples=samples, sampling_rate_hz=fs, window="rectangular", remove_dc=False)
    )
    assert abs(with_dc.magnitude_linear[0] - 2.5) < 1e-9

    no_dc = compute_fft(
        FFTRequest(samples=samples, sampling_rate_hz=fs, window="rectangular", remove_dc=True)
    )
    assert no_dc.magnitude_linear[0] < 1e-12


def test_ifft_reconstruction_and_parseval_identity() -> None:
    fs = 200.0
    n = 200
    t = np.arange(n, dtype=np.float64) / fs
    x = 2.0 * np.sin(2.0 * math.pi * 5.0 * t) + 1.25 * np.cos(2.0 * math.pi * 23.0 * t + 0.4)

    spectrum = np.fft.rfft(x)
    x_rec = reconstruct_from_rfft(spectrum, n)
    assert np.max(np.abs(x - x_rec)) < 1e-12

    # Parseval energy conservation for full DFT: sum(|x|^2) == (1/N) * sum(|X|^2)
    full_spectrum = np.fft.fft(x)
    time_energy = float(np.sum(np.abs(x) ** 2))
    freq_energy = float(np.sum(np.abs(full_spectrum) ** 2)) / float(n)
    assert math.isclose(time_energy, freq_energy, rel_tol=1e-10)


def test_zero_padding_and_api_routes(client: TestClient) -> None:
    res = client.post(
        "/api/transforms/fft",
        json={
            "components": [{"type": "sine", "amplitude": 1.0, "frequency_hz": 10.0}],
            "sampling_rate_hz": 200.0,
            "duration_s": 1.0,
            "window": "blackman",
            "fft_size": 512,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["metrics"]["sample_count"] == 200
    assert data["metrics"]["fft_size"] == 512
    assert data["metrics"]["zero_padded"] is True
    assert math.isclose(data["metrics"]["bin_spacing_hz"], 200.0 / 512.0, rel_tol=1e-12)
    assert math.isclose(data["metrics"]["true_resolution_hz"], 1.0, rel_tol=1e-12)
    assert len(data["theory_notes"]) == 3

    # Raw sample array support
    raw_ok = client.post(
        "/api/transforms/fft",
        json={"samples": [0.0, 1.0, 0.0, -1.0, 0.0, 1.0, 0.0, -1.0], "sampling_rate_hz": 8.0},
    )
    assert raw_ok.status_code == 200
    assert raw_ok.json()["dominant_peaks"][0]["frequency_hz"] == 2.0

    # Reject fft_size smaller than sample_count
    bad_nfft = client.post(
        "/api/transforms/fft",
        json={
            "components": [{"type": "sine"}],
            "sampling_rate_hz": 200.0,
            "duration_s": 1.0,
            "fft_size": 64,
        },
    )
    assert bad_nfft.status_code == 400

    # Reject too few raw samples
    too_short = client.post(
        "/api/transforms/fft",
        json={"samples": [1.0, 2.0], "sampling_rate_hz": 10.0},
    )
    assert too_short.status_code == 400
