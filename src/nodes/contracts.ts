export interface NodePort {
  readonly name: string;
  readonly type: string;
  readonly required?: boolean;
}

export interface NodeContract {
  readonly type: string;
  readonly version: number;
  readonly inputs: readonly NodePort[];
  readonly outputs: readonly NodePort[];
  readonly configSchema: Readonly<Record<string, unknown>>;
}
