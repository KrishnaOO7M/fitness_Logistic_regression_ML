import pandas as pd
from sklearn.model_selection import StratifiedKFold, cross_val_score

from backend.schema import CATEGORICAL, NUMERIC

HABITS = [field for field in NUMERIC if field != "Age"]
FEATURES = HABITS + CATEGORICAL


def fit_cohorts(data, make_model):
    cohorts = {}
    for age, group in data.dropna(subset=["Age"]).groupby("Age"):
        if age != int(age):
            continue
        counts = group["Fit_Status"].value_counts()
        summary = {}
        for field in HABITS:
            values = group[field].dropna()
            if len(values) >= 5:
                summary[field] = {"median": round(float(values.median()), 2), "count": len(values)}
        record = {"count": len(group), "median": summary, "classifier": None}
        cohorts[int(age)] = record
        if len(group) < 30 or len(counts) != 2 or counts.min() < 8:
            continue
        x, y = group[FEATURES], group["Fit_Status"]
        model = make_model(HABITS, CATEGORICAL)
        folds = StratifiedKFold(n_splits=4, shuffle=True, random_state=42)
        accuracy = float(cross_val_score(model, x, y, cv=folds, scoring="accuracy").mean())
        baseline = float(counts.max() / len(group))
        record.update(accuracy=round(accuracy, 4), baseline=round(baseline, 4))
        if accuracy > baseline:
            record["classifier"] = model.fit(x, y)
    return cohorts


def compare_cohort(cohorts, inputs):
    age = inputs[0]["Age"]
    cohort = cohorts.get(age, {})
    model = cohort.get("classifier")
    labels = model.predict(pd.DataFrame(inputs)[FEATURES]) if model else [None, None]
    return {
        "age": age,
        "sample_size": cohort.get("count", 0),
        "benchmarks": cohort.get("median", {}),
        "accuracy": cohort.get("accuracy"),
        "baseline_accuracy": cohort.get("baseline"),
        "labels": [int(label) if label is not None else None for label in labels],
    }
