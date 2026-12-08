import { startServer, setDshCtx } from './server.js'

/** 独立启动安全根因 UI 服务（联调 / 截图用） */
const port = Number(process.env.DSH_SAFETY_PORT ?? 17350)
startServer(port)
  .then(({ url }) => {
    setDshCtx({ dshOntology: { apiVersion: 1 } })
    console.log(`[dsh-ontology-safety] standalone server: ${url}`)
  })
  .catch(err => {
    console.error('[dsh-ontology-safety] standalone start failed:', err)
    process.exitCode = 1
  })
