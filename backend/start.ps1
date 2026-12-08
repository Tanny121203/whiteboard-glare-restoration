$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
if (-not (Test-Path ".\.venv\Scripts\python.exe")) { throw "Create the virtual environment and install dependencies first. See README.md." }
if (-not $env:WB_DEVICE) { $env:WB_DEVICE = "cpu" }
.\.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000 --loop asyncio:SelectorEventLoop
