#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ACTION="${1:-trial}"
STACK_NAME="LabelVoiceTrial"
PROFILE="${AWS_PROFILE:-labelvoice-pilot}"
REGION="${LV_AWS_REGION:-${AWS_REGION:-ap-southeast-1}}"
AWS_BIN="$(command -v aws || true)"
if [[ -n "${LV_NODE_DIR:-}" ]]; then
  export PATH="$LV_NODE_DIR:$PATH"
fi
NODE_BIN="$(command -v node || true)"
PYTHON_BIN="$(command -v python3 || true)"
PYTHON_ARGS=()
if [[ -z "$PYTHON_BIN" ]] && command -v py >/dev/null 2>&1; then
  PYTHON_BIN="$(command -v py)"
  PYTHON_ARGS=(-3)
fi
TMP_DIR=""
CHANGE_SET_ID=""
DEPLOY_STARTED="false"
TABLE_NAME=""
SMOKE_FAILED="false"
STAGING_BUCKET=""
ASSET_KEY="labelvoice-trial-lambda.zip"
PHONE_TEST_URL=""

if [[ -z "$AWS_BIN" ]]; then
  echo "AWS CLI is required." >&2
  exit 2
fi

AWS_CLI=("$AWS_BIN" --profile "$PROFILE" --region "$REGION" --no-cli-pager)

stack_status() {
  "${AWS_CLI[@]}" cloudformation describe-stacks \
    --stack-name "$STACK_NAME" \
    --query 'Stacks[0].StackStatus' \
    --output text 2>/dev/null || true
}

destroy_stack() {
  local status
  status="$(stack_status)"
  if [[ -z "$status" || "$status" == "None" || "$status" == "DELETE_COMPLETE" ]]; then
    return 0
  fi

  if [[ -n "$CHANGE_SET_ID" ]]; then
    "${AWS_CLI[@]}" cloudformation delete-change-set \
      --stack-name "$STACK_NAME" \
      --change-set-name "$CHANGE_SET_ID" >/dev/null 2>&1 || true
  fi

  if [[ "$status" != "DELETE_IN_PROGRESS" ]]; then
    "${AWS_CLI[@]}" cloudformation delete-stack --stack-name "$STACK_NAME"
  fi
  "${AWS_CLI[@]}" cloudformation wait stack-delete-complete --stack-name "$STACK_NAME"
}

cleanup() {
  local exit_code="$?"
  local current_status
  trap - EXIT
  if [[ "$SMOKE_FAILED" == "true" ]]; then
    echo "Lambda traceback events before cleanup:" >&2
    "${AWS_CLI[@]}" logs filter-log-events \
      --log-group-name /aws/lambda/LabelVoiceTrialHandler \
      --query "events[?contains(message, 'Traceback')].message" \
      --output text >&2 || true
  fi
  if [[ -n "$TABLE_NAME" && -n "$TMP_DIR" ]]; then
    local key_file="$TMP_DIR/key.json"
    if [[ -f "$key_file" ]]; then
      "${AWS_CLI[@]}" dynamodb delete-item \
        --table-name "$TABLE_NAME" \
        --key "file://$key_file" >/dev/null 2>&1 || true
    fi
  fi
  if [[ "$DEPLOY_STARTED" == "true" ]]; then
    current_status="$(stack_status)"
    if [[ "$current_status" == *FAILED* || "$current_status" == "ROLLBACK_COMPLETE" ]]; then
      echo "CloudFormation reported these failed resource events before cleanup:" >&2
      "${AWS_CLI[@]}" cloudformation describe-stack-events \
        --stack-name "$STACK_NAME" \
        --query "StackEvents[?contains(ResourceStatus, 'FAILED')].[LogicalResourceId,ResourceType,ResourceStatus,ResourceStatusReason]" \
        --output table >&2 || true
    fi
    if ! destroy_stack; then
      echo "Could not confirm CloudFormation stack cleanup; check $STACK_NAME in $REGION." >&2
      exit_code=1
    else
      echo "CloudFormation stack $STACK_NAME is deleted."
    fi
  fi
  if [[ -n "$TMP_DIR" && -d "$TMP_DIR" ]]; then
    rm -rf -- "$TMP_DIR"
  fi
  if [[ -n "$STAGING_BUCKET" ]]; then
    "${AWS_CLI[@]}" s3api delete-object --bucket "$STAGING_BUCKET" --key "$ASSET_KEY" >/dev/null 2>&1 || true
    if ! "${AWS_CLI[@]}" s3api delete-bucket --bucket "$STAGING_BUCKET" >/dev/null 2>&1; then
      echo "Could not delete temporary private Lambda asset bucket $STAGING_BUCKET." >&2
      exit_code=1
    else
      echo "Temporary Lambda asset bucket $STAGING_BUCKET is deleted."
    fi
  fi
  exit "$exit_code"
}

