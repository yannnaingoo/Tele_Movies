# Git + GitHub push (first time)

This project folder had **no git repo**. Initialize **inside** `mmtele_movies` only (do not use a parent home-directory `.git`).

## 1) Create the GitHub repository

In a browser: [https://github.com/new](https://github.com/new)  
- Name: e.g. `mmtele_movies`  
- Private recommended  
- **Do not** add README/license (repo should be empty)

Or with GitHub CLI (after `gh auth login`):

```bash
cd /Users/yannaingoo/Downloads/mmtele_movies
gh auth login
gh repo create mmtele_movies --private --source=. --remote=origin --push
```

If you already created an empty repo on GitHub, use the commands in section 3.

## 2) Initialize git and commit

```bash
cd /Users/yannaingoo/Downloads/mmtele_movies

git init -b main

git add .

git status   # confirm .env.local / .env / .dev.vars are NOT listed

git commit -m "$(cat <<'EOF'
Prepare production deploy for Cloudflare Workers.

Add OpenNext/Wrangler config, performance indexes, and deployment docs.
EOF
)"
```

## 3) Push to GitHub

Replace `YOUR_USER` / repo name as needed:

```bash
cd /Users/yannaingoo/Downloads/mmtele_movies

git remote add origin https://github.com/YOUR_USER/mmtele_movies.git
# or SSH:
# git remote add origin git@github.com:YOUR_USER/mmtele_movies.git

git push -u origin main
```

Later updates:

```bash
cd /Users/yannaingoo/Downloads/mmtele_movies
git add .
git commit -m "Describe your change"
git push
```

## 4) Connect Cloudflare

1. Cloudflare Dashboard → **Workers & Pages** → **Create** → **Import a repository**.
2. Select `mmtele_movies`.
3. Configure:

| Field | Value |
|-------|--------|
| Root directory | `nextjs-frontend` |
| Build command | `npm run cf:build` |
| Deploy command | `npx wrangler deploy` |
| Node.js version | `20` |

4. Build variable: `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD` = `1`
5. Add all secrets from `nextjs-frontend/.env.example` (see [CLOUDFLARE_DEPLOY.md](./CLOUDFLARE_DEPLOY.md)).
6. Deploy → attach **Custom Domain**.
7. Set `NEXT_PUBLIC_SITE_URL` and `TELEGRAM_SITE_URL` to `https://your-domain.com` and redeploy.
8. On your VPS, cron the HTTP endpoints for Telegram + link health.

Full details: [CLOUDFLARE_DEPLOY.md](./CLOUDFLARE_DEPLOY.md).
