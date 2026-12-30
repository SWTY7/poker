import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { build } from 'vite'
import { KEYS } from '../src/gto/holdem/table-abstraction'
import { BOARD_BYTES, newTables, type BoardPool } from '../src/gto/holdem/table-trainer'
import { packTable } from '../src/gto/holdem/table-blueprint'

/**
 * Trains the table blueprint (src/gto/holdem/table-trainer.ts) and writes the
 * file the game ships.
 *
 *   npm run train:table -- --minutes=30 --jobs=4 --boards=20000 --out=path.json
 *
 * Boards are sorted once and kept in --cache, since sorting them is slow.
 */
export default async function main(args: string[]) {
  const option = (name: string, fallback: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback
  const minutes = Number(option('minutes', '30'))
  const jobs = Number(option('jobs', '4'))
  const count = Number(option('boards', '20000'))
  const seed = Number(option('seed', '1'))
  const periods = Number(option('periods', '40'))
  const out = option('out', 'src/gto/holdem/table.json')
  // Delete the cache after changing the hand buckets (tableBucket): it can't tell.
  const cache = option('cache', join('node_modules', '.cache', `table-boards-${count}-${seed}.bin`))

  const dir = join('node_modules', '.cache', 'train-table')
  await build({
    configFile: false,
    logLevel: 'warn',
    build: { ssr: 'scripts/train-table-worker.ts', outDir: dir, emptyOutDir: false, minify: false, copyPublicDir: false, rollupOptions: { output: { entryFileNames: 'worker.mjs' } } },
  })
  const pool: BoardPool = {
    boards: new Uint8Array(new SharedArrayBuffer(count * 5)),
    buckets: new Uint8Array(new SharedArrayBuffer(count * BOARD_BYTES)),
    count,
  }
  const tables = newTables(true)
  const workers = Array.from({ length: jobs }, (_, index) => new Worker(join(process.cwd(), dir, 'worker.mjs'), { workerData: { pool, tables, index, workers: jobs, seed } }))
  const all = (job: unknown) =>
    Promise.all(
      workers.map(
        (worker) =>
          new Promise<number>((resolve, reject) => {
            worker.once('error', reject)
            worker.once('message', (done: number) => {
              worker.off('error', reject)
              resolve(done)
            })
            worker.postMessage(job)
          }),
      ),
    )

  const started = Date.now()
  if (existsSync(cache)) {
    const saved = readFileSync(cache)
    pool.boards.set(saved.subarray(0, count * 5))
    pool.buckets.set(saved.subarray(count * 5))
  } else {
    await all({ kind: 'boards' })
    writeFileSync(cache, Buffer.concat([pool.boards, pool.buckets]))
  }
  console.log(`${count} boards ready after ${Math.round((Date.now() - started) / 1000)} s; ${KEYS} situations`)

  let hands = 0
  for (let period = 1; period <= periods; period++) {
    const done = await all({ kind: 'train', until: Date.now() + (minutes * 60_000) / periods })
    hands += done.reduce((a, b) => a + b, 0)
    // Linear weighting: what was learned in period t counts t times in the end.
    if (period < periods) {
      const keep = period / (period + 1)
      for (const table of [tables.regret, tables.average]) for (let i = 0; i < table.length; i++) table[i] *= keep
    }
    if (period % 5 === 0 || period === 1 || period === periods) {
      writeFileSync(out, JSON.stringify(packTable(tables.average, { hands, seed, minutes })))
      console.log(`period ${period}/${periods}: ${(hands / 1e6).toFixed(2)}M hands, ${Math.round((Date.now() - started) / 1000)} s`)
    }
  }
  await Promise.all(workers.map((worker) => worker.terminate()))
}
