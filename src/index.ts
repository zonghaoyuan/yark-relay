import { Hono } from "hono"
import { cors } from "hono/cors"

interface Env {
  RELAY_SECRET?: string
  RATE_LIMIT_RPM?: string
}

const app = new Hono<{ Bindings: Env }>()

app.use(cors())

// Disable response buffering for streaming
app.use(async (c, next) => {
  await next()
  c.res.headers.set("X-Accel-Buffering", "no")
})

// Health check
app.get("/", (c) => c.text("Yark Relay is running"))
app.get("/health", (c) => c.json({ status: "ok" }))

// Proxy route definitions
const routes: { prefix: string; target: string }[] = [
  {
    prefix: "/gemini/",
    target: "https://generativelanguage.googleapis.com/",
  },
  {
    prefix: "/vertex/",
    target: "https://aiplatform.googleapis.com/",
  },
]

// Rate limiting state (per-isolate, best-effort in Workers)
const ipRequestCounts = new Map<string, { count: number; resetAt: number }>()

function checkRateLimit(ip: string, rpm: number): boolean {
  const now = Date.now()
  const entry = ipRequestCounts.get(ip)

  if (!entry || now >= entry.resetAt) {
    ipRequestCounts.set(ip, { count: 1, resetAt: now + 60_000 })
    return true
  }

  if (entry.count >= rpm) {
    return false
  }

  entry.count++
  return true
}

// Clean up stale entries periodically (keep map from growing unbounded)
function cleanupRateLimits() {
  const now = Date.now()
  for (const [ip, entry] of ipRequestCounts) {
    if (now >= entry.resetAt) {
      ipRequestCounts.delete(ip)
    }
  }
}

// Build filtered headers for upstream request
function buildUpstreamHeaders(req: Request): Headers {
  const headers = new Headers()

  req.headers.forEach((value, key) => {
    const k = key.toLowerCase()
    // Skip CDN/proxy injected headers and relay-specific headers
    if (
      k.startsWith("cf-") ||
      k.startsWith("x-forwarded-") ||
      k.startsWith("cdn-") ||
      k === "x-real-ip" ||
      k === "host" ||
      k === "x-relay-key"
    ) {
      return
    }
    headers.set(key, value)
  })

  return headers
}

// Main proxy handler for all non-matched routes
app.all("*", async (c) => {
  const url = new URL(c.req.url)

  // Find matching route
  const route = routes.find((r) => url.pathname.startsWith(r.prefix))
  if (!route) {
    return c.text("Not Found", 404)
  }

  // Authenticate with shared secret
  const secret = c.env.RELAY_SECRET
  if (secret) {
    const relayKey = c.req.header("X-Relay-Key")
    if (relayKey !== secret) {
      return c.text("Forbidden", 403)
    }
  }

  // Rate limiting
  const ip = c.req.header("CF-Connecting-IP") || c.req.header("X-Real-IP") || "unknown"
  const rpm = parseInt(c.env.RATE_LIMIT_RPM || "30", 10)
  if (!checkRateLimit(ip, rpm)) {
    return c.text("Rate limit exceeded", 429)
  }

  // Periodic cleanup
  if (Math.random() < 0.01) {
    cleanupRateLimits()
  }

  // Build upstream URL
  const upstreamPath = url.pathname.slice(route.prefix.length)
  const targetUrl = `${route.target}${upstreamPath}${url.search}`

  // Build headers
  const headers = buildUpstreamHeaders(c.req.raw)
  headers.set("host", new URL(route.target).hostname)

  // Forward request with timeout
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 60_000)

  try {
    const res = await fetch(targetUrl, {
      method: c.req.method,
      headers,
      body: c.req.raw.body,
      signal: controller.signal,
      // @ts-expect-error - required for streaming request bodies
      duplex: "half",
    })
    clearTimeout(timeoutId)

    return new Response(res.body, {
      status: res.status,
      headers: res.headers,
    })
  } catch (error) {
    clearTimeout(timeoutId)
    if (controller.signal.aborted) {
      return c.text("Gateway Timeout", 504)
    }
    return c.text("Bad Gateway", 502)
  }
})

export default app
