import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { validator } from 'hono/validator'
import { BusyError, checked, type Builds } from './build.ts'

/**
 * The API:
 *   POST /api/build                  {"kind": "bin", "nx", "ny", "units", "pitch", "label",
 *                                    "scoop", "lid", "frame", "dividers"}, kind and pitch
 *                                    optional, or {"kind": "baseplate", "width", "depth",
 *                                    "radius", "pitch"}, radius and pitch optional
 *                                    -> the build, made or read back; 503 while the
 *                                    queue of builds is full
 *   POST /api/lookup                 a configuration, as for /api/build
 *                                    -> its build when the current code built it, or null
 *   GET  /api/builds/:id/file        the Bambu Studio project
 *   GET  /api/builds/:id/stl/:stem   one part's STL, for the page's 3D view
 */
export const createApp = (builds: Builds): Hono => {
  const app = new Hono()

  const config = validator('json', (value, c) => {
    try {
      return checked(value)
    } catch (error) {
      return c.json({ error: (error as Error).message }, 400)
    }
  })

  // A configuration is a few dozen bytes; anything larger is refused before it is read.
  const small = bodyLimit({
    maxSize: 1024,
    onError: (c) => c.json({ error: 'body: at most 1 KB' }, 413),
  })

  app.post('/api/build', small, config, async (c) => {
    try {
      return c.json(await builds.build(c.req.valid('json')))
    } catch (error) {
      if (error instanceof BusyError) {
        return c.json({ error: error.message }, 503, { 'Retry-After': '60' })
      }
      throw error
    }
  })

  app.post('/api/lookup', small, config, (c) => {
    return c.json(builds.built(c.req.valid('json')))
  })

  app.get('/api/builds/:id/file', (c) => {
    const build = builds.find(c.req.param('id'))
    if (build === null) {
      return c.json({ error: 'not built' }, 404)
    }
    const data = readFileSync(join(builds.folder(build.id), build.filename))
    return c.body(data, 200, {
      'Content-Type': 'model/3mf',
      'Content-Disposition': `attachment; filename="${build.filename}"`,
    })
  })

  app.get('/api/builds/:id/stl/:stem', (c) => {
    const build = builds.find(c.req.param('id'))
    const stem = c.req.param('stem')
    const part = build?.parts.find((each) => each.stem === stem)
    if (build === null || part === undefined) {
      return c.json({ error: 'no such part' }, 404)
    }
    const data = readFileSync(join(builds.folder(build.id), `${part.stem}.stl`))
    return c.body(data, 200, { 'Content-Type': 'model/stl' })
  })

  app.all('/api/*', (c) => c.json({ error: 'no such endpoint' }, 404))

  app.onError((error, c) => {
    console.error(error)
    return c.json({ error: error.message }, 500)
  })

  return app
}
