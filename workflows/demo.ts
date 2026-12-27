import type { WorkflowDefinition } from '@repo/shared';

/**
 * Declarative demo workflow: ingest -> transform -> report.
 *
 * The workflow only describes ORDER and WHERE each step's input comes from.
 * It never contains tool logic, and tools never reference each other.
 */
export const demoWorkflow: WorkflowDefinition = {
  id: 'demo',
  version: '1.0.0',
  description: 'Demo pipeline: generate/load records, normalize them, produce a summary.',
  steps: [
    { stepId: 'ingest', toolId: 'ingest', input: { trigger: true } },
    {
      stepId: 'transform',
      toolId: 'transform',
      input: {
        fields: {
          datasetId: { step: 'ingest', field: 'datasetId' },
          items: { step: 'ingest', field: 'items' },
        },
      },
    },
    {
      stepId: 'report',
      toolId: 'report',
      input: {
        fields: {
          datasetId: { step: 'transform', field: 'datasetId' },
          items: { step: 'transform', field: 'items' },
        },
      },
    },
  ],
};

/** Default trigger input used when the CLI is run without --input. Deterministic and offline. */
export const demoSampleTrigger = {
  source: 'generated',
  generate: { count: 10, seed: 42 },
} as const;

export default demoWorkflow;
