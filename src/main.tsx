import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/fraunces/opsz.css'
import '@fontsource-variable/manrope/wght.css'
import './styles/tokens.css'
import './styles/components.css'
import './index.css'
import './home/home.css'
import App from './App.tsx'
import { initNav } from './nav'
import { initPwa } from './pwa'

initPwa()
initNav()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
