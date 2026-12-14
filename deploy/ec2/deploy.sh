#!/usr/bin/env bash
# Ships the committed code (HEAD) to the server, builds it and switches to
# it, keeping the last two releases. Run from the repo root:
#   bash deploy/ec2/deploy.sh
#
# Needs the AWS CLI with the `innerpause` profile (see README). No .pem file:
# it logs in with EC2 Instance Connect (a fresh key AWS accepts for 60
# seconds) and opens port 22 to this computer only while it runs.
#
# Sound files (frontend/public/audio, ~450 MB) are only uploaded when they
# differ from the ones the server already has; the rest are reused.
#
# DEPLOY_DRY_RUN=1 does everything up to the build (login, upload, unpack,
# sounds), checks the result and then removes it: the live site is untouched.
set -euo pipefail

export AWS_PROFILE=${AWS_PROFILE:-innerpause}
export AWS_REGION=${AWS_REGION:-ap-south-1}
INSTANCE=${DEPLOY_INSTANCE:-i-0391a0a245a1a889d}
HOST=${DEPLOY_HOST:-3.109.110.83}
SG=${DEPLOY_SG:-sg-0534ecdcf17c15427}
AUDIO=frontend/public/audio
DRY_RUN=${DEPLOY_DRY_RUN:-0}

work=$(mktemp -d)
rule=""
cleanup() {
  if [ -n "$rule" ]; then
    aws ec2 revoke-security-group-ingress --group-id "$SG" \
      --security-group-rule-ids "$rule" >/dev/null && echo "Closed port 22 again"
  fi
  rm -rf "$work"
}
trap cleanup EXIT

ssh-keygen -t ed25519 -N "" -q -f "$work/key" -C innerpause-deploy
SSH_OPTS=(-i "$work/key" -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new
  -o ConnectTimeout=15 -o ServerAliveInterval=30)
push_key() {
  aws ec2-instance-connect send-ssh-public-key --instance-id "$INSTANCE" \
    --instance-os-user ubuntu --ssh-public-key "file://$work/key.pub" >/dev/null </dev/null
}
remote() { push_key; ssh "${SSH_OPTS[@]}" "ubuntu@$HOST" "$@"; }

# Port 22 is closed to everyone not listed; let this computer in for now.
ip=$(curl -fsS https://checkip.amazonaws.com | tr -d '[:space:]')
open=$(aws ec2 describe-security-groups --group-ids "$SG" \
  --query 'SecurityGroups[0].IpPermissions[?FromPort==`22`].IpRanges[].CidrIp' --output text)
if ! printf '%s\n' $open | grep -qxF "$ip/32"; then
  rule=$(aws ec2 authorize-security-group-ingress --group-id "$SG" --protocol tcp \
    --port 22 --cidr "$ip/32" --query 'SecurityGroupRules[0].SecurityGroupRuleId' --output text)
  echo "Opened port 22 to $ip for this deploy"
fi

for try in 1 2 3 4 5; do
  remote true && break
  [ "$try" = 5 ] && { echo "Could not log in to $HOST" >&2; exit 1; }
  sleep 5
done

# Which sound files does the server not have yet?
md5_of() { if command -v md5sum >/dev/null; then md5sum | cut -d' ' -f1; else md5 -q; fi; }
remote "sudo bash -c 'cd /opt/innerpause/current/$AUDIO 2>/dev/null && find . -type f -exec md5sum {} + || true'" \
  > "$work/server.md5"
mkdir "$work/up"
: > "$work/up/audio.list"
: > "$work/up/changed.list"
changed=()
while IFS= read -r path; do
  rel=${path#"$AUDIO"/}
  echo "$rel" >> "$work/up/audio.list"
  hash=$(git cat-file blob "HEAD:$path" | md5_of)
  if ! grep -qxF "$hash  ./$rel" "$work/server.md5"; then
    echo "$rel" >> "$work/up/changed.list"
    changed+=("$path")
  fi
done < <(git ls-tree -r --name-only HEAD -- "$AUDIO")

git archive --format=tar.gz HEAD -- . ":(exclude)$AUDIO" > "$work/up/code.tar.gz"
if [ ${#changed[@]} -gt 0 ]; then
  git archive --format=tar.gz HEAD -- "${changed[@]}" > "$work/up/audio.tar.gz"
fi
echo "Uploading code$( [ ${#changed[@]} -gt 0 ] && echo " and ${#changed[@]} sound file(s)" ): $(du -sh "$work/up" | cut -f1)"

remote 'rm -rf /tmp/innerpause-deploy'
push_key
scp "${SSH_OPTS[@]}" -r "$work/up" "ubuntu@$HOST:/tmp/innerpause-deploy"

remote "sudo DRY_RUN=$DRY_RUN bash -s" <<'REMOTE'
set -euo pipefail
up=/tmp/innerpause-deploy
trap 'rm -rf "$up"' EXIT
chmod -R a+rX "$up"
release=/opt/innerpause/releases/$(date +%Y%m%d%H%M%S)
prev=$(readlink -f /opt/innerpause/current || true)
as_app() { sudo -u innerpause -H "$@"; }

as_app mkdir -p "$release"
as_app tar -xzf "$up/code.tar.gz" -C "$release"

# Sounds: hard-link the previous release's files (no extra disk), drop the
# ones that changed or left the repo, then unpack the uploaded ones.
audio="$release/frontend/public/audio"
if [ -n "$prev" ] && [ -d "$prev/frontend/public/audio" ]; then
  as_app cp -al "$prev/frontend/public/audio" "$audio"
  ( cd "$audio"
    comm -23 <(find . -type f | sed 's|^\./||' | sort) <(sort "$up/audio.list") \
      | while IFS= read -r f; do rm -f -- "$f"; done
    while IFS= read -r f; do rm -f -- "$f"; done < "$up/changed.list" )
else
  as_app mkdir -p "$audio"
fi
if [ -f "$up/audio.tar.gz" ]; then
  as_app tar -xzf "$up/audio.tar.gz" -C "$release"
fi

if [ "$DRY_RUN" = 1 ]; then
  have=$(find "$audio" -type f | wc -l); want=$(grep -c '' "$up/audio.list")
  fp=$(cd "$release" && find frontend/public/audio -type f -exec md5sum {} + | sort -k2 | md5sum | cut -c1-8)
  echo "Dry run: code unpacked, $have of $want sound files in place (fingerprint $fp)"
  rm -rf "$release"
  [ "$have" = "$want" ] || { echo "Sound files missing" >&2; exit 1; }
  exit 0
fi

as_app ln -sf /opt/innerpause/.env "$release/.env"
# Used only while S3_BUCKET is empty: sounds kept on disk outlive releases.
as_app ln -sfn /opt/innerpause/uploads "$release/backend/uploads"

cd "$release"
as_app npm ci
as_app npm run build

ln -sfn "$release" /opt/innerpause/current
systemctl restart innerpause-api innerpause-web

ls -1dt /opt/innerpause/releases/* | tail -n +3 | xargs -r rm -rf
echo "Deployed $release"
REMOTE
