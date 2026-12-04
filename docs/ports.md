# Port definition

**Status:** canonical. Everything about the cross-repo graph depends on this definition.
Changing it means reprocessing every product repository's `system.yaml`, so it lives here and not inside a prompt.

## Definition

> A **port** is an HTTP interface that one repository exposes and **another repository** consumes.

Both conditions are required:

1. It is HTTP.
2. The consumer lives in **another repository**.

Local network or internet is irrelevant: that is deployment, not architecture.

(For hexagonal architecture inside a repository, say "domain interface" and "adapter", not "port".)

## A port is the route PLUS the shape

The most common cross-repo break does not change the URL: someone removes a field from a response and the consumer fails in production.
So every port points to a **contract file** (JSON Schema, OpenAPI fragment, or an exported type).

## What is NOT a port

| Case | Why not |
|---|---|
| A repository's frontend calling its own API | Same repository, internal traffic |
| Internal refactor that does not touch declared routes | The surface does not change |
| Health checks, metrics, infrastructure endpoints | Nobody builds logic on them |
| Routes behind a feature flag that is off | Not public surface yet |

**When in doubt, it is not a port.** The drift check catches false negatives cheaply.

## Third parties

External services are declared as `external`: declared so the graph can answer "who touches X", excluded from the drift check because their side cannot be validated.

## Stable identity

The id is semantic and survives a route rename: `<repo>.<domain>.<action>` (`api.orders.create`, not `POST /api/orders`). Method and route are attributes.

## Two directions

- **`exposes`** — declared by the publisher. It is the **truth**.
- **`consumes`** — declared by the user. It is the **intent**.

The central check is one assertion: every `consumes` resolves to an existing `exposes`.
