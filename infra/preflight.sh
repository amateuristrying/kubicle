#!/bin/bash
set -euo pipefail
export AWS_PAGER=""
profile=${AWS_PROFILE:-cubikal}
[[ "$profile" != default && "${CUBIKAL_ACCOUNT:-}" =~ ^[0-9]{12}$ ]] || { echo "Select a named profile and set CUBIKAL_ACCOUNT first." >&2; exit 1; }
call(){ aws --profile "$profile" --region ap-south-1 "$@"; }
[[ $(call sts get-caller-identity --query Account --output text) == "$CUBIKAL_ACCOUNT" ]] || { echo "Account mismatch" >&2;exit 1; }
[[ $(call sts get-caller-identity --query Arn --output text) != *:root ]] || { echo "Use a non-root identity" >&2; exit 1; }
call lightsail get-bundles --query 'bundles[?isActive && ramSizeInGb==`2` && contains(supportedPlatforms, `LINUX_UNIX`)].[bundleId,price,ramSizeInGb,diskSizeInGb,transferPerMonthInGb]' --output table
call lightsail get-blueprints --query 'blueprints[?isActive && platform==`LINUX_UNIX` && type==`os`].[blueprintId,name]' --output table
call lightsail get-regions --include-availability-zones --query "regions[?name=='ap-south-1'].availabilityZones" --output table
call sesv2 get-account --query '{Production:ProductionAccessEnabled,Enabled:SendingEnabled,Quota:SendQuota.Max24HourSend}'
