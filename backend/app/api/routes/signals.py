"""Signal generation and signal operations API routes (Phase 2)."""

from fastapi import APIRouter

from app.dsp.signal_generator import generate_signal
from app.dsp.signal_operations import apply_signal_operation
from app.models.schemas import (
    SignalGenerateRequest,
    SignalGenerateResponse,
    SignalOperationRequest,
    SignalOperationResponse,
)

router = APIRouter(prefix="/api/signals", tags=["signals"])


@router.get("/status")
async def signals_status() -> dict[str, object]:
    """Report implementation status for Signal Generator and Signal Operations."""
    return {
        "module": "signals",
        "implemented": True,
        "implemented_phase": 2,
        "endpoints": [
            "POST /api/signals/generate",
            "POST /api/signals/operate",
        ],
    }


@router.post("/generate", response_model=SignalGenerateResponse)
async def generate_signal_route(
    payload: SignalGenerateRequest,
) -> SignalGenerateResponse:
    """Synthesize a multi-component continuous-reference and discrete-time signal."""
    return generate_signal(payload)


@router.post("/operate", response_model=SignalOperationResponse)
async def operate_signal_route(
    payload: SignalOperationRequest,
) -> SignalOperationResponse:
    """Apply an analytical time-domain or amplitude-domain signal operation."""
    return apply_signal_operation(payload)
