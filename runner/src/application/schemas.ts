import Ajv from 'ajv';
import type { AgentStep } from '../domain/interfaces';

// Strict schemas: every property required, no extra properties. Both CLIs
// receive the same schema, and the runner validates the answer again.

const stringList = { type: 'array', items: { type: 'string' } } as const;

export const PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'affected_repos', 'decisions_proposed', 'guides', 'questions'],
  properties: {
    summary: { type: 'string', minLength: 1 },
    affected_repos: stringList,
    decisions_proposed: stringList,
    guides: stringList,
    questions: stringList,
  },
} as const;

export const IMPLEMENT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['status', 'summary', 'blocked_reason'],
  properties: {
    status: { type: 'string', enum: ['done', 'blocked'] },
    summary: { type: 'string', minLength: 1 },
    blocked_reason: { type: 'string' },
  },
} as const;

export const REVIEW_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['verdict', 'summary', 'findings'],
  properties: {
    verdict: { type: 'string', enum: ['approve', 'changes_requested'] },
    summary: { type: 'string', minLength: 1 },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['repo', 'file', 'severity', 'message'],
        properties: {
          repo: { type: 'string' },
          file: { type: 'string' },
          severity: { type: 'string', enum: ['blocker', 'major', 'minor'] },
          message: { type: 'string', minLength: 1 },
        },
      },
    },
  },
} as const;

export const SCHEMAS: Record<AgentStep, object> = {
  plan: PLAN_SCHEMA,
  implement: IMPLEMENT_SCHEMA,
  fix: IMPLEMENT_SCHEMA,
  review: REVIEW_SCHEMA,
};

const ajv = new Ajv({ allErrors: true });
const validators = Object.fromEntries(
  Object.entries(SCHEMAS).map(([step, schema]) => [step, ajv.compile(schema)]),
) as Record<AgentStep, ReturnType<typeof ajv.compile>>;

export function validateOutput(step: AgentStep, output: unknown): { ok: true } | { ok: false; errors: string } {
  const validate = validators[step];
  if (validate(output)) return { ok: true };
  return { ok: false, errors: ajv.errorsText(validate.errors) };
}
