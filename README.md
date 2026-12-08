# Whiteboard Glare Restoration

Comparative study of GAN, diffusion and transformer-based image restoration for whiteboard photographs. Deployment candidates: ResNet18 GAN, residual DDPM and SwinIR.

- [Backend setup](backend/README.md) — FastAPI, recovered model package, CPU/GPU profiles.
- [Frontend setup](frontend/README.md) — Clearboard React PWA, local development and hosting configuration.
- [Kaggle notebooks](notebooks/) — training and inference verification.

The trained weights and private photographic dataset are stored separately, not committed to Git. Use the recovered whiteboard_inference_export.zip to initialize the backend.

## Local development

Start the FastAPI backend using its README. In a separate terminal, cd frontend, npm install, npm run dev. Open http://localhost:5173.

Netlify configuration is included; the public backend and frontend have not been deployed. Restoration may alter handwriting or equations; always compare against the original.
