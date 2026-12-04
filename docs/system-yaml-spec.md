# Spec: `system.yaml`

Lives at the **root of each product repository**, not here. It is versioned with the code it describes and changes in the same PR that changes the port.
This repository only aggregates and validates it (`graph/`); it owns no `system.yaml`.

## Example

```yaml
id: api                       # stable component id, prefix of its port ids
name: Orders API
repo: my-org/my-api

exposes:                      # ports this repository PUBLISHES (the truth)
  - id: api.orders.create
    http: POST /orders
    contract: ./contracts/orders.create.json   # required
    consumers: [front]                         # informative
    since: ADR-0003                            # optional

consumes:                     # ports of OTHER repositories it uses (the intent)
  - port: payments.charges.create
    since: ADR-0007           # the decision that authorized this edge

external:                     # third parties, outside the drift check
  - service: stripe
    endpoints: [POST /v1/payment_intents]
```

## Fields

| Field | Required | Notes |
|---|---|---|
| `id` | yes | Short, stable, lowercase |
| `name` | yes | Human readable |
| `repo` | yes | `owner/repo` |
| `exposes[]` | yes (may be empty) | `id`, `http`, `contract` required; `consumers`, `since`, `deprecated` optional |
| `consumes[]` | yes (may be empty) | `port` required; `since` links the edge to the ADR that authorized it |
| `external[]` | no | Omit when there are none |

## Central checks

1. A `consumes[].port` that does not resolve to an `exposes[].id` in another repository → **break** (error).
2. An `exposes[]` without `contract`, or the file is missing → **incomplete declaration** (error).
3. Two repositories declare the same `exposes[].id` → **collision** (error).
4. A cross-repo call found in code that is in no `consumes` → **drift** (warning).
5. A `consumes[].since` pointing to a `superseded` or `rejected` ADR → **orphan edge** (warning).
