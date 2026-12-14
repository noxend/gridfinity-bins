# Gridfinity Generator

A web configurator for stackable Gridfinity bins with a snap-on lid, and for the baseplates they
stand in. Pick the size and the options, turn the parts around in 3D, and download a Bambu Studio
project with each part on its own plate.

![The configurator in Safari](docs/images/configurator.png)

## Printed

![A printed 1 by 1 bin with its lid held up in front of the configurator, and bins with lids and labels on a printed baseplate in a storage box](docs/images/printed.webp)

## What it does

- Bins 1 to 6 cells wide and deep and 2 to 8 units tall, with standard feet for any Gridfinity
  baseplate. Bins stack on each other.
- A cell size from the standard 42 mm up to 60 mm, for a baseplate of that size; a larger cell
  allows fewer cells.
- A lid that snaps on with a flap down each side, and a grid of Gridfinity sockets to glue on it,
  so a smaller bin stands on the lid.
- Dividers that slide into ribs between the cells, held at the top by short slots under the lid,
  a shelf for 12 mm label tape, and a scoop on the front wall.
- Fit an object: type its outside size and get the smallest bin that holds it under the lid.
- Baseplates for a drawer: type the space to fill, the corner radius and the cell size. Whole cells
  fill it, with what is left over as an even border. The plate is an open frame, the cells open
  to the bottom; a border wide enough is opened too, to a rim, a wall along the grid and a rib on
  each grid line. A plate too large for the 256 mm bed is cut on cell lines into pieces, held
  together by clips pressed on from above over the seams, one on each cell a seam runs through.
  With springs on, the size is the drawer's inside: the plate is 0.5 mm in from each wall, and the
  rim of an open border, between two ribs on a straight edge, is a beam held at one rib whose
  free end leans out 0.75 mm past the wall. A side can be up to 1000 mm, the area up to that of
  a 700 × 700 mm square.
- A 3MF for Bambu Studio, set up for a 256 × 256 mm bed, a 0.4 mm nozzle and white PLA: the bin,
  the lid upside down, the grid and the dividers on their own plates; for a baseplate, each
  piece on its own plate, named by its place (A1, B1, A2), and the clips standing on an end.
- Every build is kept on the server, so a configuration built before opens at once.

## Layout

- `packages/model`: the bin, the lid, the grid frame, the dividers and the baseplate, built with
  replicad.
- `apps/server`: the API, which builds a configuration and serves its 3MF, and the page.
- `apps/web`: the page, in React with HeroUI and three.js.

## Running it

Node 24 or newer.

```bash
npm install
npm run typecheck
npm run lint
npm test
npm run dev     # the server and Vite on http://localhost:5173, /api proxied to it
npm run build   # the page into apps/web/dist
npm start -w @gridfinity-bins/server                  # 127.0.0.1:8765, PORT, HOST, DATA
```

`compose.yml` runs it in one container on port 3020. `VITE_SITE_URL` in `apps/web/.env` is the
address the page, `robots.txt` and `sitemap.xml` give as the site's own.

## Credits

- [Gridfinity](https://gridfinity.xyz/): the modular storage system by Zack Freedman.
- [Gridfinity Stackable Bin with Lid](https://makerworld.com/en/models/792205) by
  [Louis](https://makerworld.com/en/@louisdesigns) on MakerWorld, where the idea of a lid under
  the rim comes from.
