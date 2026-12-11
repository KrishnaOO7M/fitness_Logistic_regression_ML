"""Generate fictional records for CI and for a setup without the original CSV."""

import argparse
from pathlib import Path

import numpy as np
import pandas as pd


def generate(path):
    rng = np.random.default_rng(12)
    ages = np.repeat(np.arange(18, 81), 72)
    n = len(ages)
    steps = rng.integers(2200, 15500, n)
    sleep = np.round(rng.uniform(4, 9.5, n), 1)
    workouts = np.round(rng.uniform(0, 3.5, n), 1)
    signal = (steps - 8500) / 3500 + (sleep - 6.8) + (workouts - 1.6) / 2 + rng.normal(0, 1.2, n)
    rows = pd.DataFrame({
        "Age": ages, "Daily_Steps": steps, "Sleep_Hours": sleep,
        "Workout_Hours": workouts, "Water_Intake_Liters": np.round(rng.uniform(1, 4, n), 1),
        "Diet_Type": rng.choice(["Healthy", "Moderate", "Unhealthy"], n),
        "Stress_Level": rng.choice(["Low", "Medium", "High"], n),
        "Fit_Status": (signal >= 0).astype(int),
    })
    path.parent.mkdir(parents=True, exist_ok=True)
    rows.to_csv(path, index=False)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    generate(parser.parse_args().output)
