import { fileURLToPath } from 'node:url'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { createApp } from './app.ts'
import { createBuilds } from './build.ts'

const port = Number(process.env.PORT ?? 8765)
const hostname = process.env.HOST ?? '127.0.0.1'
const data = process.env.DATA ?? 'data'
const page = fileURLToPath(new URL('../../web/dist', import.meta.url))

const app = createApp(createBuilds(data))
app.use('*', serveStatic({ root: page }))

serve({ fetch: app.fetch, port, hostname }, (info) => {
  console.log(`http://${info.address}:${info.port}, builds in ${data}, page from ${page}`)
})