require_tools() {
  if [[ -z "$PYTHON_BIN" ]]; then
    echo "Python 3 is required (python3 or the Windows py launcher)." >&2
    exit 2
  fi
  if [[ -z "$NODE_BIN" ]]; then
    echo "Node.js 22+ is required to synthesize the CDK template." >&2
    exit 2
  fi
  if ! command -v jq >/dev/null 2>&1; then
    echo "jq is required to inspect the CloudFormation change set." >&2
    exit 2
  fi
  if ! command -v curl >/dev/null 2>&1; then
    echo "curl is required for HTTPS website smoke requests." >&2
    exit 2
  fi
  if [[ ! -x "$ROOT_DIR/infra/cdk/node_modules/.bin/cdk" ]]; then
    echo "CDK dependencies are missing. Run npm ci in infra/cdk first." >&2
    exit 2
  fi
  if [[ -z "${LV_BROWSER_BIN:-}" ]]; then
    LV_BROWSER_BIN="$(command -v chromium || command -v chromium-browser || true)"
  fi
  if [[ -z "${LV_BROWSER_BIN:-}" || ! -x "$LV_BROWSER_BIN" ]]; then
    echo "A headless Chromium binary is required for the deployed website smoke test; set LV_BROWSER_BIN." >&2
    exit 2
  fi
  local major
  major="$("$NODE_BIN" -p 'Number(process.versions.node.split(".")[0])')"
  if (( major < 22 )); then
    echo "Node.js 22+ is required; found $major." >&2
    exit 2
  fi
}

deploy_trial() {
  local account template template_bytes change_set_name changes api_url bucket_suffix
  require_tools
  account="$("${AWS_CLI[@]}" sts get-caller-identity --query Account --output text)"

  local current_status
  current_status="$(stack_status)"
  if [[ -n "$current_status" && "$current_status" != "None" && "$current_status" != "DELETE_COMPLETE" ]]; then
    echo "Stack $STACK_NAME already exists with status $current_status; refusing to replace it." >&2
    exit 2
  fi

  TMP_DIR="$(mktemp -d)"
  bucket_suffix="$("$PYTHON_BIN" "${PYTHON_ARGS[@]}" -c 'import secrets; print(secrets.token_hex(6))')"
  STAGING_BUCKET="labelvoice-trial-${account}-${bucket_suffix}"
  if [[ "$REGION" == "us-east-1" ]]; then
    "${AWS_CLI[@]}" s3api create-bucket --bucket "$STAGING_BUCKET" >/dev/null
  else
    "${AWS_CLI[@]}" s3api create-bucket --bucket "$STAGING_BUCKET" \
      --create-bucket-configuration "LocationConstraint=$REGION" >/dev/null
  fi
  "${AWS_CLI[@]}" s3api put-public-access-block --bucket "$STAGING_BUCKET" \
    --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true >/dev/null
  "${AWS_CLI[@]}" s3api put-bucket-encryption --bucket "$STAGING_BUCKET" \
    --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}' >/dev/null
  "$PYTHON_BIN" "${PYTHON_ARGS[@]}" - "$ROOT_DIR" "$TMP_DIR/$ASSET_KEY" <<'PY'
from pathlib import Path
import sys
from zipfile import ZIP_DEFLATED, ZipFile

source = Path(sys.argv[1]) / "backend" / "src" / "labelvoice"
destination = Path(sys.argv[2])
with ZipFile(destination, "w", ZIP_DEFLATED, compresslevel=9) as archive:
    for path in sorted(source.rglob("*")):
        if path.is_file() and "__pycache__" not in path.parts and path.suffix != ".pyc":
            archive.write(path, path.relative_to(source.parent))
