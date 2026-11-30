# Resume builder demo

A resume builder with Auth0 login, a Netlify Function API, and MongoDB Atlas. Each signed-in account can create, view, edit, and delete its own experiences. Visitors can browse published resumes and open their public links without signing in. Use fictional data because saved experiences and images are public.

## Prerequisites

- Node.js 22.12 or newer and npm.
- A MongoDB Atlas cluster, a database user with permission to read and write the intended database, and network access configured to permit connections from your development environment and Netlify Functions.
- A MongoDB connection string that includes the intended database name. See MongoDB's documentation for URL-encoding special characters in credentials.

## Run locally

1. Copy `.env.example` to `.env` if needed. Set `MONGODB_URI` to your Atlas connection string and add the Auth0 values from the setup below.
2. Run `npm ci` and then `npm run dev`. Netlify CLI loads variables from `.env`. Open the local URL printed by the CLI.
3. Select **Log in** or **Sign up**, then use **My resume** to manage your experiences. Leave the end year blank for a current role. Use **Open public resume** to view or share the read-only page after saving your first experience.

## Configure Auth0

1. Create a **Single Page Application** for Resume Builder. You can use the same Auth0 tenant and connection as MyPokemon. Register the local origin (typically `http://localhost:8888`) and the deployed Netlify origin in **Allowed Callback URLs**, **Allowed Logout URLs**, and **Allowed Web Origins**.
2. Create an Auth0 API for Resume Builder with a distinct identifier (for example, `/api/resume-items`) and RS256 signing. In **Application Access Policy**, choose **Per-app authorization** for **User-Delegated Access**, and authorize the Resume Builder SPA in the API's **Application Access** tab. The app uses user sign-in and requires no custom API scopes. [Auth0 client grants](https://auth0.com/docs/get-started/applications/application-access-to-apis-client-grants)
3. Set `AUTH0_DOMAIN` to the Auth0 domain without `https://`, `AUTH0_CLIENT_ID` to the SPA Client ID, and `AUTH0_AUDIENCE` to the API identifier. Set these locally in `.env` and in Netlify with scope available to Functions. These three values are public and served to the SPA by `GET /api/auth-config`.

New items are assigned to an owner using the verified token issuer and subject. The API derives a stable public resume ID from those values and keeps the original Auth0 subject out of public responses. Each directory entry uses the most recently added experience as its label. Older items without an owner remain visible on the read-only **Sample resume** page.

### Optional images

Choose an image in the form to immediately crop it to a centered 640 by 640 square and upload it. The canvas exports a JPEG with a white background for transparent images. Save the experience to attach the uploaded image; uploading alone does not save the experience. Remove image clears the form's reference, and saving commits that removal. Cancel edit leaves the saved experience unchanged. A failed save keeps the uploaded ID for retry.

The hidden `image` field holds only the returned UUID. MongoDB stores that optional string; content type (`image/jpeg`), dimensions (640 by 640), and extension (`.jpg`) are fixed. Image bytes live in the `resume-images` Netlify Blobs store. The original file is not uploaded. Use fictional images suitable for this public demo.

Netlify Dev uses a separate local blob store. Use a development MongoDB database with it so local references do not replace references to deployed images. Netlify supplies blob credentials to deployed Functions; no storage credentials belong in browser code. A site-wide blob store survives redeploys and is shared across deploy contexts. A preview using a different MongoDB database must use a separate Netlify site for storage isolation; never manually run cleanup against mismatched storage and database data. See [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/).

## API

Each API function in `netlify/functions` defines its own path. Resume request and response bodies use JSON. The `resume_items` collection is chosen explicitly.

- `GET /api/resume-items` returns the sample resume as an array. Add `?resume=<resumeId>` to read one public resume.
- `GET /api/resume-items?directory=1` returns one preview per account with saved items, with `id`, `job_title`, and `employer`.
- `GET /api/resume-items?mine=1` requires a bearer access token and returns `{ items, resumeId }` for the signed-in owner.
- `POST /api/resume-item` requires a bearer access token. It accepts `job_title`, `start_year`, `employer`, `accomplishment`, and optional `end_year`, `url`, and `image`. It assigns ownership and returns the created item with HTTP 201.
- `PUT /api/resume-item?id=<id>` requires the owner's bearer access token. It replaces the experience fields and returns the updated item. Supply all required fields and any optional fields you want to keep.
- `DELETE /api/resume-item?id=<id>` requires the owner's bearer access token. It deletes an item and returns HTTP 200 with the deleted `id`.

