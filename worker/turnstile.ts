type TurnstileEnv = {
  TURNSTILE_SITE_KEY?: string
  TURNSTILE_SECRET_KEY?: string
}

export function turnstileConfig(env: TurnstileEnv): Response {
  if (Boolean(env.TURNSTILE_SITE_KEY) !== Boolean(env.TURNSTILE_SECRET_KEY)) {
    return Response.json({ error: 'CHALLENGE_UNAVAILABLE' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
  return Response.json({ siteKey: env.TURNSTILE_SITE_KEY || null }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function verifyTurnstile(request: Request, env: TurnstileEnv, token: unknown): Promise<Response | null> {
  if (!env.TURNSTILE_SITE_KEY && !env.TURNSTILE_SECRET_KEY) return null
  const fail = (status: number, error: string) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } })
  if (!env.TURNSTILE_SITE_KEY || !env.TURNSTILE_SECRET_KEY) return fail(503, 'CHALLENGE_UNAVAILABLE')
  if (typeof token !== 'string' || !token || token.length > 2048) return fail(400, 'CHALLENGE_REQUIRED')

  try {
    const data = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token })
    const ip = request.headers.get('CF-Connecting-IP')
    if (ip) data.set('remoteip', ip)
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', body: data, signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) return fail(503, 'CHALLENGE_UNAVAILABLE')
    const result = await response.json() as { success?: boolean; hostname?: string; action?: string }
    if (!result.success || result.hostname !== new URL(request.url).hostname || result.action !== 'login') {
      return fail(400, 'CHALLENGE_INVALID')
    }
    return null
  } catch {
    return fail(503, 'CHALLENGE_UNAVAILABLE')
  }
}
