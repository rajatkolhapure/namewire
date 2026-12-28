---
"@rishicds/namewire-core": minor
"@rishicds/namewire-provider-aws": minor
"@rishicds/namewire-provider-gcp": minor
"@rishicds/namewire-provider-azure": minor
"namewire": minor
---

Sign in to AWS, Google Cloud and Azure with IAM instead of a stored key: `namewire login aws --iam` (or `gcp`, `azure`) uses the identity your `aws`, `gcloud` or `az` command is signed in with, including SSO, roles and managed identities. In CI, set `NAMEWIRE_IAM=aws`.