PY
  "${AWS_CLI[@]}" s3api put-object --bucket "$STAGING_BUCKET" --key "$ASSET_KEY" \
    --body "$TMP_DIR/$ASSET_KEY" --server-side-encryption AES256 >/dev/null

  export CDK_DEFAULT_ACCOUNT="$account"
  export LV_AWS_REGION="$REGION"
  export LV_LAMBDA_ASSET_BUCKET="$STAGING_BUCKET"
  export LV_LAMBDA_ASSET_KEY="$ASSET_KEY"
  cd "$ROOT_DIR/infra/cdk"
  ./node_modules/.bin/cdk synth LabelVoiceTrial --strict --quiet >/dev/null
  template="$ROOT_DIR/infra/cdk/cdk.out/LabelVoiceTrial.template.json"
  template_bytes="$(wc -c < "$template")"
  if (( template_bytes > 51200 )); then
    echo "Synthesized template is $template_bytes bytes; the bootstrap-free deploy path supports at most 51,200 bytes." >&2
    exit 2
  fi

  change_set_name="LabelVoiceTrial-$(date -u +%Y%m%dT%H%M%SZ)"
  CHANGE_SET_ID="$("${AWS_CLI[@]}" cloudformation create-change-set \
    --stack-name "$STACK_NAME" \
    --change-set-name "$change_set_name" \
    --change-set-type CREATE \
    --template-body "file://$template" \
    --capabilities CAPABILITY_IAM \
    --description 'Temporary LabelVoice website smoke test with synthetic data.' \
    --tags Key=Project,Value=LabelVoice Key=Lifecycle,Value=TemporaryTrial Key=DataClass,Value=Synthetic \
    --query Id --output text)"
  DEPLOY_STARTED="true"
  "${AWS_CLI[@]}" cloudformation wait change-set-create-complete \
    --stack-name "$STACK_NAME" --change-set-name "$CHANGE_SET_ID"

  changes="$("${AWS_CLI[@]}" cloudformation describe-change-set \
    --stack-name "$STACK_NAME" \
    --change-set-name "$CHANGE_SET_ID" \
    --query 'Changes[].ResourceChange' --output json)"
  if ! jq -e '
    def expected: [
      "TrialDataF25DFF30", "HandlerLogs6FD01908", "HandlerExecutionRole0221CB99",
      "HandlerExecutionRoleDefaultPolicy5D477B1D", "LookupHandler5950B7B5",
      "ApiAccessLogsE9DF007D", "HttpApi", "LambdaIntegration", "WebRootRoute",
      "WebAssetProxyRoute", "WebIndexRoute", "WebStylesRoute", "WebScriptRoute", "HealthRoute", "ProductRoute",
      "HttpApiInvokePermission", "DefaultStage", "CDKMetadata"
    ];
    length == 18
    and all(.[]; .Action == "Add" and (.LogicalResourceId as $id | expected | index($id) != null))
    and (map(.LogicalResourceId) | unique | length == 18)
  ' <<< "$changes" >/dev/null; then
    echo "Change set did not match the reviewed 18-resource website trial allowlist; it will not be executed." >&2
    jq -r '.[] | "\(.Action) \(.ResourceType) \(.LogicalResourceId)"' <<< "$changes" >&2
    exit 2
  fi
  jq -r '.[] | "\(.Action) \(.ResourceType) \(.LogicalResourceId)"' <<< "$changes"

  "${AWS_CLI[@]}" cloudformation execute-change-set \
    --stack-name "$STACK_NAME" --change-set-name "$CHANGE_SET_ID"
  "${AWS_CLI[@]}" cloudformation wait stack-create-complete --stack-name "$STACK_NAME"

  api_url="$("${AWS_CLI[@]}" cloudformation describe-stacks \
    --stack-name "$STACK_NAME" \
    --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue | [0]" --output text)"
  TABLE_NAME="$("${AWS_CLI[@]}" cloudformation describe-stacks \
    --stack-name "$STACK_NAME" \
    --query "Stacks[0].Outputs[?OutputKey=='DataTableName'].OutputValue | [0]" --output text)"
  if [[ -z "$api_url" || "$api_url" == "None" || -z "$TABLE_NAME" || "$TABLE_NAME" == "None" ]]; then
    echo "CloudFormation completed without the expected API and table outputs." >&2
    exit 2
  fi
  PHONE_TEST_URL="$api_url"

  "$PYTHON_BIN" "${PYTHON_ARGS[@]}" - "$ROOT_DIR" >"$TMP_DIR/item.json" <<'PY'
