/**
 * Last line of defence: if any part of a page crashes while rendering, show WHAT
 * failed (message + where) instead of a black screen. The error is still logged
 * to the console by React — nothing is hidden or swallowed.
 */
import { Component } from 'react';

export default class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, info: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    this.setState({ info });
    console.error('[app] Page crashed:', error, info?.componentStack);
  }

  render() {
    const { error, info } = this.state;
    if (!error) return this.props.children;
    const where = (info?.componentStack || '').trim().split('\n').slice(0, 4).join('\n');
    return (
      <div role="alert" style={{ minHeight: '100vh', background: '#0b1020', color: '#e2e8f0', padding: '40px', fontFamily: 'system-ui, sans-serif' }}>
        <h1 style={{ fontSize: 22, margin: '0 0 12px' }}>The page hit an error</h1>
        <p style={{ color: '#fca5a5', margin: '0 0 16px' }}>{String(error?.message || error)}</p>
        {where && <pre style={{ fontSize: 12, color: '#94a3b8', whiteSpace: 'pre-wrap' }}>{where}</pre>}
        <p style={{ color: '#cbd5e1' }}>
          Try reloading. If it keeps happening after an update, restart the server: run STOP.bat (or close the START.bat window), then START.bat.
        </p>
        <button type="button" onClick={() => window.location.reload()} style={{ marginTop: 8, padding: '8px 16px', borderRadius: 8, border: '1px solid #334155', background: '#1e293b', color: '#e2e8f0', cursor: 'pointer' }}>
          Reload page
        </button>
      </div>
    );
  }
}
