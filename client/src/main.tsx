import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import '@material-symbols/font-400/rounded.css'
import './styles/theme.css'
import './styles/global.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
