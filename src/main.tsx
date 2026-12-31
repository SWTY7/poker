import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/fonts.css'
import './styles/quiet.css'
import './styles/screens.css'
import './styles/table.css'
import './styles/first-seat.css'
import App from './App.tsx'
import { applyMode, loadMode, watchSystemMode } from './game/settings'
import { UpdateBanner } from './ui/UpdateBanner'
import { registerServiceWorker } from './pwa/register'

applyMode(loadMode())
watchSystemMode()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <UpdateBanner />
  </StrictMode>,
)

registerServiceWorker()
