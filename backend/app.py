import profile
import os, sys, json, io, time, threading, gc, logging, secrets
from pathlib import Path
from contextlib import asynccontextmanager
from fastapi import FastAPI, File, UploadFile, HTTPException, Request
from fastapi.responses import Response, HTMLResponse, JSONResponse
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
DEMO_KEY = os.getenv("WB_DEMO_KEY", "").strip()
if DEMO_KEY and len(DEMO_KEY) < 24:
    raise RuntimeError("WB_DEMO_KEY must contain at least 24 characters")
JOB_TTL = 900
jobs = {}
job_lock = threading.Lock()
job_slot = threading.Lock()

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
        if profile not in {"auto", "preview", "balanced", "research"}:
            raise ValueError("WB_PROFILE must be auto, preview, balanced or research")

        self.profile = "preview" if profile == "auto" and self.device.type == "cpu" else "research" if profile == "auto" else profile

        if self.profile == "preview":
            self.settings.update(max_edge=256, tile=128, overlap=32, steps=5, amp=False)
        elif self.profile == "balanced":
            self.settings.update(max_edge=512, tile=128, overlap=32, steps=10, amp=False)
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
@app.middleware("http")
async def demo_access(request: Request, call_next):
    if DEMO_KEY and request.method != "OPTIONS":
        supplied = request.headers.get("X-Demo-Key", "")
        if not secrets.compare_digest(supplied.encode("utf-8"), DEMO_KEY.encode("utf-8")):
            return JSONResponse({"detail":"Presentation access key required."}, status_code=401, headers={"Cache-Control":"no-store"})
        if request.url.path.startswith("/api/restore/"):
            return JSONResponse({"detail":"Use the asynchronous job API in presentation mode."}, status_code=403)
    return await call_next(request)

app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET","POST"], allow_headers=["*"], expose_headers=["X-Model","X-Inference-Seconds","X-Processing-Seconds","X-Model-Cached","X-Output-Width","X-Output-Height","X-Device"])

@app.get("/", response_class=HTMLResponse, include_in_schema=False)
def demo():
    return (ROOT / "demo.html").read_text(encoding="utf-8")

@app.get("/health")
def health():
    e = app.state.engine
    return {"status":"ready","device":str(e.device),"weights_verified":True,"loaded_model":e.current_key,"profile":e.profile,"jobs_supported":True,"note":"Weights verified at startup; each model loads on demand."}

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

async def read_photo(model_id, file):
    if model_id not in NAMES:
        raise HTTPException(404,"Unknown model")
    try:
        data = await file.read(MAX_BYTES + 1)
    finally:
        await file.close()
    if len(data) > MAX_BYTES:
        raise HTTPException(413,"Maximum upload size is 12 MiB.")
    return data

def make_result(model_id, data):
    a = decode(data)
    e = app.state.engine
    try:
        out, seconds, total, cached = e.restore(model_id, a)
    except HTTPException:
        raise
    except Exception:
        log.exception("Inference failed for %s", model_id)
        raise HTTPException(500,"Model inference failed. Check backend logs.")
    buf = io.BytesIO()
    Image.fromarray(out).save(buf, format="PNG")
    return buf.getvalue(), {
        "Cache-Control":"no-store","X-Model":model_id,
        "X-Inference-Seconds":f"{seconds:.3f}","X-Processing-Seconds":f"{total:.3f}",
        "X-Model-Cached":str(cached).lower(),"X-Device":str(e.device),
        "X-Output-Width":str(out.shape[1]),"X-Output-Height":str(out.shape[0])}


@app.post("/api/restore/{model_id}", response_class=Response)
async def restore(model_id: str, file: UploadFile = File(...)):
    if not job_slot.acquire(blocking=False):
        await file.close()
        raise HTTPException(429, "Another restoration is running.")
    try:
        data = await read_photo(model_id, file)
        png, headers = await run_in_threadpool(make_result, model_id, data)
        return Response(png, media_type="image/png", headers=headers)
    finally:
        job_slot.release()

def prune_jobs():
    now = time.monotonic()
    for key in list(jobs):
        if jobs[key]["state"] != "running" and now - jobs[key]["updated"] > JOB_TTL:
            del jobs[key]
    while len(jobs) >= 8:
        oldest = min((key for key in jobs if jobs[key]["state"] != "running"), key=lambda key: jobs[key]["updated"], default=None)
        if oldest is None:
            break
        del jobs[oldest]

def execute_job(job_id, model_id, data):
    try:
        png, headers = make_result(model_id, data)
        result = {"state":"done", "png":png, "headers":headers}
    except HTTPException as exc:
        result = {"state":"error", "detail":str(exc.detail)}
    except Exception:
        log.exception("Background inference failed")
        result = {"state":"error", "detail":"Model inference failed. Check backend logs."}
    finally:
        with job_lock:
            jobs[job_id] = dict(result, updated=time.monotonic())
        job_slot.release()

@app.post("/api/jobs/{model_id}", status_code=202)
async def submit_job(model_id: str, file: UploadFile = File(...)):
    if not job_slot.acquire(blocking=False):
        await file.close()
        raise HTTPException(429, "Another restoration is running. Try again when it finishes.")
    job_id = None
    try:
        data = await read_photo(model_id, file)
        job_id = secrets.token_urlsafe(24)
        with job_lock:
            prune_jobs()
            jobs[job_id] = {"state":"running","updated":time.monotonic()}
        worker = threading.Thread(target=execute_job, args=(job_id, model_id, data), daemon=True)
        worker.start()
        return JSONResponse({"id":job_id,"state":"running"}, status_code=202, headers={"Cache-Control":"no-store"})
    except BaseException:
        if job_id:
            with job_lock:
                jobs.pop(job_id, None)
        job_slot.release()
        raise

@app.get("/api/jobs/{job_id}")
def job_status(job_id: str):
    with job_lock:
        job = jobs.get(job_id)
        if not job or (job["state"] != "running" and time.monotonic()-job["updated"] > JOB_TTL):
            jobs.pop(job_id, None)
            raise HTTPException(404, "Job expired or not found.")
        payload = {"state":job["state"]}
        if job["state"] == "error":
            payload["detail"] = job["detail"]
    return JSONResponse(payload, headers={"Cache-Control":"no-store"})

@app.get("/api/jobs/{job_id}/result")
def job_result(job_id: str):
    with job_lock:
        job = jobs.get(job_id)
        if not job or (job["state"] != "running" and time.monotonic()-job["updated"] > JOB_TTL):
            jobs.pop(job_id, None)
            raise HTTPException(404, "Job expired or not found.")
        if job["state"] != "done":
            raise HTTPException(409, "Result not ready.")
        return Response(job["png"], media_type="image/png", headers=job["headers"])
