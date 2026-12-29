import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import reportWebVitals from './reportWebVitals';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error('UI CRASH:', error, info);
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 9999, background: '#1a0a0a', color: '#ff7d8e',
          fontFamily: 'Menlo, monospace', padding: '40px', fontSize: '14px', overflow: 'auto',
        }}>
          <h2 style={{ marginTop: 0 }}>UI ERROR — app stopped to avoid white screen</h2>
          <pre style={{ whiteSpace: 'pre-wrap', border: '1px solid #ff4d6d', padding: '16px', borderRadius: '10px' }}>
            {String(this.state.error && (this.state.error.stack || this.state.error.message))}
          </pre>
          <button onClick={() => { sessionStorage.setItem('vcd_reload', '1'); window.location.reload(); }}
            style={{ padding: '12px 20px', cursor: 'pointer', marginTop: '12px' }}>
            Reload UI
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);

reportWebVitals();