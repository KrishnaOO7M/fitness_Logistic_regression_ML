param(
    [string]$Csv,
    [string]$Python,
    [ValidateRange(1, 65535)]
    [int]$Port = 8000
)

$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
try {
    if (-not $Python) {
        $Python = Join-Path $PSScriptRoot '.venv/Scripts/python.exe'
        if (-not (Test-Path -LiteralPath $Python)) {
            py -3.12 -m venv .venv
            if ($LASTEXITCODE -ne 0) { throw 'Could not create the Python environment.' }
            & $Python -m pip install -r requirements.txt
            if ($LASTEXITCODE -ne 0) { throw 'Could not install the Python dependencies.' }
        }
    }

    if ($Csv) {
        & $Python -m backend.train $Csv
        if ($LASTEXITCODE -ne 0) { throw 'Could not train on the supplied CSV.' }
    } elseif (-not (Test-Path -LiteralPath 'artifacts/model.joblib')) {
        & $Python -m scripts.demo_data artifacts/demo.csv
        if ($LASTEXITCODE -ne 0) { throw 'Could not generate demo data.' }
        & $Python -m backend.train artifacts/demo.csv --source synthetic
        if ($LASTEXITCODE -ne 0) { throw 'Could not train the demo model.' }
    }

    if (-not (Test-Path -LiteralPath 'frontend/dist/index.html')) {
        npm.cmd --prefix frontend ci
        if ($LASTEXITCODE -ne 0) { throw 'Could not install the frontend dependencies.' }
        npm.cmd --prefix frontend run build
        if ($LASTEXITCODE -ne 0) { throw 'Could not build the frontend.' }
    }

    & $Python -m uvicorn backend.main:app --host 127.0.0.1 --port $Port
    if ($LASTEXITCODE -ne 0) { throw 'Could not start the app.' }
} finally {
    Pop-Location
}
