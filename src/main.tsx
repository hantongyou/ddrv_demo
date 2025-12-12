import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { initQuillTable } from './utils/quillTableInit'

// 在应用启动时初始化表格模块
initQuillTable()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

