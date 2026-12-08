# Security policy

## Supported versions

Only the latest commit on `main` gets security fixes. Deployments should track `main` or a recent tag.

## Reporting a vulnerability

Please do **not** open a public issue, discussion or pull request for a security problem.

Report it privately through GitHub: open the repository's **Security** tab and click **Report a vulnerability** (private vulnerability reporting). Include:

- what is affected (endpoint, module, configuration) and the commit or version you tested;
- steps to reproduce, or a proof of concept;
- the impact you expect (data exposure, account takeover, denial of service, …);
- whether the issue is already public or being exploited.

Test only against your own deployment. Do not access other people's data, degrade the service, or use social engineering.

## What happens next

| Step | Target |
|------|--------|
| Acknowledge the report | 3 business days |
| First assessment and severity (CVSS v4) | 7 days |
| Fix for **critical** issues | 7 days after confirmation |
| Fix for **high** issues | 30 days after confirmation |
| Fix for **medium** issues | 90 days after confirmation |
| Fix for **low** issues | Next planned release |

When a fix ships, we publish a GitHub Security Advisory that credits the reporter (unless they prefer to stay anonymous). If a deadline cannot be met, we tell the reporter why and agree on a new date.

## Dependencies

`npm audit --omit=dev` runs as part of the release checklist. Known findings without an upstream fix are listed with their reason in the pull request that last touched `package.json`.

## Hardening checklist for deployments

- Set every secret in the environment (`JWT_SECRET`, `JWT_REFRESH_SECRET`, `SESSION_SECRET`, database and broker passwords). Outside `development`/`test` the app refuses to start without them.
- Set `TRUSTED_PROXIES` to your proxy addresses, and `TRUST_CLOUDFLARE=true` only when traffic really comes through Cloudflare.
- Keep `GRAPHQL_PLAYGROUND` and `GRAPHQL_INTROSPECTION` off in production.
- Keep the infrastructure ports from `docker-compose.yml` bound to `127.0.0.1`, or behind a firewall.
- Leave `HEALTH_DETAILED` unset on public deployments.
