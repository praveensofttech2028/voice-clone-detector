import React, { useState, useRef, useEffect } from 'react';
import io from 'socket.io-client';
import './App.css';

const socket = io('http://localhost:3000');

const riskStyles = {
  Low: { color: '#2ecc71', glow: 'rgba(46,204,113,0.35)', bg: 'rgba(46,204,113,0.10)', border: '#1f6f3f' },
  Verify: { color: '#f1c40f', glow: 'rgba(241,196,15,0.35)', bg: 'rgba(241,196,15,0.10)', border: '#8a7300' },
  High: { color: '#e67e22', glow: 'rgba(230,126,34,0.35)', bg: 'rgba(230,126,34,0.10)', border: '#96490c' },
  Critical: { color: '#e74c3c', glow: 'rgba(231,76,60,0.45)', bg: 'rgba(231,76,60,0.12)', border: '#7a1f18' },
};

const fontMono = "'SF Mono', Menlo, Consolas, monospace";

function App() {
  const [isRecording, setIsRecording] = useState(false);
  const [verdict, setVerdict] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [consecutiveHigh, setConsecutiveHigh] = useState(0);
  const [history, setHistory] = useState([]);
  const streamRef = useRef(null);
  const intervalRef = useRef(null);
  const startTimeRef = useRef(0);

  const fmtElapsed = () => {
    const s = Math.max(0, Math.floor((Date.now() - (startTimeRef.current || Date.now())) / 1000));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };

  const pushHistory = (data) => {
    const st = riskStyles[data.risk] || riskStyles.Verify;
    setHistory((prev) => [
      ...prev,
      {
        t: fmtElapsed(),
        risk: data.risk,
        pct: (data.p_aasist_spoof * 100).toFixed(0),
        color: st.color,
      },
    ]);
  };

  useEffect(() => {
    socket.on('verdict', (data) => {
      console.log('Received verdict:', data);

      if (data.error) {
        setErrorMsg(data.error);
        return;
      }

      setErrorMsg(null);
      setVerdict(data);
      pushHistory(data);

      setConsecutiveHigh((prev) => {
        if (data.risk === 'High' || data.risk === 'Critical') {
          return prev + 1;
        }
        return 0;
      });
    });

    socket.on('connect_error', () => {
      setErrorMsg('Cannot reach backend server. Is it running?');
    });

    return () => {
      socket.off('verdict');
      socket.off('connect_error');
    };
  }, []);

  const recordChunk = () => {
    if (!streamRef.current) return;
    const recorder = new MediaRecorder(streamRef.current);
    let chunks = [];

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'audio/webm' });
      socket.emit('audio_chunk', blob);
    };

    recorder.start();
    setTimeout(() => recorder.stop(), 6000);
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      setIsRecording(true);
      setErrorMsg(null);
      setHistory([]);
      startTimeRef.current = Date.now();
      recordChunk();
      intervalRef.current = setInterval(recordChunk, 6000);
    } catch (err) {
      setErrorMsg('Microphone access denied or unavailable.');
    }
  };

  const stopRecording = () => {
    clearInterval(intervalRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
    }
    setIsRecording(false);
    setConsecutiveHigh(0);
  };

  const showAlert = consecutiveHigh >= 2;
  const style = verdict ? riskStyles[verdict.risk] || riskStyles.Verify : null;
  const scorePct = verdict ? Math.round((verdict.score || verdict.p_aasist_spoof || 0) * 100) : 0;
  const det = verdict && verdict.detections ? verdict.detections : null;

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'radial-gradient(1200px 600px at 50% -100px, #16233f 0%, #0b1020 55%, #070b15 100%)',
        color: '#e6edf3',
        fontFamily: "Inter, -apple-system, 'Segoe UI', sans-serif",
        padding: '40px 20px 60px',
      }}
    >
      <div style={{ maxWidth: '820px', margin: '0 auto' }}>

        {/* ---------- Header ---------- */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '28px' }}>
          <div>
            <div style={{ fontSize: '13px', letterSpacing: '2px', color: '#7d8590', fontWeight: 600 }}>
              SIH · CYBER SECURITY
            </div>
            <h1 style={{ margin: '6px 0 0', fontSize: '26px', fontWeight: 700, letterSpacing: '0.5px' }}>
              Voice Clone Detector
            </h1>
          </div>
          {isRecording && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#e74c3c', fontWeight: 700, fontSize: '14px' }}>
              <span
                style={{
                  width: '10px', height: '10px', borderRadius: '50%', background: '#e74c3c',
                  boxShadow: '0 0 12px #e74c3c', animation: 'pulse 1.2s infinite',
                }}
              />
              MONITORING
            </div>
          )}
        </div>

        {/* ---------- Control ---------- */}
        <button
          onClick={isRecording ? stopRecording : startRecording}
          style={{
            width: '100%',
            padding: '16px',
            fontSize: '16px',
            fontWeight: 700,
            letterSpacing: '1px',
            borderRadius: '12px',
            cursor: 'pointer',
            border: 'none',
            color: '#fff',
            background: isRecording
              ? 'linear-gradient(135deg, #b3261e, #e74c3c)'
              : 'linear-gradient(135deg, #2048c9, #2f6fed)',
            boxShadow: '0 6px 24px rgba(47,111,237,0.35)',
          }}
        >
          {isRecording ? '■ STOP MONITORING' : '● START MONITORING'}
        </button>

        {errorMsg && (
          <div style={{
            marginTop: '16px', padding: '12px', borderRadius: '10px',
            background: 'rgba(231,76,60,0.12)', color: '#ff6b5e', border: '1px solid #7a1f18',
            fontWeight: 600,
          }}>
            ⚠ {errorMsg}
          </div>
        )}

        {/* ---------- Risk gauge ---------- */}
        {verdict && !errorMsg && style && (
          <div
            style={{
              marginTop: '22px',
              padding: '28px',
              borderRadius: '16px',
              background: style.bg,
              border: `1px solid ${style.border}`,
              boxShadow: `0 0 46px ${style.glow}`,
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: '13px', letterSpacing: '2px', color: '#8b949e', fontWeight: 600 }}>
              CURRENT WINDOW · {history.length > 0 ? history[history.length - 1].t : '--:--'}
            </div>
            <div style={{ fontSize: '44px', fontWeight: 800, color: style.color, margin: '10px 0 4px' }}>
              {verdict.risk.toUpperCase()}
            </div>
            <div style={{ fontFamily: fontMono, fontSize: '30px', fontWeight: 700, color: '#fff' }}>
              {(verdict.p_aasist_spoof * 100).toFixed(1)}%
            </div>
            <div style={{ fontSize: '13px', color: '#8b949e', marginTop: '2px' }}>
              spoof probability
            </div>

            <div
              style={{
                marginTop: '18px', height: '10px', borderRadius: '6px',
                background: 'rgba(255,255,255,0.10)', overflow: 'hidden',
              }}
            >
              <div
                style={{
                  height: '100%', borderRadius: '6px',
                  background: style.color, width: `${scorePct}%`,
                  transition: 'width 0.6s ease',
                }}
              />
            </div>

            {verdict.action && (
              <div style={{ marginTop: '16px', fontSize: '15px', fontWeight: 700, color: style.color }}>
                {verdict.action}
              </div>
            )}
          </div>
        )}

        {/* ---------- Detector meters ---------- */}
        {det && !errorMsg && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px', marginTop: '20px' }}>
            {[
              { label: 'AASIST', v: det.aasist },
              { label: 'SSL', v: det.ssl },
              { label: 'REPLAY', v: det.replay },
            ].map((m) => (
              <div
                key={m.label}
                style={{
                  padding: '14px 16px', borderRadius: '12px',
                  background: '#111726', border: '1px solid #262d3a',
                }}
              >
                <div style={{ fontSize: '11px', letterSpacing: '1px', color: '#7d8590', fontWeight: 600 }}>
                  {m.label}
                </div>
                <div style={{ fontFamily: fontMono, fontSize: '20px', fontWeight: 700, margin: '6px 0 8px' }}>
                  {(m.v * 100).toFixed(1)}%
                </div>
                <div style={{ height: '6px', borderRadius: '4px', background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${Math.round(Math.min(1, Math.max(0, m.v)) * 100)}%`,
                      background: m.v > 0.5 ? '#e74c3c' : m.v > 0.2 ? '#f1c40f' : '#2ecc71',
                      transition: 'width 0.5s ease',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ---------- Alert banner ---------- */}
        {showAlert && !errorMsg && (
          <div
            style={{
              marginTop: '20px', padding: '14px 18px', borderRadius: '12px',
              background: 'rgba(231,76,60,0.14)', border: '1px solid #7a1f18',
              color: '#ff6b5e', fontWeight: 700, textAlign: 'center',
            }}
          >
            🚨 Sustained high risk — recommend call-back, MFA, or supervisor escalation.
          </div>
        )}

        {/* ---------- Timeline strip ---------- */}
        {history.length > 0 && (
          <div style={{ marginTop: '22px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <h3 style={{ margin: 0, fontSize: '14px', letterSpacing: '1px', color: '#7d8590' }}>
                SESSION TIMELINE
              </h3>
              <span style={{ fontFamily: fontMono, fontSize: '12px', color: '#7d8590' }}>
                {history.length} window{history.length === 1 ? '' : 's'} · 6s each
              </span>
            </div>

            <div
              style={{
                display: 'flex', flexWrap: 'wrap', gap: '8px',
                background: '#0f1522', border: '1px solid #262d3a',
                borderRadius: '14px', padding: '14px',
              }}
            >
              {history.map((h, i) => (
                <div
                  key={i}
                  title={`${h.t} · ${h.risk} · ${h.pct}%`}
                  style={{
                    padding: '8px 12px', borderRadius: '9px',
                    background: 'rgba(255,255,255,0.04)',
                    border: `1px solid ${h.risk === 'Critical' || h.risk === 'High' ? '#7a1f18' : '#262d3a'}`,
                    minWidth: '74px', textAlign: 'center',
                    // @ts-ignore
                    boxShadow: h.risk === 'Critical' ? '0 0 14px rgba(231,76,60,0.35)' : 'none',
                  }}
                >
                  <div style={{ fontFamily: fontMono, fontSize: '11px', color: '#8b949e' }}>{h.t}</div>
                  <div style={{ fontSize: '15px', fontWeight: 800, color: h.color }}>{h.risk.toUpperCase()}</div>
                  <div style={{ fontFamily: fontMono, fontSize: '11px', color: '#8b949e' }}>{h.pct}%</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <style>{`@keyframes pulse { 0%,100% { opacity: 1 } 50% { opacity: 0.25 } }`}</style>
      </div>
    </div>
  );
}

export default App;