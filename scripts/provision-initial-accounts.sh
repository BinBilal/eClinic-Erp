#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# eClinic ERP — Real Initial Account & Tenant Provisioning Runner
# =============================================================================
# Reads .env.bootstrap (never committed to Git), rejects any unreplaced
# placeholder tokens, generates deterministic linking UUIDs in memory if omitted,
# and invokes TenantManagement.Api & Identity.Api --provision-initial.
# =============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${1:-$ROOT_DIR/.env.bootstrap}"

if ! command -v dotnet >/dev/null 2>&1; then
  echo "ERROR: .NET 10 SDK ('dotnet') is required to run provisioning." >&2
  exit 1
fi

if [ ! -f "$ENV_FILE" ]; then
  echo "ERROR: Bootstrap env file not found at $ENV_FILE" >&2
  echo "Copy .env.bootstrap.example to .env.bootstrap and supply real client details." >&2
  exit 1
fi

if grep -q "REPLACE_WITH_" "$ENV_FILE"; then
  echo "ERROR: $ENV_FILE still contains REPLACE_WITH_ placeholders. Populate real values before provisioning." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

generate_uuid() {
  if command -v uuidgen >/dev/null 2>&1; then
    uuidgen | tr '[:upper:]' '[:lower:]'
  else
    python3 -c 'import uuid; print(str(uuid.uuid4()))'
  fi
}

if [ -z "${InitialProvisioning__Tenants__Pharmacy__TenantId:-}" ]; then
  export InitialProvisioning__Tenants__Pharmacy__TenantId="$(generate_uuid)"
fi
export InitialProvisioning__PharmacyAdmin__TenantId="${InitialProvisioning__Tenants__Pharmacy__TenantId}"

if [ -z "${InitialProvisioning__Tenants__Pharmaceutical__TenantId:-}" ]; then
  export InitialProvisioning__Tenants__Pharmaceutical__TenantId="$(generate_uuid)"
fi
export InitialProvisioning__PharmaceuticalAdmin__TenantId="${InitialProvisioning__Tenants__Pharmaceutical__TenantId}"

if [ -z "${InitialProvisioning__SuperAdmin__UserId:-}" ]; then
  export InitialProvisioning__SuperAdmin__UserId="$(generate_uuid)"
fi
if [ -z "${InitialProvisioning__PharmacyAdmin__UserId:-}" ]; then
  export InitialProvisioning__PharmacyAdmin__UserId="$(generate_uuid)"
fi
if [ -z "${InitialProvisioning__PharmaceuticalAdmin__UserId:-}" ]; then
  export InitialProvisioning__PharmaceuticalAdmin__UserId="$(generate_uuid)"
fi

echo "1/2 Provisioning initial Pharmacy & Pharmaceutical tenants + primary admin memberships..."
dotnet run --project "$ROOT_DIR/backend/src/Services/TenantManagement/TenantManagement.Api" -- --provision-initial

echo "2/2 Provisioning initial SuperAdmin, PharmacyAdmin & PharmaceuticalAdmin Identity accounts..."
dotnet run --project "$ROOT_DIR/backend/src/Services/Identity/Identity.Api" -- --provision-initial

echo "Initial real account provisioning finished."
if [ -n "${InitialProvisioning__OutputCredentialsPath:-}" ] && [ -f "$InitialProvisioning__OutputCredentialsPath" ]; then
  echo "One-time bootstrap handoff written to: $InitialProvisioning__OutputCredentialsPath (0600 permissions)."
  echo "Deliver credentials securely out-of-band, verify MustChangePassword rotation on first sign-in, then delete the handoff file."
fi
