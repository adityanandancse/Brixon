import { Hono } from 'hono'

// Stub Worker. Full server-side quote PDF generation lands in Phase 13.

const app = new Hono()

app.get('/health', (c) => c.json({ ok: true }))

app.post('/generate', (c) => c.json({ error: 'not_implemented', phase: 13 }, 501))

app.notFound((c) => c.json({ error: 'not_found' }, 404))

export default app
