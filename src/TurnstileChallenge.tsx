import { useEffect, useRef, useState } from 'react'

type Turnstile = {
  render: (element: HTMLElement, options: {
    sitekey: string
    action: string
    theme: 'auto'
    callback: (token: string) => void
    'expired-callback': () => void
    'error-callback': () => void
    'timeout-callback': () => void
  }) => string
  remove: (id: string) => void
}

const getTurnstile = () => (window as Window & { turnstile?: Turnstile }).turnstile
let scriptPromise: Promise<Turnstile> | undefined
function loadTurnstile() {
  const existing = getTurnstile()
  if (existing) return Promise.resolve(existing)
  if (!scriptPromise) {
    scriptPromise = new Promise<Turnstile>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      script.async = true
      script.onload = () => {
        const api = getTurnstile()
        if (api) resolve(api)
        else { script.remove(); scriptPromise = undefined; reject(new Error('Turnstile unavailable')) }
      }
      script.onerror = () => { script.remove(); scriptPromise = undefined; reject(new Error('Turnstile unavailable')) }
      document.head.appendChild(script)
    })
  }
  return scriptPromise
}

export function TurnstileChallenge({ onToken, errorLabel, retryLabel }: {
  onToken: (token: string | null) => void
  errorLabel: string
  retryLabel: string
}) {
  const container = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'disabled' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    let api: Turnstile | undefined
    let widget: string | undefined
    onToken(null)
    const controller = new AbortController()
    async function start() {
      const response = await fetch('/api/auth/challenge', { cache: 'no-store', signal: controller.signal })
      if (!response.ok) throw new Error('Challenge unavailable')
      const config = await response.json() as { siteKey: string | null }
      if (cancelled) return
      if (config.siteKey === null) { setStatus('disabled'); onToken(''); return }
      if (typeof config.siteKey !== 'string' || !config.siteKey) throw new Error('Challenge unavailable')
      api = await loadTurnstile()
      if (cancelled || !container.current) return
      setStatus('ready')
      widget = api.render(container.current, {
        sitekey: config.siteKey, action: 'login', theme: 'auto',
        callback: token => { if (!cancelled) onToken(token) },
        'expired-callback': () => { if (!cancelled) onToken(null) },
        'timeout-callback': () => { if (!cancelled) onToken(null) },
        'error-callback': () => { if (!cancelled) { onToken(null); setStatus('error') } },
      })
    }
    void start().catch(() => { if (!cancelled) { onToken(null); setStatus('error') } })
    return () => { cancelled = true; controller.abort(); if (api && widget !== undefined) api.remove(widget) }
  }, [attempt, onToken])

  return <div hidden={status === 'disabled'}>
    <div ref={container} />
    {status === 'error' && <div role="alert">{errorLabel} <button type="button" onClick={() => { setStatus('loading'); setAttempt(value => value + 1) }}>{retryLabel}</button></div>}
  </div>
}
