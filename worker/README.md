# Profile cards

The Cloudflare Worker serves [languages](https://profile-cards.joseph-rasanjana1.workers.dev/top-langs.svg) and [public GitHub stats](https://profile-cards.joseph-rasanjana1.workers.dev/stats.svg). The visitor counter runs separately.

Cloudflare runs the refresh at 18:30 UTC (midnight in Sri Lanka). The first request also populates an empty cache. Both SVGs and their UTC refresh time share the KV key `pair` in the `CARDS` binding. A failed refresh leaves the last successful pair in place. Check the `X-Cards-Updated` response header for freshness. Downstream caches may delay visible changes.

The GitHub query uses public data only. The language percentages are relative to the top eight languages by bytes across owned, non-fork public repositories. The query takes up to 20 languages per repository. Annual activity includes owned repositories. If the annual lists exceed the query limits, check the Worker logs and expand pagination before refreshing again.

## Maintenance

Run `node --test worker/worker.test.mjs` with Node 22.18 or later. Deploy changes to the profile-cards Worker from this directory using the Cloudflare dashboard or an authorized Wrangler session. The repository does not deploy changes on merge.

Keep the public read-only GitHub fine-grained token in the production Worker secret `GITHUB_TOKEN`. Rotate it before expiry in Cloudflare under **Settings → Variables and Secrets**. Never put credentials in the repository.
