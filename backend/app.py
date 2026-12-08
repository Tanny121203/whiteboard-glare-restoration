import os, sys, json, io, time, threading, gc, logging
from pathlib import Path
from contextlib import asynccontextmanager
from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.responses import Response, HTMLResponse
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool
from PIL import Image, ImageOps, UnidentifiedImageError
import numpy as np

ROOT = Path(__file__).resolve().parent
PACKAGE = Path(os.environ.get("MODEL_DIR", str(ROOT / "models"))).resolve()
MAX_BYTES = 12 * 1024 * 1024
MAX_PIXELS = 24_000_000
NAMES = {"resnet18_cgan": "ResNet18 GAN", "residual_ddpm": "Residual DDPM", "swinir": "SwinIR"}
log = logging.getLogger("uvicorn.error")

class Engine:
    def __init__(self, package):
        import torch
        self.torch = torch
        self.package = package
        requested = os.getenv("WB_DEVICE", "auto")
        self.device = torch.device(("cuda:0" if torch.cuda.is_available() else "cpu") if requested == "auto" else requested)
        if self.device.type == "cuda" and not torch.cuda.is_available():
            raise RuntimeError("CUDA requested but unavailable")
        if self.device.type == "cpu":
            torch.set_num_threads(max(1, int(os.getenv("WB_CPU_THREADS", "4"))))
        self.selection = json.loads((package / "selection_lock.json").read_text())
        if set(self.selection["winners"].values()) != set(NAMES):
            raise RuntimeError("Expected the three recovered v3 winners")
        sys.path.insert(0, str(package))
        import wb_core as wb
        import wb_six as six
        self.wb, self.six = wb, six
        self.settings = self.selection["settings"].copy()
        profile = os.getenv("WB_PROFILE", "auto")
        if profile not in {"auto", "preview", "research"}:
            raise ValueError("WB_PROFILE must be auto, preview or research")
        self.profile = "preview" if profile == "auto" and self.device.type == "cpu" else "research" if profile == "auto" else profile
        if self.profile == "preview":
            self.settings.update(max_edge=256, tile=128, overlap=32, steps=5, amp=False)
        self.paths = {}
        for key in NAMES:
            path = package / "weights" / f"{key}_v3_best.pt"
            if wb.sha(path) != self.selection["all_candidate_sha"][key]:
                raise RuntimeError(f"Checkpoint integrity mismatch: {key}")
            self.paths[key] = path
        self.lock = threading.Lock()
        self.current_key = None
        self.model = None

    def restore(self, key, a):
        if not self.lock.acquire(blocking=False):
            raise HTTPException(429, "Another restoration is running. Try again when it finishes.")
        try:
            start = time.perf_counter()
            loaded = self.current_key == key and self.model is not None
            if not loaded:
                self.model = None
                self.current_key = None
                gc.collect()
                if self.device.type == "cuda":
                    self.torch.cuda.empty_cache()
                model, ck = self.six.load_best(self.paths[key], self.package, self.device, self.selection["split_fingerprint"])
                if ck["key"] != key:
                    raise RuntimeError("Checkpoint model key mismatch")
                self.model, self.current_key = model, key
                del ck
            if self.device.type == "cuda":
                self.torch.cuda.synchronize(self.device)
            t = time.perf_counter()
            log.info("Restoring with %s on %s (%s profile)", key, self.device, self.profile)
            out = self.six.restore(self.model, key, a, self.device, **self.settings)
            if self.device.type == "cuda":
                self.torch.cuda.synchronize(self.device)
            duration = time.perf_counter() - t
            return out, duration, time.perf_counter() - start, loaded
        finally:
            self.lock.release()

@asynccontextmanager
async def lifespan(app):
    app.state.engine = Engine(PACKAGE)
    yield

app = FastAPI(title="Whiteboard Restoration API", version="0.1.1", lifespan=lifespan)
origins = [x.strip() for x in os.getenv("WB_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if x.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET","POST"], allow_headers=["*"], expose_headers=["X-Model","X-Inference-Seconds","X-Processing-Seconds","X-Model-Cached","X-Output-Width","X-Output-Height","X-Device"])

@app.get("/", response_class=HTMLResponse, include_in_schema=False)
def demo():
    return (ROOT / "demo.html").read_text(encoding="utf-8")

@app.get("/health")
def health():
    e = app.state.engine
    return {"status":"ready","device":str(e.device),"weights_verified":True,"loaded_model":e.current_key,"profile":e.profile,"note":"Weights verified at startup; each model loads on demand."}

@app.get("/api/models")
def models():
    e = app.state.engine
    return {"models":[{"id":k,"name":NAMES[k],"family":f} for f,k in e.selection["winners"].items()],
            "default_model":"resnet18_cgan","research_default":e.selection["default_candidate"],"settings":e.settings,"profile":e.profile}

def decode(data):
    try:
        with Image.open(io.BytesIO(data)) as im:
            if im.format not in {"JPEG","PNG","WEBP"}:
                raise HTTPException(415,"Use a JPEG, PNG or WebP photograph.")
            if im.width * im.height > MAX_PIXELS:
                raise HTTPException(413,"Image exceeds the 24 megapixel limit.")
            return np.asarray(ImageOps.exif_transpose(im).convert("RGB")).copy()
    except Image.DecompressionBombError:
        raise HTTPException(413,"Image too large.")
    except (UnidentifiedImageError, OSError, ValueError):
        raise HTTPException(400,"Invalid or unreadable image.")

@app.post("/api/restore/{model_id}", response_class=Response, responses={200:{"content":{"image/png":{}},"description":"Restored PNG"}})
async def restore(model_id: str, file: UploadFile = File(...)):
    if model_id not in NAMES:
        raise HTTPException(404,"Unknown model")
    try:
        data = await file.read(MAX_BYTES + 1)
    finally:
        await file.close()
    if len(data) > MAX_BYTES:
        raise HTTPException(413,"Maximum upload size is 12 MiB.")
    a = await run_in_threadpool(decode, data)
    e = app.state.engine
    try:
        out, seconds, total, cached = await run_in_threadpool(e.restore, model_id, a)
    except HTTPException:
        raise
    except Exception:
        log.exception("Inference failed for %s", model_id)
        raise HTTPException(500,"Model inference failed. Check backend logs.")
    buf = io.BytesIO()
    Image.fromarray(out).save(buf, format="PNG")
    return Response(buf.getvalue(), media_type="image/png", headers={
        "Cache-Control":"no-store","X-Model":model_id,
        "X-Inference-Seconds":f"{seconds:.3f}","X-Processing-Seconds":f"{total:.3f}",
        "X-Model-Cached":str(cached).lower(),"X-Device":str(e.device),
        "X-Output-Width":str(out.shape[1]),"X-Output-Height":str(out.shape[0])})
