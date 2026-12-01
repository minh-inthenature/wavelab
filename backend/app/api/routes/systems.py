"""Convolution, LTI system exploration, and sampling/aliasing API routes (Phase 3)."""

from fastapi import APIRouter

from app.dsp.convolution import compute_discrete_convolution
from app.dsp.filters import analyze_lti_system
from app.dsp.sampling import analyze_sampling
from app.models.schemas import (
    ConvolutionRequest,
    ConvolutionResponse,
    LTISystemRequest,
    LTISystemResponse,
    SamplingRequest,
    SamplingResponse,
)

router = APIRouter(prefix="/api/systems", tags=["systems"])


@router.get("/status")
async def systems_status() -> dict[str, object]:
    """Report implementation status for Convolution, LTI System, and Sampling endpoints."""
    return {
        "module": "systems",
        "implemented": True,
        "implemented_phase": 3,
        "endpoints": [
            "POST /api/systems/convolution",
            "POST /api/systems/lti",
            "POST /api/systems/sampling",
        ],
    }


@router.post("/convolution", response_model=ConvolutionResponse)
async def compute_convolution_route(
    payload: ConvolutionRequest,
) -> ConvolutionResponse:
    """Compute discrete-time convolution y[n] = x[n] * h[n] and step breakdown."""
    return compute_discrete_convolution(payload)


@router.post("/lti", response_model=LTISystemResponse)
async def analyze_lti_system_route(
    payload: LTISystemRequest,
) -> LTISystemResponse:
    """Characterize an LTI discrete-time system in time and frequency domains."""
    return analyze_lti_system(payload)


@router.post("/sampling", response_model=SamplingResponse)
async def analyze_sampling_route(
    payload: SamplingRequest,
) -> SamplingResponse:
    """Compute Nyquist sampling, aliasing frequency folding, and reconstruction."""
    return analyze_sampling(payload)
