import type { ExecutionStep } from '../compiler/executionPlan.js';

export type Usage = { inputTokens: number; outputTokens: number; totalTokens: number };
export type ChatModel = (request: {
  modelRef: string;
  system: string;
  prompt: string;
  temperature?: number;
  topP?: number;
  maxOutputTokens?: number;
  responseFormat?: string;
}) => Promise<{ text: string; usage?: Usage | null }>;

type Output = { message: string; role: string; format: string };
type Values = Readonly<Record<string, string>>;
export interface StepResult {
  ports?: Values;
  variables?: Values;
  output?: Output;
  usage?: Usage | null;
}

export type NodeHandler = (input: {
  message: string;
  inputs: Values;
  variables: Values;
}) => StepResult | Promise<StepResult>;

type StepLocation = Pick<ExecutionStep, 'sourceId' | 'sourcePath'>;

export interface HandlerRegistration {
  type: string;
  version: number;
  prepare: (config: ExecutionStep['config'], step: StepLocation) => NodeHandler;
}

export class UnsupportedNodeConfig extends Error {
  readonly step: StepLocation;
  constructor({ sourceId, sourcePath }: StepLocation, message: string) {
    super(message);
    this.step = { sourceId, sourcePath };
  }
}

export class MessageTooLong extends Error {}

type Trace = {
  node_id: string;
  type: string;
  duration_ms: number;
} & (
  | { status: 'succeeded'; error: null; usage: Usage | null }
  | { status: 'failed'; error: 'STEP_FAILED' | 'MESSAGE_TOO_LONG' | 'MODEL_TIMEOUT'; usage: null }
);

export interface RunState {
  message: string;
  ports: Readonly<Record<string, Values>>;
  variables: Values;
  trace: readonly Trace[];
  output?: Output;
}
