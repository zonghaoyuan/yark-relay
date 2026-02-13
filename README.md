# Yark Relay

A lightweight proxy relay for Gemini API requests. Helps users in regions with restricted access to use Yark's BYOK (Bring Your Own Key) mode.

## How It Works

Yark Relay forwards Gemini API requests through Cloudflare's global edge network:

- `/gemini/*` → `https://generativelanguage.googleapis.com/*` (Google AI Studio)
- `/vertex/*` → `https://aiplatform.googleapis.com/*` (Vertex AI)

The relay does not store or inspect API keys or request content. Your Gemini API key is passed through as-is.

## Deployment

### Cloudflare Workers (Recommended)

```bash
bun install
bun run deploy
```

### Docker (Self-hosted)

```bash
docker build -t yark-relay .
docker run -p 3000:3000 yark-relay
```

### Local Development

```bash
bun install
bun run dev        # Cloudflare Workers local dev
bun run dev:node   # Node/Bun server
```

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `RATE_LIMIT_RPM` | No | `5` | Max requests per minute per IP |
| `PORT` | No | `4000` | Server port (Node/Docker only) |

## License

MIT
