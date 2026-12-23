# Merchant submissions and directory maintenance

The GitHub Pages form sends the proposed listing and its resized WebP to `POST /api/submit` on a Cloudflare Worker. The Worker checks the request, verifies Turnstile and reads the site’s public exports. It compares edits with the current GitHub record, creates a commit on a new branch and returns the pull request number. Merchants never need GitHub credentials. Maintainers review and merge on GitHub.

## Activate the demo

1. Publish the updated repository on `main`, including the new merchant files, workflows, scripts and this directory. Wait until [merchants.json](https://s-ftf.github.io/ARRRmada/merchants.json) and [tags.json](https://s-ftf.github.io/ARRRmada/tags.json) both return JSON. Jekyll excludes this directory from the site.
2. In Cloudflare Turnstile, use the Managed widget for `s-ftf.github.io`. The public site key and Worker address are already in [the site configuration](../_config.yml). Keep the matching secret key private.
3. [Create a fine-grained GitHub token](https://github.com/settings/personal-access-tokens/new?name=ARRRmada+submissions&target_name=s-ftf&contents=write&pull_requests=write). Choose resource owner **s-ftf**, **Only select repositories** and **ARRRmada**. Grant **Contents** and **Pull requests** read and write access. Leave other permissions at their defaults. Choose an expiration and plan to rotate the token. See [GitHub’s token guide](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens).
4. In [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages), open the existing **arrrmada-submit** Worker. Under **Settings → Variables and Secrets**, add the values below as **Secret** and select **Deploy**. These are [runtime secrets](https://developers.cloudflare.com/workers/configuration/secrets/). Keep them out of the repository, browser, build variables and logs.

   | Name | Value |
   | --- | --- |
   | `GITHUB_TOKEN` | Fine-grained token from step 3 |
   | `TURNSTILE_SECRET` | Secret key for the widget in step 2 |

5. In the same Worker, open **Settings → Builds → Connect**. Authorize GitHub for the one repository. Use the following [build settings](https://developers.cloudflare.com/workers/ci-cd/builds/).

   | Setting | Value |
   | --- | --- |
   | Repository | `s-ftf/ARRRmada` |
   | Production branch | `main` |
   | Root directory | `worker` |
   | Build command | Leave empty |
   | Deploy command | `npx wrangler@4.177.0 deploy` |
   | Preview builds | Off |
   | Build watch paths, include | `worker/*` and `assets/js/maintenance-model.js` |

   Keep the existing `workers.dev` address enabled. Start the first production build if it hasn't run. If the dashboard waits for a push, merge a small change under `worker/` to trigger it. Subsequent changes to merchant records do not need a Worker rebuild. Review all changes to Worker code and deployment configuration before merging. Deployed code can access the runtime secrets. The Worker imports the shared action logic from [maintenance-model.js](../assets/js/maintenance-model.js). Keep the entire repository available to the build.

## Enable maintainer sign-in

1. [Register a dedicated GitHub OAuth app](https://github.com/settings/applications/new). Use **ARRRmada maintenance** as its name, `https://s-ftf.github.io/ARRRmada/` as its homepage and exactly `https://s-ftf.github.io/ARRRmada/maintenance.html` as the authorization callback URL. Leave device flow off.
2. Copy the client ID and generate a client secret. Save them in **arrrmada-submit → Settings → Variables and Secrets** as `MAINTENANCE_CLIENT_ID` and `MAINTENANCE_CLIENT_SECRET` using **Secret** for both. Deploy. No additional GitHub Actions write permissions are needed.
3. Open [Directory maintenance](https://s-ftf.github.io/ARRRmada/maintenance.html). Propose a small change, check the action list and sign in. Confirm the PR lists the verified GitHub login and the intended files. Close a test PR without merging it.

The form temporarily saves the proposal and a random verifier in this tab for [GitHub OAuth with PKCE](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps). It requests [no additional scopes](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps). The Worker uses the resulting token only for GitHub identity, then checks [repository permissions](https://docs.github.com/en/rest/collaborators/collaborators#get-repository-permissions-for-a-user) with its own token. Only accounts with write, maintain or admin access may submit. The public listing form uses Turnstile independently.

The browser and Worker both read [maintenance.json](https://s-ftf.github.io/ARRRmada/maintenance.json), a snapshot stamped with the [GitHub Pages build revision](https://jekyll.github.io/github-metadata/site.github/). If it differs from the GitHub base commit, wait for the Pages deployment and reload. A local Jekyll build is preview-only. Keep each proposal below 3 MiB including encoded images, with at most 20 replacement images.

The Worker uses an expiring token. GitHub attributes PRs to its owner. If branch rules require independent approval, arrange a second reviewer or use a separate service account with appropriate repository access. The token grants repository-wide contents access. Limit it to this repository and protect `main` with a pull request rule. Revoke the token if it leaks.

## Test and troubleshoot

Run the following read-only check. Expect HTTP 204 and `Access-Control-Allow-Origin: https://s-ftf.github.io`. A plain GET to the Worker root returns 404 after deployment.

```sh
curl -i -X OPTIONS https://arrrmada-submit.sftf-echo.workers.dev/api/submit \
  -H 'Origin: https://s-ftf.github.io' -H 'Access-Control-Request-Method: POST'
```

Use the [published form](https://s-ftf.github.io/ARRRmada/listing_tool.html) for a real test. Use clearly labeled test data and an image safe for public release. Check the returned PR for one new JSON record and WebP, then close the test PR and delete its branch. To test an edit, keep the existing image and check that only the JSON changes. No real customer data is needed. An unchanged retry returns the open PR if the first response was lost.

- **Hello World or a CORS error** — Verify the active deployment and Worker URL. The allowed origin comes from `SITE_URL`, excluding the path. Localhost and other sites cannot submit to this demo. Restart Jekyll after editing `_config.yml`.
- **Verification failed** — Check the Turnstile hostname, public key and secret pair. Tokens are short-lived and single-use. The submission action must be `listing`.
- **Submissions unavailable** — Check runtime secrets, the rate limit binding and both public exports. For a GitHub error, check the token’s expiration, repository and permissions, then inspect Worker logs for the upstream status and request ID. A failed PR creation can leave a `listing/` branch. A retry can reuse it when its tree and parent match.
- **Too many requests** — Wait a minute. The [rate limit binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) allows five attempts per IP per minute per Cloudflare location. Choose another namespace ID if `77101` already serves a different limit in your account.

For offline checks, run `node scripts/check-submissions.mjs` and `node scripts/check-maintenance.mjs` from the repository root. The test suite uses simulated GitHub, Turnstile and site responses. From `worker/`, run `npx wrangler@4.177.0 deploy --dry-run` with Node 24 to check the bundle without publishing.

## Move to arrrmada.com

1. Add `arrrmada.com` to the widget’s allowed hostnames. Configure the website and confirm its JSON exports work at the new root.
2. In [the site configuration](../_config.yml), set `url` to `https://arrrmada.com`, `baseurl` to an empty string and `submission_url` to `/api/submit`.
3. In [wrangler.jsonc](wrangler.jsonc), set `vars.SITE_URL` to `https://arrrmada.com` without a trailing slash. Use the [proxied hostname route](https://developers.cloudflare.com/workers/configuration/routing/routes/) below. Change `REPOSITORY`, the site’s `repo` and the token scope together if the repository changes.

   ```json
   "workers_dev": false,
   "routes": [
     {"pattern": "arrrmada.com/api/submit", "zone_name": "arrrmada.com"},
     {"pattern": "arrrmada.com/api/submit/maintenance", "zone_name": "arrrmada.com"}
   ]
   ```

4. Update the OAuth app homepage and callback to `https://arrrmada.com/` and `https://arrrmada.com/maintenance.html`. Keep the Pages build revision in the published snapshot.
5. Give the Cloudflare deployment token permission to manage Worker routes for that zone. Deploy and repeat the smoke test with the new origin and endpoint. The Worker accepts one site origin. Use a separate Worker and credentials if you keep a writable demo.
