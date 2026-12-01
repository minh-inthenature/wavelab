"""Custom domain exceptions and structured FastAPI error handlers."""

from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse


class WaveLabError(Exception):
    """Base exception for structured WaveLab API errors."""

    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details or {}


class FeatureNotImplementedError(WaveLabError):
    """Raised when an endpoint belongs to a future implementation phase."""

    def __init__(self, feature: str, planned_phase: int) -> None:
        super().__init__(
            status_code=501,
            code="NOT_IMPLEMENTED",
            message=(
                f"{feature} is scheduled for Phase {planned_phase} and is not "
                "currently implemented."
            ),
            details={
                "feature": feature,
                "planned_phase": planned_phase,
            },
        )


class InvalidParameterError(WaveLabError):
    """Raised when a DSP or API parameter violates domain constraints."""

    def __init__(
        self,
        message: str,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(
            status_code=400,
            code="INVALID_PARAMETER",
            message=message,
            details=details,
        )


def register_exception_handlers(app: FastAPI) -> None:
    """Attach structured exception handlers to the FastAPI application."""

    @app.exception_handler(WaveLabError)
    async def wavelab_error_handler(
        _request: Request,
        exc: WaveLabError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "code": exc.code,
                    "message": exc.message,
                    "details": exc.details,
                }
            },
        )
