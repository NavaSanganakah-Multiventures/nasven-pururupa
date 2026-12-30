---
name: nasven-security-and-routing
description: Enforces NASVEN Pururupa's strict multi-project routing (nasven hub vs nasven-pururupa app vs nasven-system SSO), centralized single-JSON secrets, private Cloud Run IAM rules, and pre-PR security checks.
---

# NASVEN Pururupa — Security & Service Routing Skill

Use this skill whenever adding or modifying API routes, GitHub Actions workflows, Firebase/App Hosting configs, Secret Manager lookups, or Cloud Run Python worker integrations in `nasven-pururupa`.

## 1. Canonical Project Separation
- **`nasven` (`616252122713`):** Central WIF hub (`github-pool` / `github-provider`), deploy SA (`github-firebase-deploy@nasven.iam.gserviceaccount.com`), and central Secret Manager (`pururupa-github-vars`, `PURURUPA_SECRETS_JSON`).
- **`nasven-pururupa` (`686708020154`):** Firebase App Hosting (`asia-southeast1` → `https://pururupa.nasven.com`), named Firestore DB (`ai-studio-remixnasvenpurur-109016d9-913a-4bf5-bd39-f3322edc8b35`), Storage (`gs://nasven-pururupa.firebasestorage.app`), Artifact Registry (`us-central1/cloud-run-source-deploy`), and private Cloud Run CPU worker (`us-central1`).
- **`nasven-system`:** SSO-only OIDC/PKCE issuer (`https://api.nasven.com`, client `nasven_pururupa_web`). Never connect directly to its Neon/PostgreSQL DB or merge code into it without explicit Director approval.

## 2. Mandatory Security Checks
1. **Authentication:** Every `/api/ai/*`, `/api/db/sync`, and `/api/worker/*` handler must call `requireAuthenticatedSessionAsync` and return `401 UNAUTHORIZED` when unauthenticated.
2. **Secrets:** Read server secrets exclusively via `getServerSecret(key)` in `lib/server-secrets.ts`. Never log, return, or serialize full `PURURUPA_SECRETS_JSON`. Never add API keys to `ALLOWED_KEYS` in `.github/workflows/sync-github-vars.yml`.
3. **Redaction & CSRF:** Always pass server/Firestore error strings through `redactSecrets(...)`. Never weaken `isAllowedRequestOrigin` on `POST /api/db/sync`.
4. **Data Integrity:** Never re-enable auto-seeded demo projects in `LocalBrowserAdapter`. Gate `localStorage` writes on `workspaceReady` and restore cached state on every Firestore fetch failure.
5. **Cloud Run Security:** Keep workers `--no-allow-unauthenticated`, `--min-instances 0`, and `PURURUPA_ENABLE_PAID_WORKER_MODELS=false` unless explicitly approved. Block metadata hosts (`169.254.169.254`, `metadata.google.internal`) in proxy routes.
6. **Workflow Isolation:** All deploy/sync workflows must use `workflow_dispatch`, `environment: production`, and WIF auth. Always set `project_id: ${{ vars.FIREBASE_PROJECT_ID }}` and `CLOUDSDK_CORE_PROJECT` on app-project deploys so builds never run inside the `nasven` hub.
7. **Safe App Hosting Deploys:** Always deploy from a clean detached git worktree and use `"worker/**"` (never bare `"worker"`) in temporary ignore lists so `app/api/worker/extract` is preserved.

## 3. Required Verification Before PR / Merge
Run and report honestly:
```bash
npm run typecheck && npm run lint && npm test && npm run build
npm audit --omit=dev
```
For worker edits, also run:
```bash
python3 -m py_compile worker/*.py
PYTHONPATH=worker python3 -m unittest discover -s worker -p 'test_*.py' -v
```
Confirm GitHub `CodeQL`, `Security`, and `Kilo Code Review` checks pass before requesting merge approval.
