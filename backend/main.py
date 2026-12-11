import os
from contextlib import asynccontextmanager
from pathlib import Path

import joblib
import pandas as pd
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from backend.schema import CheckIn

ROOT = Path(__file__).resolve().parents[1]


class Comparison(BaseModel):
    baseline: CheckIn
    scenario: CheckIn


def create_app(model_path=None):
    artifact = model_path or Path(os.getenv("FITNESS_MODEL", ROOT / "artifacts/model.joblib"))

    @asynccontextmanager
    async def lifespan(app):
        app.state.bundle = joblib.load(artifact) if artifact.is_file() else None
        yield

    app = FastAPI(title="Fitness Habits API", lifespan=lifespan)
    origins = os.getenv("FITNESS_WEB_ORIGINS", "")
    if origins:
        app.add_middleware(CORSMiddleware,
                           allow_origins=[origin.strip() for origin in origins.split(",") if origin.strip()],
                           allow_methods=["GET", "POST"], allow_headers=["Content-Type"])

    @app.get("/api/model")
    def model_info(request: Request):
        bundle = request.app.state.bundle
        return {"available": bundle is not None, "report": bundle["report"] if bundle else None}

    @app.post("/api/compare")
    def compare(body: Comparison, request: Request):
        bundle = request.app.state.bundle
        if not bundle:
            raise HTTPException(503, "Train the model and restart the API to run the simulator.")
        inputs = [body.baseline.model_dump(), body.scenario.model_dump()]
        report = bundle["report"]
        ranges = report["training_ranges"]
        predictions = bundle["model"].predict(pd.DataFrame(inputs))
        results = [
            {"label": int(label),
             "outside_training_range": [
                 field for field, bounds in ranges.items() if not bounds["min"] <= values[field] <= bounds["max"]
             ]}
            for values, label in zip(inputs, predictions)
        ]
        return {"baseline": results[0], "scenario": results[1], "model_id": report["id"]}

    if (ROOT / "frontend/dist").is_dir():
        app.mount("/", StaticFiles(directory=ROOT / "frontend/dist", html=True), name="frontend")
    return app


app = create_app()
