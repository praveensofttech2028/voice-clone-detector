# Voice Clone Detector

An AI-based voice clone and audio impersonation detection project developed for Smart India Hackathon 2026.

**Problem Statement:** #104 – AICTE Cyber Security Cell

## Project Overview

Voice Clone Detector aims to identify potentially synthetic, cloned, or replayed audio and communicate the detection result through a dashboard.

The project combines audio processing, machine learning-based spoof detection, score fusion, and risk assessment.

## Core Objectives

- Analyze incoming audio for signs of voice spoofing.
- Use AASIST-based audio spoof detection.
- Develop additional detection components for synthetic speech and replay attacks.
- Combine detection scores through a fusion mechanism.
- Present risk assessments and recommended actions through a web interface.

## System Architecture

The intended system architecture is:

Browser Microphone
        |
        v
React Frontend
        |
        v
Node.js + Socket.IO Backend
        |
        v
Python FastAPI ML Service
        |
        v
AASIST + SSL Detection + Replay Detection
        |
        v
Fusion and Risk Assessment
        |
        v
Detection Result and Dashboard

## Technology Stack

### Frontend
- React
- JavaScript
- MediaRecorder API
- Socket.IO Client

### Backend
- Node.js
- Express.js
- Socket.IO
- Axios

### Machine Learning
- Python
- FastAPI
- PyTorch
- Torchaudio
- NumPy
- AASIST architecture

## Current Development Status

The repository currently contains:

- React frontend and dashboard implementation.
- Node.js and Socket.IO backend.
- FastAPI audio-processing implementation.
- AASIST model integration code.
- Initial score-fusion and temporal smoothing logic.
- Sample audio files for testing.

**Development note:** The complete frontend-to-ML-service integration is still being verified. The current SSL and replay inference functions contain placeholder scores. API endpoint compatibility and startup scripts also require further work.

Detection accuracy, latency, and real-world performance have not yet been established in this README.

## Repository Structure

```text
voice-clone-detector/
├── backend/
├── frontend/
├── ml-service/
│   └── aasist/
├── test_demo/
├── api.py
├── fusion_engine.py
├── start_all.sh
├── start_demo.sh
├── .gitignore
└── README.md
