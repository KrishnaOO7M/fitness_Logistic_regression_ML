# Fitness Habits

Track steps, workouts, water, and sleep in one dashboard. Open any check-in in the simulator to compare the dataset classifier’s response to a hypothetical change. The public example history is fictional. Your first saved entry replaces the examples in the overview.

![Fitness Habits dashboard with fictional check-ins](docs/dashboard.png)

## Run locally

From the project folder in PowerShell, run .\start.ps1 for the fictional demo or .\start.ps1 -Csv "path-to-your.csv" to train on your data. Open [http://127.0.0.1:8000](http://127.0.0.1:8000).

For manual setup, use Python 3.12 or 3.13 and Node 22 or newer. Run the following commands from the project root.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm.cmd --prefix frontend ci
```

Train with the CSV from the original notebook. Use your own CSV path.

```powershell
.\.venv\Scripts\python.exe -m backend.train 'C:\D Drive\ML\Datasets\fitness_dataset_clean_types_dirty_values.csv'
```

Or generate a fictional dataset and train a clearly labeled demo model.

```powershell
.\.venv\Scripts\python.exe -m scripts.demo_data artifacts/demo.csv
.\.venv\Scripts\python.exe -m backend.train artifacts/demo.csv --source synthetic
```

Build the frontend and start the API. Open [http://127.0.0.1:8000](http://127.0.0.1:8000).

```powershell
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --port 8000
```

For frontend development, start the API as above and run `npm.cmd --prefix frontend run dev` in a second terminal. Open the Vite URL printed in that terminal. Run the automated API tests with `.\.venv\Scripts\python.exe -m pytest -q`.

## Model and data

The original notebook is at the repository root. Its CSV contained 100 records, and the notebook reported 19 correct predictions from one 20-row split. The notebook applied preprocessing before splitting and reported a convergence warning. The new trainer uses five stratified folds, fits preprocessing within each fold, scales numeric inputs, and compares accuracy and balanced accuracy with a majority baseline. The API reports an all-ages evaluation and compares scenarios using models trained for their exact age. The **Model** page reports the evaluation for the artifact loaded by the API.

`Fit_Status` is the classification target, with classes 0 (“Not Fit”) and 1 (“Fit”). Its definition and collection protocol were unavailable. Among the original rows with a recorded health score, scores for class 0 ended at 58 and scores for class 1 started at 60.5. This makes health score a strong potential proxy for the label. The app excludes it, gender, and user ID from the prediction form. The model compares submitted inputs against observed training ranges so users can see when a comparison involves extrapolation. A scenario illustrates the classifier’s behavior. The dataset cannot establish whether a change will improve someone's fitness.

The CSV and fitted artifacts are ignored by Git. Generate a demo artifact on hosts that lack permission to use the original data. Load only artifacts you generated or trust because joblib can execute code during deserialization.

### Results on the original 100 rows

| Model | Mean accuracy | Mean balanced accuracy |
| --- | ---: | ---: |
| Majority baseline | 55.0% | 50.0% |
| Habits and age | 38.0% | 36.6% |
| Habits, age, and gender | 38.0% | 36.6% |
| Habits, age, and health score | 85.0% | 84.6% |

Accuracy for the habits-and-age pipeline varied by 10.3 percentage points across folds (standard deviation). Its mean was below the baseline, so the app labels comparisons from this model as educational.

## Cloud history and deployment

By default, history stays in the current browser. To enable cloud history, run `supabase/schema.sql` once in a Supabase project, enable email magic links, add the app origin to the Auth redirect allowlist, and set the public URL and anonymous key from `frontend/.env.example`. Signed-in accounts have their own cloud history. Existing browser entries remain accessible by signing out.

For one host, build `frontend/dist` and run Uvicorn from the project root. The API serves the frontend at the same origin. For separate hosting, build the frontend from `frontend/` with `VITE_API_URL` pointing at the backend origin and set `FITNESS_WEB_ORIGINS` on the backend to the frontend origin. Train the model before the API starts, or set `FITNESS_MODEL` to the path of a compatible artifact. Keep the environment's scikit-learn version the same during training and serving.

```text
React check-in dashboard → browser history or Supabase with per-user policies
React scenario simulator → FastAPI → scikit-learn pipeline → classification
```


### Public demo on Render

The included Dockerfile builds the web frontend, generates fictional training records, and trains the demo model inside the image. It leaves the training CSV, notebook, local model, and local environment files out of the image. Create a Render Blueprint backed by your Git repository to apply the free web service configuration in render.yaml. The service runs without Supabase credentials and saves check-ins in the visitor's browser. Free services can sleep between visits.

For a local container test, use docker build -t fitness-habits . and docker run --rm -p 10000:10000 fitness-habits, then open http://localhost:10000.

### Account history and exact-age comparisons

The dashboard offers three personal focus modes, a seven-day activity summary, trends, and a check-in streak. Visitors can use the example history without creating an account. Signed-in users see their own Supabase check-ins and their dashboard focus across devices.

For Render, add `FITNESS_SUPABASE_URL` and `FITNESS_SUPABASE_PUBLISHABLE_KEY` as runtime environment variables. Use the Supabase browser publishable key beginning with `sb_publishable_`. Run `supabase/schema.sql` in that project's SQL editor and allow the deployed app origin as an email-auth redirect. Keep email/passwordless auth enabled.

The simulator uses a single age for both inputs. Each benchmark uses records of that exact age with at least five values. A classifier trains on that exact age only, requires at least 30 records and eight per class, and is shown when its cross-validated accuracy exceeds the majority baseline. The Docker demo generates fictional cohorts for ages 18?80. The original dataset is too small for most exact-age comparisons.
