import ELK from 'elkjs/lib/elk.bundled.js'

type ElkLayoutEngine = InstanceType<typeof ELK>

let readyEngine: ElkLayoutEngine | undefined

async function initializeEngine(): Promise<ElkLayoutEngine> {
  // elk.bundled uses a timer-backed in-process worker. Constructing it while a
  // Cloudflare module is being evaluated can leave its asynchronous algorithm
  // registration outside a request context. Create it lazily inside a request
  // and wait for a worker round-trip before submitting any layouts.
  const engine = new ELK({ algorithms: ['layered'] })
  const algorithms = await engine.knownLayoutAlgorithms()
  const layeredRegistered = algorithms.some(algorithm =>
    algorithm.id === 'org.eclipse.elk.layered' || algorithm.id === 'layered',
  )

  if (!layeredRegistered) {
    throw new Error('ELK initialization failed: the layered layout algorithm was not registered')
  }

  return engine
}

export async function getElkLayoutEngine(): Promise<ElkLayoutEngine> {
  // Cache only the already-initialized engine, never an in-flight Promise whose
  // setTimeout callback belongs to another Cloudflare Worker request context.
  if (readyEngine) return readyEngine
  const engine = await initializeEngine()
  readyEngine = engine
  return engine
}
