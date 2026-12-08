import type { IncomingMessage, ServerResponse } from 'node:http'
import { readJsonBody, sendJson, type RouteDef } from 'dsh-ontology/engine'
import { parseDocument, reasonIncident, verifyResult } from './service.js'

const ok = (res: ServerResponse, data: unknown): void => sendJson(res, 200, { success: true, data })
const fail = (res: ServerResponse, code: number, message: string): void =>
  sendJson(res, code, { success: false, message })

async function apiAiParse(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let body: { text?: unknown } = {}
  try { body = await readJsonBody(req) as typeof body } catch { fail(res, 400, 'invalid JSON'); return }
  try {
    ok(res, await parseDocument(String(body.text ?? '')))
  } catch (err) {
    fail(res, 400, err instanceof Error ? err.message : String(err))
  }
}

async function apiAiReason(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let body: { incidentId?: unknown; extra?: unknown } = {}
  try { body = await readJsonBody(req) as typeof body } catch { fail(res, 400, 'invalid JSON'); return }
  const incidentId = typeof body.incidentId === 'string' ? body.incidentId.trim() : ''
  if (!incidentId) { fail(res, 400, 'incidentId required'); return }
  try {
    ok(res, await reasonIncident(incidentId, typeof body.extra === 'string' ? body.extra : undefined))
  } catch (err) {
    fail(res, 400, err instanceof Error ? err.message : String(err))
  }
}

async function apiAiVerify(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let body: { incidentId?: unknown; hypotheses?: unknown } = {}
  try { body = await readJsonBody(req) as typeof body } catch { fail(res, 400, 'invalid JSON'); return }
  const incidentId = typeof body.incidentId === 'string' ? body.incidentId.trim() : ''
  if (!incidentId) { fail(res, 400, 'incidentId required'); return }
  try {
    const hypotheses = Array.isArray(body.hypotheses) ? body.hypotheses : undefined
    ok(res, await verifyResult(incidentId, hypotheses))
  } catch (err) {
    fail(res, 400, err instanceof Error ? err.message : String(err))
  }
}

export const AI_ROUTES: RouteDef[] = [
  { method: 'POST', pattern: /^\/api\/safety\/ai\/parse$/, handler: apiAiParse },
  { method: 'POST', pattern: /^\/api\/safety\/ai\/reason$/, handler: apiAiReason },
  { method: 'POST', pattern: /^\/api\/safety\/ai\/verify$/, handler: apiAiVerify },
]
