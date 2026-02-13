# Yark Relay

A lightweight proxy relay for [Yark](https://yark.me) that forwards Gemini API requests through Cloudflare Workers, enabling BYOK (Bring Your Own Key) users in restricted regions.

- `/gemini/*` → Google AI Studio API
- `/vertex/*` → Vertex AI API

API keys are passed through as-is — the relay does not store or inspect them.

## Self-host

### Cloudflare Workers

```bash
bun install && bun run deploy
```

### Docker

```bash
docker build -t yark-relay . && docker run -p 3000:3000 yark-relay
```

## License

MIT
