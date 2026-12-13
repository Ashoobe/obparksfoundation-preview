# Oak Brook Park District Foundation — Website

Public website + staff admin ("Foundation Studio") for **obparksfoundation.org**, built to run on
**Azure Static Web Apps** and deploy from **Azure DevOps**.

* **Public site** – modern, accessible (skip link, keyboard menus, alt text, reduced-motion), mobile friendly.
* **Staff admin** at `/admin` – sign in with Microsoft (Entra ID). Staff can create pages, choose where each page
  appears in the menu/sub-menu, type in a Word-style editor (font, exact px size, color, alignment, bullets,
  numbering), place pictures (banner / background / left / right / inside the text), add buttons that link to
  the Little Green Light donation forms, and upload public files (PDF, Word, Excel…).
* All existing content, images, PDFs, menu structure and donation links were migrated from the old Drupal site
  (`scripts/migrate.mjs`).

## Run it on your computer

```powershell
npm.cmd install
npm.cmd run dev          # http://127.0.0.1:5173  (admin at /admin, no login needed locally)
```

Local edits are saved to the `content/` folder (and uploads to `.dev-data/`), so they can be committed.

## Deploy to Azure

1. **Create the Static Web App** (Azure portal → Static Web Apps → Create). Plan: **Standard** (recommended, see below).
   Deployment source: *Other* (Azure DevOps pipeline). Copy the **deployment token**.
2. **Storage account** – create a general-purpose v2 storage account (LRS). Copy its connection string.
3. In the Static Web App → *Environment variables* add:
   | Name | Value |
   | --- | --- |
   | `STORAGE_CONNECTION_STRING` | the storage account connection string |
   | `ADMIN_EMAILS` | comma-separated staff emails allowed to edit, e.g. `haliotte@obparks.org,rjones@obparks.org` |
4. **Azure DevOps** – push this folder to a repo, create a pipeline from `azure-pipelines.yml`, and add a secret
   variable `deployment_token` with the token from step 1.
5. **Custom domain** – Static Web App → *Custom domains* → add `obparksfoundation.org` and `www`, then update DNS at
   the registrar (Azure shows the exact records). SSL is automatic.

### Who can edit?
Staff sign in at `/admin` with Microsoft. The API only accepts changes from emails listed in `ADMIN_EMAILS`.
On the **Standard** plan you can also lock sign-in to your own Entra tenant (custom auth provider); on **Free**
any Microsoft account can *sign in* but cannot *edit* unless it is on `ADMIN_EMAILS`.

### How content is stored
`content/` in the repo is the **starting content**. After the first deploy, edits made in the admin are stored in
Blob Storage and take priority, so re-deploying never overwrites staff edits. (To reset a page back to the repo
version, delete its blob `pages/<slug>.json` in the `content` container.)

## Project layout

| Path | What it is |
| --- | --- |
| `src/` | Public site + admin (TypeScript, no framework) |
| `content/` | Migrated pages (`pages/*.json`) and settings/menu (`site.json`) |
| `public/sites`, `public/themes` | Migrated images & PDFs (optimized from 216 MB to ~31 MB) |
| `api/` | Azure Functions API (content, uploads, contact form, auth check) |
| `dev/api-dev.mjs` | Local stand-in for the API used by `npm run dev` |
| `staticwebapp.config.json` | Routing, auth rules, security headers |
| `azure-pipelines.yml` | Azure DevOps build + deploy |
| `scripts/` | `migrate.mjs` (Drupal backup → JSON), `optimize-images.mjs`, `prepare-api.mjs` |

## Known follow-ups
* Contact-form messages are stored (see Admin → Site → *Show messages*). Hook up email (Azure Communication Services
  or a Power Automate flow) if staff want an email for each message.
* Photos that were inside Drupal article text were exported without their position, so they appear as a gallery at
  the end of the page — staff can move them in the editor.
* Hyperlinks inside migrated article body text were not captured by the export; external links mentioned are listed
  under a "Links" heading at the end of each article.
