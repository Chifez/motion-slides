import { z } from 'zod'

export const SUPPORTED_MCP_PROTOCOL_VERSIONS = ['2025-03-26', '2024-11-05'] as const

export const jsonRpcRequestSchema = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string(), z.number(), z.null()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
})

export type JsonRpcRequest = z.infer<typeof jsonRpcRequestSchema>

export function jsonRpcResult(id: JsonRpcRequest['id'], result: unknown) {
  return { jsonrpc: '2.0' as const, id: id ?? null, result }
}

export function jsonRpcError(id: JsonRpcRequest['id'], code: number, message: string, data?: unknown) {
  return { jsonrpc: '2.0' as const, id: id ?? null, error: { code, message, ...(data === undefined ? {} : { data }) } }
}

export function negotiateProtocolVersion(requested: unknown): typeof SUPPORTED_MCP_PROTOCOL_VERSIONS[number] {
  return SUPPORTED_MCP_PROTOCOL_VERSIONS.includes(requested as typeof SUPPORTED_MCP_PROTOCOL_VERSIONS[number])
    ? requested as typeof SUPPORTED_MCP_PROTOCOL_VERSIONS[number]
    : SUPPORTED_MCP_PROTOCOL_VERSIONS[0]
}
