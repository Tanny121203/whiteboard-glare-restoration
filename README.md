# Whiteboard Glare Restoration

Comparative study of GAN, diffusion and transformer-based image restoration for whiteboard photographs. The current deployment candidates are ResNet18 GAN, residual DDPM and SwinIR. See [backend setup](backend/README.md).

The trained weights and private photographic dataset are stored separately, not committed to Git. Use the recovered `whiteboard_inference_export.zip` to initialize the backend.

The React frontend and public hosting are planned, not implemented yet. Restoration may alter handwriting or equations; always compare against the original.
