import { Component, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App.jsx';
import { ErrorScreen } from './components/System.jsx';
import { BrowserRouter } from 'react-router-dom';

class Boundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    // roteador próprio: o erro pode ter derrubado o roteador principal
    return this.state.error ? <BrowserRouter><ErrorScreen kind="erro" detail={this.state.error.stack || this.state.error.message} onRetry={() => location.reload()} /></BrowserRouter> : this.props.children;
  }
}

createRoot(document.getElementById('root')).render(<StrictMode><Boundary><App /></Boundary></StrictMode>);
