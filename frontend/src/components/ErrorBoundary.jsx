import React from 'react';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '20px', background: '#fee', color: '#c00', zIndex: 9999, position: 'absolute', top: 0, left: 0, right: 0 }}>
          <h3>Widget Error</h3>
          <pre style={{ fontSize: '11px', whiteSpace: 'pre-wrap' }}>{this.state.error?.toString()}</pre>
          <button onClick={() => this.setState({ hasError: false })}>Dismiss</button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
