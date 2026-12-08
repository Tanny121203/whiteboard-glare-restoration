# Whiteboard Glare Restoration

Comparative study of GAN, diffusion and transformer-based image restoration for whiteboard photographs. Deployment candidates: ResNet18 GAN, residual DDPM and SwinIR.

- [Backend setup](backend/README.md) — FastAPI, recovered model package, CPU/GPU profiles.
- [Frontend setup](frontend/README.md) — Clearboard React PWA, local development and hosting configuration.
- [Kaggle notebooks](notebooks/) — training and inference verification.

The trained weights and private photographic dataset are stored separately, not committed to Git. Use the recovered whiteboard_inference_export.zip to initialize the backend.

## Local development

Start the FastAPI backend using its README. In a separate terminal, cd frontend, npm install, npm run dev. Open http://localhost:5173.

Restoration may alter handwriting or equations; always compare against the original.

## Online presentation

**Live website:** https://whiteboard-glare-removal.netlify.app/

The Netlify frontend stays online independently of the host laptop. Restoration requires the host's FastAPI backend and Cloudflare Quick Tunnel to be running. The temporary deployment was tested successfully on desktop and mobile by the project team on December 8, 2026.

### Restart the backend — CPU fallback (host device only)

After a shutdown or sleep interruption, open PowerShell in the repository's `backend` folder. Run the following in the same terminal:

```powershell
$env:WB_DEVICE = "cpu"
$env:WB_PROFILE = "preview"
$env:WB_DEMO_KEY = "YOUR_EXISTING_ACCESS_KEY"
$env:WB_CORS_ORIGINS = "https://whiteboard-glare-removal.netlify.app"

.\.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000 --loop asyncio:SelectorEventLoop
```

**Do not regenerate the access key on routine restarts.** Replace the placeholder with the existing private presentation key. Never commit the actual key to GitHub, put it in Netlify build variables, or include it in a URL. Rotate it only if lost or compromised. The CORS origin must not have a trailing slash. Wait for Uvicorn to report application startup complete and keep the terminal running.

### NVIDIA GPU setup and restart (host device only)

The presentation laptop successfully ran CUDA inference on its NVIDIA GeForce MX230 (2 GB VRAM) using PyTorch 2.11.0+cu126 and NVIDIA driver 582.28. The original CPU environment remains available as a fallback.

**One-time GPU setup:** From the `backend` directory, with the existing CPU environment and model package already installed:

```powershell
.\.venv\Scripts\python.exe -m venv .venv-gpu
.\.venv-gpu\Scripts\python.exe -m pip install torch==2.11.0 torchvision==0.26.0 --index-url https://download.pytorch.org/whl/cu126
.\.venv-gpu\Scripts\python.exe -m pip install -r requirements-models.txt -r requirements-api.txt
```

Skip installation if the GPU environment already exists and works. Verify actual CUDA computation:

```powershell
nvidia-smi
.\.venv-gpu\Scripts\python.exe -c "import torch; print('PyTorch:', torch.__version__); print('CUDA:', torch.version.cuda); print('Available:', torch.cuda.is_available()); print('GPU:', torch.cuda.get_device_name(0)); x=torch.ones(100,device='cuda'); print('GPU computation:', x.sum().item())"
```

The host obtained `2.11.0+cu126`, CUDA 12.6, `True`, MX230 and `100.0`. The CUDA version shown by nvidia-smi describes driver support, not the PyTorch build. Both environments share the same model package.

**Routine GPU restart:** Stop Uvicorn with Ctrl+C if it is running. Leave Cloudflare running if possible. In the backend terminal:

```powershell
$env:WB_DEVICE = "cuda:0"
$env:WB_PROFILE = "preview"
$env:WB_DEMO_KEY = "YOUR_EXISTING_ACCESS_KEY"
$env:WB_CORS_ORIGINS = "https://whiteboard-glare-removal.netlify.app"

.\.venv-gpu\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000 --loop asyncio:SelectorEventLoop
```

**Reuse the existing private access key. Do not regenerate it on routine restarts.** Never commit the actual key. To use full locked research settings, set WB_PROFILE to `research` instead of `preview`. The intermediate `balanced` and `quality` profiles were added/proposed as local changes; they are not implemented in the repository's current app.py. See the [backend README](backend/README.md#optional-local-intermediate-profiles) for the exact patch before selecting either of them.

Monitor GPU usage in a separate terminal with `nvidia-smi -l 1`. If CUDA fails or memory is insufficient, stop Uvicorn and use the CPU fallback commands above. Do not run both servers on port 8000 simultaneously.

### Host GPU inference measurements

| Profile | ResNet18 cGAN | Residual DDPM | SwinIR |
| --- | ---: | ---: | ---: |
| Preview (256 px) | ~3–4 s | ~3–4 s | 24 s |
| Balanced (512 px, local patch) | 2 s | 11 s | 31 s |
| Quality (768 px, proposed) | Not measured | Not measured | Not measured |
| Research (1024 px) | 2.3 s | 85 s | 192 s |

Host-reported timings for example photographs, not a controlled benchmark or held-out evaluation. All three models ran on the MX230 under the research profile. Balanced is a practical presentation option once the local patch is present; research mode is slower, especially SwinIR. GPU acceleration and profile changes do not require retraining or redeploying Netlify.

### Restart Cloudflare Tunnel (host device only)

In a second PowerShell terminal:

```powershell
cloudflared tunnel --url http://127.0.0.1:8000
```

Copy the newly assigned HTTPS `trycloudflare.com` URL. Keep this terminal running too. The temporary URL usually changes when the tunnel restarts. Share the current URL and existing key privately with authorized presentation participants.

### Connect to Clearboard (host and other users)

1. Open the [Netlify website](https://whiteboard-glare-removal.netlify.app/).
2. Select the Online/Offline indicator at the top right.
3. Enter the current Cloudflare HTTPS URL and the existing presentation access key, then select Connect.
4. Verify the indicator is Online and test a restoration.

The URL and key may need to be entered again after refreshing the page. Other users do not need to install Python, Cloudflare, or any model files.

### Presentation reminders (host device only)

Keep the laptop plugged in, awake, and connected to the internet during the demonstration. A normal restart does not require reinstalling dependencies, rebuilding the frontend, retraining models, or redeploying Netlify. The website URL remains unchanged. Stop the tunnel and backend when the presentation is over. CPU preview uses reduced-resolution settings and is distinct from research evaluation.

See [presentation deployment notes](PRESENTATION.md) for security and inference details.
