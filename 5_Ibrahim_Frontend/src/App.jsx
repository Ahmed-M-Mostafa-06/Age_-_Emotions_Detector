import StudioApp from './StudioApp.jsx';
import Home from './pages/Home.jsx';
import HologramPage from './pages/HologramPage.jsx';
import HologramView from './components/HologramView.jsx';

/**
 * Routes (no router library needed):
 *   /hologram          → single-plate hologram box display (tablet lying on the MDF box)
 *   /?view=hologram    → single-plate hologram stage (earlier box design, same device)
 *   /?classic=1        → previous single-page layout
 *   everything else    → desktop app (sidebar: Analyze · AI Assistant · Hologram Studio · System)
 */
export default function App() {
  const path = window.location.pathname.replace(/\/+$/, '');
  if (path === '/hologram') return <HologramPage />;
  const view = new URLSearchParams(window.location.search).get('view');
  if (view === 'hologram') return <HologramView standalone />;
  if (new URLSearchParams(window.location.search).has('classic')) return <Home />;
  return <StudioApp />;
}
