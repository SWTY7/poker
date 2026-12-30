import { parentPort, workerData } from 'node:worker_threads'
import { fillBoard, TableTrainer, type BoardPool, type Tables } from '../src/gto/holdem/table-trainer'
import { createRng } from '../src/utils/random'

/** One of the threads of scripts/train-table.ts. All of them learn into the same tables. */
const { pool, tables, index, workers, seed } = workerData as {
  pool: BoardPool
  tables: Tables
  index: number
  workers: number
  seed: number
}
const trainer = new TableTrainer(pool, tables, seed + index * 7919)

parentPort!.on('message', (job: { kind: 'boards' } | { kind: 'train'; until: number }) => {
  if (job.kind === 'boards') {
    for (let i = index; i < pool.count; i += workers) fillBoard(pool, i, createRng(seed * 31 + i))
    parentPort!.postMessage(0)
    return
  }
  let hands = 0
  while (Date.now() < job.until) {
    for (let i = 0; i < 50; i++) trainer.iterate()
    hands += 50
  }
  parentPort!.postMessage(hands)
})
