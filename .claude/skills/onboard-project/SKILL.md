---
name: onboard-project
description: "Trigger: onboard project, onboarding, set up the factory, configure factory.yaml, new client project. Guide new and existing projects to a first issue."
license: Apache-2.0
metadata:
  author: template-ops
  version: "1.0"
---

## Activation Contract

Load this skill when asked to onboard a new or existing project into the factory.

## Hard Rules

- Verify repository facts with `pnpm runner inspect <paths>` from `runner/` when repositories exist. Never invent repositories, setup, or verification commands.
- Obtain explicit authorization before external access or writes. Do not install the scheduler during onboarding.

## Decision Gates

Use the guide's **When to proceed or ask** table. Resolve routine questions from evidence; stop the affected step and ask one question only when scope, safety, or permissions require a decision.

## Execution Steps

Follow the new or existing project path in the guide. Inspect the relevant repositories if available. Draft the minimum brain and hand off a first issue; configure local execution only when its prerequisites are confirmed.

## Output Contract

Report confirmed context, open blockers, and the next step. An issue draft does not grant execution authority.

## References

- [Onboarding guide](../../../docs/onboarding.md)
