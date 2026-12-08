# Whiteboard Restoration API

Use the trusted recovered whiteboard_inference_export.zip. No dataset or training is required.

## Windows PowerShell
From the backend directory, put the archive beside setup_models.py and run:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-models.txt -r requirements-api.txt
.\.venv\Scripts\python.exe setup_models.py
$env:WB_DEVICE = "cpu"
.\.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000 --loop asyncio:SelectorEventLoop
```

Use Python 3.12. The SelectorEventLoop option addresses the observed Windows ProactorEventLoop failure. Run setup only once. If models already exist, retain them; the server checks hashes at startup. Visit http://127.0.0.1:8000 or /docs. The model archive remains external.

## Inference profiles

WB_DEVICE=cpu or auto (CUDA if available); WB_CPU_THREADS defaults to 4. WB_PROFILE=auto (default) uses preview on CPU and research on GPU. WB_PROFILE=preview uses 256px max edge, 128px tiles, 32px overlap, five diffusion steps, FP32. WB_PROFILE=research preserves the locked 1024px, 256px tiles, 96px overlap, 25 steps, FP32 settings. Preview is for local responsiveness and is not equivalent to research evaluation. The original selection lock is unchanged.

MODEL_DIR optionally points at the extracted trusted package. WB_CORS_ORIGINS defaults to local Vite origins. Only one model is cached, and requests are serialized.

## API
GET /health; GET /api/models; POST /api/restore/{model_id} with multipart file field. JPEG/PNG/WebP, maximum 12 MiB and 24 megapixels. Returns PNG with X-Model, X-Inference-Seconds, X-Processing-Seconds, X-Model-Cached, X-Output-Width, X-Output-Height and X-Device headers. Model IDs: resnet18_cgan, residual_ddpm, swinir. GAN is application default; SwinIR is research-selected default. HTTP 429 indicates busy; 500 indicates inference failure (check server logs).

All three models were verified on Kaggle GPU; user confirmed local CPU outputs. The new configurable profile and launcher are not independently integration-tested. Slow CPU inference is expected. Restoration may alter or invent strokes; check the original.

This is a local development service; public hosting, abuse controls, HTTPS, job handling and the React frontend remain future work.
