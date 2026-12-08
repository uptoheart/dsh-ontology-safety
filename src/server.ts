import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createPluginServer, type RouteDef } from 'dsh-ontology/engine'
import { SAFETY_ROUTES } from './safety/routes.js'
import { AI_ROUTES } from './ai/routes.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

let dshCtx: Record<string, unknown> | null = null
export function setDshCtx(ctx: Record<string, unknown>): void { dshCtx = ctx }
export function getDshCtx(): Record<string, unknown> | null { return dshCtx }

const routes: RouteDef[] = [...SAFETY_ROUTES, ...AI_ROUTES]

export function startServer(port = 17350): Promise<{ url: string; close: () => Promise<void> }> {
  return createPluginServer({
    id: 'dsh-ontology-safety',
    port,
    htmlPath: resolve(__dirname, 'ui.html'),
    routes,
  })
}
