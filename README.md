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

### Restart the backend (host device only)

After a shutdown or sleep interruption, open PowerShell in the repository's `backend` folder. Run the following in the same terminal:

```powershell
$env:WB_DEVICE = "cpu"
$env:WB_PROFILE = "preview"
$env:WB_DEMO_KEY = "YOUR_EXISTING_ACCESS_KEY"
$env:WB_CORS_ORIGINS = "https://whiteboard-glare-removal.netlify.app"

.\.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000 --loop asyncio:SelectorEventLoop
```

**Do not regenerate the access key on routine restarts.** Replace the placeholder with the existing private presentation key. Never commit the actual key to GitHub, put it in Netlify build variables, or include it in a URL. Rotate it only if lost or compromised. The CORS origin must not have a trailing slash. Wait for Uvicorn to report application startup complete and keep the terminal running.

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
