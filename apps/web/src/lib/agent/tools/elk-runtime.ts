import type ELKConstructor from 'elkjs/lib/elk.bundled.js'

type ElkLayoutEngine = InstanceType<typeof ELKConstructor>

let readyEngine: ElkLayoutEngine | undefined

async function initializeEngine(): Promise<ElkLayoutEngine> {
  // elkjs ships a ~2.6 MB GWT-compiled bundle that evaluates eagerly on import. Importing it
  // on demand keeps it out of every Worker cold start (pages, auth, sync) and only pays the
  // cost when a diagram is actually laid out.
  const { default: ELK } = await import('elkjs/lib/elk.bundled.js')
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