import json
import sys

sys.path.insert(0, f"{sys.argv[1]}/backend/src")
from labelvoice.catalog import get_product

gtin = "000000000000"
product = get_product(gtin)
if product is None or product.get("data_mode") != "synthetic_fixture":
    raise SystemExit("The local synthetic fixture is missing or not marked synthetic.")
json.dump({"pk": {"S": f"product#{gtin}"}, "payload": {"S": json.dumps(product, ensure_ascii=False, separators=(",", ":"))}}, sys.stdout)
PY
  printf '{"pk":{"S":"product#000000000000"}}\n' >"$TMP_DIR/key.json"
  "${AWS_CLI[@]}" dynamodb put-item \
    --table-name "$TABLE_NAME" \
    --item "file://$TMP_DIR/item.json" \
    --condition-expression 'attribute_not_exists(pk)' >/dev/null

  run_get() {
    local path="$1" expected_status="$2" expected_marker="$3" status
    local body_file="$TMP_DIR/response-body"
    status="$(curl --silent --show-error --max-time 10 --output "$body_file" --write-out '%{http_code}' "${api_url}${path}")" || status="000"
    if [[ "$status" != "$expected_status" ]] || ! grep -Fq "$expected_marker" "$body_file"; then
      SMOKE_FAILED="true"
      echo "Smoke request $path returned HTTP ${status:-unknown}; expected $expected_status and marker $expected_marker." >&2
      if [[ -f "$body_file" ]]; then cat "$body_file" >&2; fi
      return 1
    fi
    echo "PASS $path -> HTTP $status"
  }

  run_get "/" 200 'Đọc nhãn thực phẩm'
  run_get "/styles.css" 200 '.lookup-panel'
  run_get "/app.js" 200 'BarcodeDetector'
  run_get "/v1/health" 200 '"mode":"aws-synthetic-trial"'
  run_get "/v1/products/000000000000" 200 '"data_mode":"synthetic_fixture"'
  run_get "/v1/products/123" 400 '"code":"INVALID_GTIN"'
  run_get "/v1/products/4006381333931" 404 '"code":"LOCAL_DEMO_NOT_FOUND"'

  local csp
  curl --silent --show-error --max-time 10 --dump-header "$TMP_DIR/headers" \
    --output /dev/null "${api_url}/"
  csp="$(tr -d '\r' <"$TMP_DIR/headers" | awk 'BEGIN{IGNORECASE=1} /^content-security-policy:/{sub(/^[^:]+:[[:space:]]*/, ""); print; exit}')"
  if [[ "$csp" != *"default-src 'self'"* ]]; then
    SMOKE_FAILED="true"
    echo "Website did not return the expected content security policy." >&2
    return 1
  fi
  echo "PASS / -> HTTPS and security headers"
  LV_BROWSER_BIN="$LV_BROWSER_BIN" "$NODE_BIN" "$ROOT_DIR/scripts/smoke_browser.mjs" "$api_url"
}

case "$ACTION" in
  trial)
    trap cleanup EXIT
    deploy_trial
    ;;
  phone)
    if [[ ! -t 0 ]]; then
      echo "The phone action needs an interactive terminal so the temporary site stays online until you finish." >&2
      exit 2
    fi
    trap cleanup EXIT
    deploy_trial
    printf '\nTemporary HTTPS phone test is ready. Open this URL on your phone:\n%s\n' "$PHONE_TEST_URL"
    if read -r -t 1800 -p 'Press Enter when finished; the trial auto-cleans after 30 minutes...' _; then
      :
    else
      echo "The 30-minute phone trial window ended; cleaning up temporary AWS resources."
    fi
    ;;
  destroy)
    destroy_stack
    echo "CloudFormation stack $STACK_NAME is deleted."
    ;;
  status)
    stack_status
    ;;
  *)
    echo "Usage: $0 [trial|phone|destroy|status]" >&2
    exit 2
    ;;
esac
