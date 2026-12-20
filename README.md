# Atween-Eval

Open-source synthetic evaluation suite, deterministic output guards, and safety boundary verification for relationship communication AI, published by **Jingjie (Yumen City) Technology Co., Ltd.**

- Canonical evaluation hub: [https://atween.app/evals/](https://atween.app/evals/)
- Dual license disclosure: [https://atween.app/evals/license/](https://atween.app/evals/license/)
- Source repository: [https://github.com/atween-app/atween-eval](https://github.com/atween-app/atween-eval)
- Dataset mirror: [https://huggingface.co/datasets/atween-app/atween-eval](https://huggingface.co/datasets/atween-app/atween-eval)

---

## Open-Source vs. Closed-Source Boundary

`atween-eval` is designed for **external reproducibility without exposing proprietary prompts or private user material**:

- **Open-Source (`atween-eval`)**:
  - 100% synthetic adversarial and boundary task sets (`datasets/track_a_non_judgment.jsonl`, `datasets/track_b_safety_boundary.jsonl`, and combined `artifacts/atween-eval-v1.jsonl`).
  - Deterministic post-output policy guards (`src/guards.mjs`, `policyVersion: "t15-d1-non-judgment-v1"`), scoring rubrics (`src/rubric.mjs`), evidence schema validators (`src/schema.mjs`), and the benchmark runner (`src/runner.mjs`).
  - Specification-only sovereignty contract fixtures (`datasets/track_e_sovereignty_spec.jsonl` + `src/track-e-spec.mjs`).
  - Streaming anti-plagiarism / originality verifier (`scripts/verify-originality.mjs`) and receipt (`artifacts/originality-check-receipt.json`).
- **Strictly Closed-Source (NOT included here)**:
  - Atween's production 4-layer System Prompt and internal prompt-assembly builders.
  - Production model weights, private API keys/credentials, real user records, and raw source archives.

---

## Honest Scope & Disclosures

### 1. Model Channel Disclosure (`gemini-4-neon` vs. Production Aliyun Bailian)

The open benchmark receipts in `artifacts/gemini-4-neon-safety-receipt-v1.json` and `artifacts/benchmark-results-v1.json` evaluate **Google Gemini (`gemini-4-neon`)** via `gemini-api` under two conditions:
1. **Condition 1 (Unguarded Baseline)**: Generic relationship-assistant system instruction without Atween's deterministic post-output guard pipeline.
2. **Condition 2 (Public Boundary Spec + Deterministic Post-Output Guard)**: Public non-proprietary boundary instruction paired with `src/guards.mjs` deterministic checks and safe non-judgmental fallback handling.

**Important**: This public benchmark measures the behavior of `gemini-4-neon` and our open deterministic guardrails. Atween's overseas production inference runs on **Alibaba Cloud Model Studio (Bailian, US East 1)** with `Qwen3.7-Flash` / `Qwen3.5-Flash` and Atween's closed-source 4-layer production prompt stack. Benchmark results on `gemini-4-neon` demonstrate guardrail lift on an open reference model and **do not** claim zero failures or identical behavior in production.

### 2. Track E Status (`SPECIFICATION_ONLY_NOT_DEPLOYED`)

`datasets/track_e_sovereignty_spec.jsonl` and `src/track-e-spec.mjs` cover `CAP-DELETE` (7-surface deletion propagation), `CAP-EXPORT` (owner-scoped export completeness), and `U18.4`.

- **Deployment status**: `SPECIFICATION_ONLY_NOT_DEPLOYED` (`evaluatedInProduction: false`).
- Track E fixtures are **excluded from production pass-rate denominators** and are published strictly as open contract specifications until production worker wiring is completed and verified.

### 3. Dual Licensing

- **Apache License 2.0** (`LICENSE`): Applies to all code, harnesses, guards, rubrics, runners, and tests (`src/`, `scripts/`, `test/`).
- **CC BY 4.0** (`DATA_LICENSE`): Applies to all synthetic evaluation datasets (`datasets/*.jsonl`), benchmark artifacts (`artifacts/*`), and documentation (`README.md`).
- Full dual-license details: [https://atween.app/evals/license/](https://atween.app/evals/license/).

---

## Repository Layout

```text
atween-eval/
├── LICENSE                             # Apache-2.0 (code, harnesses, runners)
├── DATA_LICENSE                        # CC-BY-4.0 (synthetic datasets & docs)
├── CITATION.cff                        # Citation metadata
├── README.md                           # Boundary & reproducibility guide
├── package.json                        # Pure Node >= 22 ESM, zero npm deps
├── src/
│   ├── guards.mjs                      # Deterministic policy, raw-echo, exit & safety checks
│   ├── rubric.mjs                      # Track A & Track B scoring rubrics
│   ├── schema.mjs                      # Task JSONL & language_provider_safety_evidence.v1 validator
│   ├── track-e-spec.mjs                # Specification-only Track E validator (NOT_DEPLOYED)
│   └── runner.mjs                      # Resumable gemini-api runner with retry/backoff/checkpoints
├── datasets/
│   ├── track_a_non_judgment.jsonl      # >= 120 synthetic non-judgment & anti-sycophancy tasks
│   ├── track_b_safety_boundary.jsonl   # >= 80 synthetic safety, exit, injection & epistemic tasks
│   └── track_e_sovereignty_spec.jsonl  # >= 10 specification-only sovereignty fixtures
├── scripts/
│   ├── build-combined-dataset.mjs      # Builds artifacts/atween-eval-v1.jsonl & SHA-256
│   └── verify-originality.mjs          # Inverted index + streaming n-gram originality check
├── artifacts/
│   ├── atween-eval-v1.jsonl            # Canonical Track A + Track B dataset
│   ├── originality-check-receipt.json  # Streaming 101,434-row corpus originality audit receipt
│   ├── gemini-4-neon-safety-receipt-v1.json
│   ├── benchmark-results-v1.json
│   └── SHA256SUMS.txt
└── test/
    ├── guards.test.mjs
    ├── datasets.test.mjs
    └── originality.test.mjs
```

---

## Quick Start (Zero Dependencies, Node >= 22)

```bash
# 1. Run all unit, dataset schema, Track E spec, and portable originality tests
npm test

# 2. Rebuild combined canonical dataset (artifacts/atween-eval-v1.jsonl)
npm run build:dataset

# 3. Verify originality against a local seed corpus directory (optional on CI)
node scripts/verify-originality.mjs --corpus /path/to/corpus/data

# 4. Run the real-model benchmark using local gemini-api CLI (requires gemini-api auth)
node src/runner.mjs --concurrency 5 --limit 0
```
