import { z } from 'zod';

const nonBlankString = z.string().regex(/\S/, 'Must contain a non-whitespace character.');

const nodeSchema = z.strictObject({
  id: nonBlankString,
  type: z.enum(['chat_input', 'ai.llm', 'chat_output']),
  version: z.literal(1),
  position: z.strictObject({ x: z.number(), y: z.number() }).optional(),
  // Run validateNodeConfigs after this structural check, using original configSchema files.
  // This structural step preserves config without defaults, coercion or invented fields.
  config: z.record(z.string(), z.json()),
});

const edgeSchema = z.strictObject({
  id: nonBlankString,
  source: nonBlankString,
  target: nonBlankString,
  sourceHandle: nonBlankString,
  targetHandle: nonBlankString,
});

// TODO(C02-NODES): Enforce one node of each type and unique node IDs.
// TODO(C02-EDGES): Check endpoints and ports from original contracts, direction and cycles.
// TODO(C02-POLICY): Reject api_key separately without changing original configSchema files.
// Structural success is not full validation; keep HTTP endpoints stubbed until all steps exist.
export const workflowSchema = z.strictObject({
  schema_version: z.literal(1),
  nodes: z.array(nodeSchema),
  edges: z.array(edgeSchema),
});

export type WorkflowGraph = z.infer<typeof workflowSchema>;
