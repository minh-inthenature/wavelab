"""Fourier, Laplace, and Z-Transform API routes (Phases 2-3)."""

from fastapi import APIRouter

from app.dsp.fourier import compute_fft
from app.dsp.laplace import compute_laplace_transform
from app.dsp.z_transform import analyze_z_transform
from app.models.schemas import (
    FFTRequest,
    FFTResponse,
    LaplaceRequest,
    LaplaceResponse,
    ZTransformRequest,
    ZTransformResponse,
)

router = APIRouter(prefix="/api/transforms", tags=["transforms"])


@router.get("/status")
async def transforms_status() -> dict[str, object]:
    """Report implementation status for Fourier, Laplace, and Z-transform endpoints."""
    return {
        "module": "transforms",
        "implemented": True,
        "implemented_endpoints": [
            "POST /api/transforms/fft",
            "POST /api/transforms/laplace",
            "POST /api/transforms/z-transform",
        ],
        "planned_endpoints": [],
    }


@router.post("/fft", response_model=FFTResponse)
async def compute_fft_route(payload: FFTRequest) -> FFTResponse:
    """Compute windowed DFT magnitude, phase, and dominant peaks via FFT."""
    return compute_fft(payload)


@router.post("/laplace", response_model=LaplaceResponse)
async def compute_laplace_route(payload: LaplaceRequest) -> LaplaceResponse:
    """Compute symbolic forward or inverse unilateral Laplace transform via SymPy."""
    return compute_laplace_transform(payload)


@router.post("/z-transform", response_model=ZTransformResponse)
async def compute_z_transform_route(
    payload: ZTransformRequest,
) -> ZTransformResponse:
    """Analyze discrete-time sequences and rational X(z) expressions via Z-transform."""
    return analyze_z_transform(payload)
