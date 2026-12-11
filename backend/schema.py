from typing import Literal
from pydantic import BaseModel, ConfigDict, Field

NUMERIC = ["Age", "Daily_Steps", "Workout_Hours", "Water_Intake_Liters", "Sleep_Hours"]
CATEGORICAL = ["Diet_Type", "Stress_Level"]


class CheckIn(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    Age: int = Field(ge=18, le=100)
    Daily_Steps: int = Field(ge=0, le=100_000)
    Workout_Hours: float = Field(ge=0, le=24)
    Water_Intake_Liters: float = Field(ge=0, le=20)
    Sleep_Hours: float = Field(ge=0, le=24)
    Diet_Type: Literal["Healthy", "Moderate", "Unhealthy"]
    Stress_Level: Literal["Low", "Medium", "High"]
