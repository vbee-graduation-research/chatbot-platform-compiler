import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { emitTypeScript } from '../src/compiler/backends/typescriptEmitter.js';
import { singleTurnHandlers } from '../src/nodes/singleTurnHandlers.js';
import { prepareWorkflowGraph } from '../src/service/prepareWorkflowGraph.js';
import { checkWorkflowGraph } from '../src/validation/validateWorkflowGraph.js';

function main() {
  const file = process.argv[2];
  if (!file) throw new Error('Usage: npm run emit:workflow -- graph.json');
  const input: unknown = JSON.parse(readFileSync(file, 'utf8'));
  const checked = checkWorkflowGraph(input);
  const prepared = checked.valid ? prepareWorkflowGraph(checked.graph) : checked;
  if (!prepared.valid) {
    for (const { code, path } of prepared.errors) console.error(code, path);
    process.exitCode = 1;
    return;
  }
  const profile = singleTurnHandlers(async () => {
    throw new Error('Models are unavailable during generation.');
  });
  const { source, sourceMap } = emitTypeScript(prepared.plan, profile);
  mkdirSync('dist', { recursive: true });
  writeFileSync('dist/workflow.ts', source);
  writeFileSync('dist/workflow.map.json', JSON.stringify(sourceMap, null, 2) + '\n');
  console.log('Wrote dist/workflow.ts and dist/workflow.map.json');
}

try {
  main();
} catch {
  console.error('Could not emit workflow. Expected a readable, supported v1 graph JSON file.');
  process.exitCode = 1;
}
