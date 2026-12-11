import argparse
import hashlib
import json
from pathlib import Path

import joblib
import pandas as pd
import sklearn
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold, cross_validate
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from backend.cohorts import fit_cohorts
from backend.schema import CATEGORICAL, NUMERIC


def pipeline(numeric, categorical):
    transform = ColumnTransformer([
        ("numeric", make_pipeline(SimpleImputer(strategy="median"), StandardScaler()), numeric),
        ("categorical", make_pipeline(SimpleImputer(strategy="most_frequent"),
                                      OneHotEncoder(handle_unknown="ignore")), categorical),
    ])
    return make_pipeline(transform, LogisticRegression(solver="newton-cg", max_iter=1000, random_state=42))


def train(csv_path, output, source):
    data = pd.read_csv(csv_path)
    y = data["Fit_Status"]
    if y.isna().any() or set(y.unique()) != {0, 1} or y.value_counts().min() < 5:
        raise ValueError("Fit_Status needs at least five records per class, encoded as 0 and 1.")
    if "User_ID" in data and data["User_ID"].duplicated().any():
        raise ValueError("Repeated User_ID values require grouped cross-validation.")
    variants = [
        ("Majority baseline", DummyClassifier(strategy="most_frequent"), NUMERIC + CATEGORICAL),
        ("Habits and age (served)", pipeline(NUMERIC, CATEGORICAL), NUMERIC + CATEGORICAL),
    ]
    if "Gender" in data:
        variants.append(("With gender", pipeline(NUMERIC, CATEGORICAL + ["Gender"]),
                         NUMERIC + CATEGORICAL + ["Gender"]))
    if "Health_Score" in data:
        variants.append(("With health score", pipeline(NUMERIC + ["Health_Score"], CATEGORICAL),
                         NUMERIC + ["Health_Score"] + CATEGORICAL))

    folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    metrics = {}
    for name, estimator, features in variants:
        scores = cross_validate(estimator, data[features], y, cv=folds,
                                scoring=["accuracy", "balanced_accuracy"], error_score="raise")
        metrics[name] = {
            metric: {"mean": round(scores["test_" + metric].mean(), 4),
                     "std": round(scores["test_" + metric].std(), 4)}
            for metric in ["accuracy", "balanced_accuracy"]
        }

    model = variants[1][1].fit(data[NUMERIC + CATEGORICAL], y)
    cohorts = fit_cohorts(data, pipeline)
    model_id = hashlib.sha256(csv_path.read_bytes() + Path(__file__).read_bytes()
                              + Path(__file__).with_name("cohorts.py").read_bytes()
                              + sklearn.__version__.encode() + source.encode()).hexdigest()[:12]
    report = {"id": model_id, "source": source, "rows": len(data), "folds": 5,
              "target": "Fit_Status", "features": NUMERIC + CATEGORICAL, "metrics": metrics,
              "training_ranges": {
                  field: {"min": float(data[field].min()), "max": float(data[field].max())}
                  for field in NUMERIC
              }}
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = output.with_suffix(output.suffix + ".tmp")
    joblib.dump({"model": model, "report": report, "cohorts": cohorts}, temporary)
    temporary.replace(output)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Evaluate and train the fitness classifier.")
    parser.add_argument("csv", type=Path)
    parser.add_argument("--output", type=Path, default=Path("artifacts/model.joblib"))
    parser.add_argument("--source", choices=["notebook-dataset", "synthetic"], default="notebook-dataset")
    args = parser.parse_args()
    train(args.csv, args.output, args.source)
