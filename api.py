import io
import subprocess
import sys
from pathlib import Path
import numpy as np
import torch
import torchaudio
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, UploadFile, File, HTTPException
from fusion_engine import GatedTemporalFusionEngine, run_ssl_inference, run_replay_inference
# Ensure model directory is in path
sys.path.append(str(Path(__file__).resolve().parent / "ml-service" / "aasist"))
from models.AASIST import Model as AASISTModel

# Initialize FastAPI app if not already defined in this file
app = FastAPI()

# Load device and AASIST model weights upon startup
device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

# Configure model arguments matching your training config
model_config = {
    "architecture": "AASIST",
    "nb_samp": 64600,
    "first_conv": 128,
    "filts": [70, [1, 32], [32, 32], [32, 64], [64, 64]],
    "gat_dims": [64, 32],
    "pool_ratios": [0.5, 0.7, 0.5, 0.5],
    "temperatures": [2.0, 2.0, 100.0, 100.0]
}

aasist_model = AASISTModel(model_config).to(device)

# Path to your trained weights
weights_path = Path(__file__).resolve().parent / "ml-service" / "aasist" / "models" / "weights" / "AASIST.pth"
if weights_path.exists():
    aasist_model.load_state_dict(torch.load(weights_path, map_location=device))
    print(f"Loaded AASIST weights from {weights_path}")
else:
    print(f"WARNING: AASIST weights not found at {weights_path}. Running with uninitialized weights.")

aasist_model.eval()

def run_aasist_inference(aasist_tensor: torch.Tensor) -> float:
    """Passes the padded 64,600 tensor through AASIST and extracts the spoof probability."""
    aasist_tensor = aasist_tensor.to(device)
    with torch.no_grad():
        _, output = aasist_model(aasist_tensor)
        prob = torch.softmax(output, dim=1)[0, 1].item()
    return float(prob)


def prepare_live_audio(audio_np: np.ndarray, target_length: int = 64600) -> torch.Tensor:
    """Pads or truncates live incoming audio to match AASIST's exact 64,600 sample requirement."""
    audio_np = np.squeeze(audio_np)
    if len(audio_np) > target_length:
        audio_np = audio_np[:target_length]
    elif len(audio_np) < target_length:
        pad_width = target_length - len(audio_np)
        audio_np = np.pad(audio_np, (0, pad_width), mode='constant')

    return torch.tensor(audio_np, dtype=torch.float32).unsqueeze(0)


@app.websocket("/ws/audio")
async def audio_websocket_endpoint(websocket: WebSocket):
    await websocket.accept()

    # Initialize temporal fusion engine state per session
    fusion_engine = GatedTemporalFusionEngine()

    try:
        while True:
            # Receive binary WebM/Opus or PCM chunk from frontend
            data = await websocket.receive_bytes()

            # Convert WebM bytes to 16kHz mono tensor using torchaudio / ffmpeg backend
            waveform, sample_rate = torchaudio.load(
                io.BytesIO(data),
                normalize=True
            )

            if sample_rate != 16000:
                resampler = torchaudio.transforms.Resample(orig_freq=sample_rate, new_freq=16000)
                waveform = resampler(waveform)

            if waveform.shape[0] > 1:
                waveform = torch.mean(waveform, dim=0, keepdim=True)

            audio_np = waveform.squeeze().numpy()

            # Compute RMS amplitude for silence/noise gate
            rms = np.sqrt(np.mean(audio_np**2))

            if rms < 0.005:
                result = {
                    "risk_level": "LOW",
                    "fused_score": 0.0,
                    "aasist": 0.0,
                    "ssl": 0.0,
                    "replay": 0.0,
                    "action": "Allow (Silence)"
                }
                await websocket.send_json(result)
                continue

            # Enforce exact 64,600 sample padding/truncation for AASIST live inference
            aasist_tensor = prepare_live_audio(audio_np)

            # Run ML Model Inferences (Using padded tensor for AASIST)
            aasist_prob = run_aasist_inference(aasist_tensor)
            ssl_prob = run_ssl_inference(audio_np)
            replay_prob = run_replay_inference(audio_np)

            # Evaluate via Gated Fusion & Temporal Risk Engines
            evaluation = fusion_engine.evaluate_frame(
                aasist_prob=aasist_prob,
                ssl_prob=ssl_prob,
                replay_prob=replay_prob,
                audio_rms=rms
            )

            await websocket.send_json({
                "risk_level": evaluation.risk_level,
                "fused_score": evaluation.fused_score,
                "aasist": evaluation.aasist_score,
                "ssl": evaluation.ssl_score,
                "replay": evaluation.replay_score,
                "action": evaluation.action
            })

    except WebSocketDisconnect:
        print("Client disconnected from audio stream session.")

@app.post("/analyze")
async def analyze_audio(file: UploadFile = File(...)):
    """Analyze an uploaded WebM audio chunk and return the Node.js response format."""
    data = await file.read()

    if not data:
        raise HTTPException(status_code=400, detail="Empty audio file")

    try:
        # Decode WebM/Opus and convert to 16 kHz mono WAV using FFmpeg.
        decoded = subprocess.run(
            [
                "/usr/local/bin/ffmpeg",
                "-hide_banner",
                "-loglevel", "error",
                "-i", "pipe:0",
                "-f", "wav",
                "-ac", "1",
                "-ar", "16000",
                "pipe:1"
            ],
            input=data,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            check=True
        )

        waveform, sample_rate = torchaudio.load(
            io.BytesIO(decoded.stdout)
        )

        audio_np = waveform.squeeze().numpy().astype(np.float32)

        if audio_np.size == 0:
            raise ValueError("Decoded audio is empty")

    except (subprocess.CalledProcessError, Exception) as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Audio decoding failed: {str(exc)}"
        )

    rms = float(np.sqrt(np.mean(audio_np ** 2)))

    if rms < 0.005:
        aasist_prob = 0.0
        ssl_prob = 0.0
        replay_prob = 0.0
        fused_score = 0.0
        risk_level = "LOW"
        action = "Allow (Silence)"
    else:
        aasist_tensor = prepare_live_audio(audio_np)
        aasist_prob = run_aasist_inference(aasist_tensor)
        ssl_prob = run_ssl_inference(audio_np)
        replay_prob = run_replay_inference(audio_np)

        fusion_engine = GatedTemporalFusionEngine()
        evaluation = fusion_engine.evaluate_frame(
            aasist_prob=aasist_prob,
            ssl_prob=ssl_prob,
            replay_prob=replay_prob,
            audio_rms=rms
        )

        fused_score = float(evaluation.fused_score)
        risk_level = evaluation.risk_level
        action = evaluation.action

    return {
        "status": "success",
        "result": {
            "risk": {
                "risk_level": risk_level,
                "action": action
            },
            "aasist": {
                "spoof_probability": float(aasist_prob)
            },
            "ssl": {
                "fake_probability": float(ssl_prob)
            },
            "replay": {
                "replay_probability": float(replay_prob)
            },
            "fusion": {
                "combined_spoof_score": fused_score
            }
        }
    }
