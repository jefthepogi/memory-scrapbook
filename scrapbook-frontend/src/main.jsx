import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './tailwind.css' // Tailwind utilities
import './index.scss'   // custom SCSS (main styling)
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
