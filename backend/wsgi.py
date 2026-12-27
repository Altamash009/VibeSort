"""Production WSGI entry point for the VibeSort API."""

from app import create_app

app = create_app()

__all__ = ["app"]
