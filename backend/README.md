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

WB_DEVICE=cpu, cuda:0, or auto (CUDA if available); WB_CPU_THREADS defaults to 4. WB_PROFILE=auto (default) uses preview on CPU and research on GPU. WB_PROFILE=preview uses 256px max edge, 128px tiles, 32px overlap, five diffusion steps, FP32. WB_PROFILE=research preserves the locked 1024px, 256px tiles, 96px overlap, 25 steps, FP32 settings. Preview is for local responsiveness and is not equivalent to research evaluation. The original selection lock is unchanged.

MODEL_DIR optionally points at the extracted trusted package. WB_CORS_ORIGINS defaults to local Vite origins. Only one model is cached, and requests are serialized.

## API
GET /health; GET /api/models; POST /api/restore/{model_id} with multipart file field. JPEG/PNG/WebP, maximum 12 MiB and 24 megapixels. Returns PNG with X-Model, X-Inference-Seconds, X-Processing-Seconds, X-Model-Cached, X-Output-Width, X-Output-Height and X-Device headers. Model IDs: resnet18_cgan, residual_ddpm, swinir. GAN is application default; SwinIR is research-selected default. HTTP 429 indicates busy; 500 indicates inference failure (check server logs).

All three models were verified on Kaggle GPU; user confirmed local CPU outputs. The new configurable profile and launcher are not independently integration-tested. Slow CPU inference is expected. Restoration may alter or invent strokes; check the original.

For the temporary online presentation, the protected asynchronous job API and Netlify frontend are implemented. See [presentation notes](../PRESENTATION.md) and the [host GPU setup](../README.md#nvidia-gpu-setup-and-restart-host-device-only). The service is intended for a controlled demonstration, not unrestricted production hosting.

## Optional local intermediate profiles

The repository's current app.py supports auto, preview and research. The host tested a locally edited balanced profile; quality was proposed but has no recorded timing. To reproduce the intermediate settings, replace the existing profile validation and preview block in Engine.__init__ with:

```python
profile = os.getenv("WB_PROFILE", "auto")
if profile not in {"auto", "preview", "balanced", "quality", "research"}:
    raise ValueError("WB_PROFILE must be auto, preview, balanced, quality or research")
self.profile = "preview" if profile == "auto" and self.device.type == "cpu" else "research" if profile == "auto" else profile
if self.profile == "preview":
    self.settings.update(max_edge=256, tile=128, overlap=32, steps=5, amp=False)
elif self.profile == "balanced":
    self.settings.update(max_edge=512, tile=128, overlap=32, steps=10, amp=False)
elif self.profile == "quality":
    self.settings.update(max_edge=768, tile=128, overlap=32, steps=15, amp=False)
```

Keep the block indented inside Engine.__init__. Do not modify the selection lock or checkpoint files.

| Profile | Maximum edge | Tile | Overlap | Diffusion steps | Precision |
| --- | ---: | ---: | ---: | ---: | --- |
| Preview | 256 | 128 | 32 | 5 | FP32 |
| Balanced | 512 | 128 | 32 | 10 | FP32 |
| Quality | 768 | 128 | 32 | 15 | FP32 |
| Research (original locked package) | 1024 | 256 | 96 | 25 | FP32 |

Restart Uvicorn using the GPU environment and set WB_PROFILE to balanced or quality only after adding the local patch. Research mode reads the package's locked settings rather than overriding them. These presentation profiles are separate from the research protocol. The documented patch is not applied to app.py by this documentation update.
