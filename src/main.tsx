import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'
import './index.css'

window.addEventListener('error', (event) => {
  console.error('[Global Error]', event.message, event.filename, event.lineno, event.error)
})

window.addEventListener('unhandledrejection', (event) => {
  console.error('[Unhandled Promise Rejection]', event.reason)
})

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      retry: 1,
    },
  },
})

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: Error | null; errorInfo: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: null, errorInfo: '' }
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error, errorInfo: error.stack || '' }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('[ErrorBoundary]', error, errorInfo.componentStack)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '40px', fontFamily: 'sans-serif', maxWidth: '800px', margin: '0 auto' }}>
          <h1 style={{ color: '#ef4444' }}>应用出错了</h1>
          <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '20px', marginTop: '20px' }}>
            <h3 style={{ color: '#dc2626', marginTop: 0 }}>错误信息:</h3>
            <pre style={{ background: '#fff', padding: '16px', borderRadius: '4px', overflow: 'auto', fontSize: '13px', lineHeight: '1.5' }}>
              {this.state.error?.toString()}
            </pre>
            {this.state.errorInfo && (
              <>
                <h3 style={{ color: '#dc2626' }}>调用栈:</h3>
                <pre style={{ background: '#fff', padding: '16px', borderRadius: '4px', overflow: 'auto', fontSize: '12px', lineHeight: '1.4', maxHeight: '400px' }}>
                  {this.state.errorInfo}
                </pre>
              </>
            )}
          </div>
          <button
            onClick={() => window.location.reload()}
            style={{ padding: '12px 24px', marginTop: '20px', cursor: 'pointer', background: '#3b82f6', color: 'white', border: 'none', borderRadius: '6px', fontSize: '14px' }}
          >
            重新加载
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

console.log('[main.tsx] Starting app...')

try {
  const rootElement = document.getElementById('root')
  console.log('[main.tsx] Root element:', rootElement ? 'found' : 'NOT FOUND')

  if (rootElement) {
    const root = ReactDOM.createRoot(rootElement)
    console.log('[main.tsx] React root created')

    root.render(
      <React.StrictMode>
        <ErrorBoundary>
          <QueryClientProvider client={queryClient}>
            <HashRouter>
              <App />
            </HashRouter>
          </QueryClientProvider>
        </ErrorBoundary>
      </React.StrictMode>
    )
    console.log('[main.tsx] App rendered successfully')
  } else {
    console.error('[main.tsx] Root element not found!')
    document.body.innerHTML = '<h1 style="padding:40px">错误：找不到 #root 元素</h1>'
  }
} catch (error) {
  console.error('[main.tsx] Failed to render:', error)
  document.body.innerHTML = `<h1 style="padding:40px">应用启动失败</h1><pre style="background:#f5f5f5;padding:20px">${String(error)}</pre>`
}