For PUT and DELETE, `id` is the MongoDB `_id` returned by GET or POST. A missing or invalid token returns HTTP 401. A missing or malformed item ID, invalid JSON, or validation failure returns HTTP 400. A missing item or an item outside the caller's ownership returns HTTP 404. Mongoose casts and validates item fields. Years must be integers from 1900 to 2100. Required text fields are trimmed and limited to 100 characters for title and employer, and 1,000 for accomplishment.

Include the current `image` ID in PUT to retain it; omit it to remove the image reference. The form does this automatically. Deleting or replacing an experience does not immediately delete its image bytes.

Resume items also accept an optional `url` string with no character limit. The form uses a native `type="url"` input. Saved URLs appear below the accomplishment, with HTTP and HTTPS addresses rendered as links; items without a URL hide that line. Include the current URL in PUT to keep it, or omit it to remove it.

Example request body:

```json
{
  "job_title": "Software Developer",
  "start_year": 2020,
  "end_year": 2023,
  "employer": "Example Company",
  "accomplishment": "Improved the onboarding process."
}
```

### Image API and cleanup

- `POST /api/image` requires a bearer access token and accepts multipart form data with one `file` field containing the canvas-exported JPEG. It returns HTTP 201 with `{ "id": "<uuid>" }`. Let the browser set the multipart boundary.
- `GET /api/image?id=<uuid>` returns binary JPEG bytes. Missing/malformed IDs return HTTP 400; missing blobs return HTTP 404.
- Uploads must be nonempty JPEG files no larger than 2 MiB. Invalid multipart or missing files return HTTP 400, unsupported content returns HTTP 415, and oversized files return HTTP 413. The server checks MIME type and signature; it assumes the canvas dimensions and does not fully decode the image. Unsupported methods return HTTP 405; unexpected failures return HTTP 500.

`cleanup-images` runs daily at midnight UTC and removes blobs uploaded more than 24 hours ago that no resume item references. Each blob has only a server-generated `createdAt` timestamp as metadata. The function checks MongoDB before deleting; database failures stop cleanup. Invalid or missing timestamps are skipped. Referenced images survive regardless of age. Eligible abandoned uploads are normally removed 24–48 hours after upload; an old image that becomes unreferenced can be removed at the next run.

An unsaved form left open for more than a day may need its image reselected. A final reference recheck reduces concurrency risk, but the MongoDB lookup and blob deletion are not atomic. This simple scheduled function is intended for demo-sized stores.

Schedules run automatically only on published deploys. To check cleanup locally with disposable local images and a development database, start `npm run dev`, then run `npx netlify-cli functions:invoke cleanup-images`. On Netlify, use the function's Run now control and inspect its logs. See [Scheduled Functions](https://docs.netlify.com/build/functions/scheduled-functions/).

## Deploy on Netlify

Push the project to GitHub and connect the repository in the Netlify dashboard. The checked-in `netlify.toml` supplies the publish and function directories. Set `MONGODB_URI`, `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, and `AUTH0_AUDIENCE` for the relevant deployment contexts with a scope available to Functions, then deploy. Use a dedicated least-privileged database user and ensure Atlas network access permits Netlify's function infrastructure. After deployment, submit fictional data and reload the page to confirm that it persists.

## Manual verification

- Sign in with two test accounts. Create an experience in each account and verify that **My resume** shows only that account's items and both resumes appear in **Browse resumes**.
- Log out, open each public link, and verify that experiences and their images display. Try writing without a token, then try editing or deleting the first account's item using the second account's token. Expect HTTP 401 for the anonymous request and HTTP 404 for cross-account writes.
- Create, edit, and delete an experience without an image. Confirm that item validation still works and that deleting the last experience removes that account from the directory.
- Select portrait, landscape, square, small, and transparent images. Confirm the square preview fills its canvas and the saved image displays after reload.
- Edit text without replacing an image, then replace/remove it and save. Cancel an image edit and confirm the stored experience stays unchanged.
- Try an unreadable file and failed uploads/saves. Confirm useful feedback, preserved previous image state, and retry. Form actions should be disabled during upload.
- Check image API error responses and that successful GET responses contain JPEG bytes.
- Seed disposable local blobs with recent, old, invalid, and missing timestamps. Run cleanup: only old, unreferenced blobs should disappear. Referenced blobs and blobs exactly at the captured 24-hour cutoff should survive. Repeat the run and check that database failures stop deletion.

Automated tests are intentionally outside this demo's scope. The design and acceptance checklist are in [image-upload.md](image-upload.md).
