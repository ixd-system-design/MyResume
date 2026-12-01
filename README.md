# Resume builder demo

A resume builder with Auth0 login, a Netlify Function API, and MongoDB Atlas. Each signed-in account can set a public display name and create, view, edit, and delete its own experiences. Visitors can browse the public directory and open a person's resume without signing in. Use fictional data because the display name, saved experiences, and images are public.

## Run locally

1. From the project folder, use Node.js 22.12 or newer and run `npm ci`.
2. Set up a MongoDB Atlas cluster with a database user that can read and write your demo database. Add your development IP address to the Atlas IP access list. Copy the driver's connection string, fill in its credentials, and include a database name such as `resume_demo`. [Connect to an Atlas cluster](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/)
3. Copy `.env.example` to `.env` if it does not already exist. Set `MONGODB_URI` to your connection string and fill in the two Auth0 settings below. Keep `.env` local because it contains the MongoDB credentials.
4. Run `npm run dev` and open the URL printed by Netlify Dev, usually `http://localhost:8888`. Netlify Dev serves the page and the API functions. Restart it after changing `.env`.

## Configure Auth0

1. In the Auth0 Dashboard, create an application of type **Single Page Application**. In its settings, add the exact origin printed by Netlify Dev to **Allowed Callback URLs**, **Allowed Logout URLs**, and **Allowed Web Origins**. Use the origin only, such as `http://localhost:8888`.
2. Create an API with the exact identifier `/api/resume-items` and choose **RS256** signing. This is the built-in audience, the name the API expects to find in tokens issued for MyResume.
3. In the API's **Application Access Policy**, choose **Per-app authorization** for **User-Delegated Access**. In **Application Access**, grant the MyResume SPA **User-Delegated Access**. The demo requires no custom scopes. [Auth0 client grants](https://auth0.com/docs/get-started/applications/application-access-to-apis-client-grants)
4. Copy the SPA's **Domain** into `AUTH0_DOMAIN` as a hostname without `https://` or a trailing slash. Copy its **Client ID** into `AUTH0_CLIENT_ID`. Both are public settings.

## Try the demo

1. Select **Log in**. In **My resume**, save a fictional **Public display name** and add a fictional experience. Leave the end year blank for a current role.
2. Edit or delete an experience in **My resume**. After saving at least one item, select **Browse resumes** and choose your public name to see the public view.
3. Open MyResume in a private window and choose the same name in **Browse resumes**. Guests can see the person's display name and all of their experiences. If a person hasn’t set a name, the directory uses their newest experience as its label.

MyResume switches views on one page. The same Auth0 client stays in memory while you browse.

If the login buttons are missing, open `/api/auth-config` on your local site. A **503** with `null` means the domain or client ID is missing or the domain format is invalid. A **200** means the app loaded its public settings. If Auth0 still rejects login, check the callback URL and the SPA's API access. If experiences fail to load, check `MONGODB_URI` and the Atlas IP access list.

## Follow an authenticated request

1. [Browser sign-in](public/auth.js) loads the public settings, opens Auth0 Universal Login, and handles the return to the app.
2. [The resume editor](public/app.js) uses `authorizedFetch()` to send the access token with requests for **My resume**, item changes, and uploads.
3. [Server token verification](server/auth.js) checks the token's signature, issuer, audience, expiration, and client. It derives a stable owner ID from the verified issuer and subject.
4. [The write function](netlify/functions/resume-item.js) assigns this owner ID when it creates an item. For edits and deletes, it matches both the MongoDB item ID and the verified owner ID. [Public reads](netlify/functions/resume-items.js) can use a resume ID to display experiences without a token.

## How profiles and experiences fit together

`resume_users` stores one profile per person with an ID and a public display name. `resume_items` stores one document per experience. Each item has an `ownerId` that matches the profile's ID, so one profile can have many experiences. The app uses that ID to load the person's experiences when you select a name. Profiles store the name explicitly saved in MyResume. Auth0 email addresses and other account fields stay out of these MongoDB records.

### Optional images

Choose an image in the form to immediately crop it to a centered 640 by 640 square and upload it. The canvas exports a JPEG with a white background for transparent images. Save the experience to attach the uploaded image; uploading alone does not save the experience. Remove image clears the form's reference, and saving commits that removal. Cancel edit leaves the saved experience unchanged. A failed save keeps the uploaded ID for retry.

The hidden `image` field holds only the returned UUID. MongoDB stores that optional string; content type (`image/jpeg`), dimensions (640 by 640), and extension (`.jpg`) are fixed. Image bytes live in the `resume-images` Netlify Blobs store. The original file is not uploaded. Use fictional images suitable for this public demo.

Netlify Dev uses a separate local blob store. Use a development MongoDB database with it so local references do not replace references to deployed images. Netlify supplies blob credentials to deployed Functions; no storage credentials belong in browser code. A site-wide blob store survives redeploys and is shared across deploy contexts. A preview using a different MongoDB database must use a separate Netlify site for storage isolation; never manually run cleanup against mismatched storage and database data. See [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/).

## API

Each API function in `netlify/functions` defines its own path. Resume request and response bodies use JSON. The `resume_items` collection is chosen explicitly.

- `GET /api/resume-items?resume=<resumeId>` returns one person's public experiences as an array.
- `GET /api/resume-items?directory=1` returns one preview per account with saved items, with `id`, `displayName` when set, and the newest item's `job_title` and `employer` for the fallback label.
- `GET /api/resume-items?mine=1` requires a bearer access token and returns `{ items, resumeId }` for the signed-in owner.
- `GET /api/resume-profile?resume=<resumeId>` returns `{ displayName }` publicly. With no `resume` parameter, the request requires a bearer token and returns the caller's own name. An unset name returns an empty string.
- `PUT /api/resume-profile` requires a bearer token and saves `{ displayName }` for the caller. Use up to 80 characters, or send an empty string to clear the name.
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

1. Push the project to GitHub and connect the repository in Netlify. The checked-in `netlify.toml` sets the publish and functions directories.
2. Add `MONGODB_URI`, `AUTH0_DOMAIN`, and `AUTH0_CLIENT_ID` to Netlify with **Functions** scope. Mark the MongoDB URI as secret and enter the two Auth0 settings as regular variables. If you previously set `AUTH0_AUDIENCE`, remove it before redeploying. Netlify can still scan for the old value if it was marked as a secret. [Netlify secret scanning](https://docs.netlify.com/build/environment-variables/secrets-controller/)
3. Add the deployed Netlify origin to the three allowed URL fields in the Auth0 SPA settings. Ensure Atlas permits connections from Netlify Functions. Deploy, sign in, save a fictional item, and reload to confirm it persists.

## Manual verification

- Sign in with two test accounts. Give each a public display name and save fictional experiences. Verify that each name appears once in **Browse resumes** and opens all experiences from that account. Change a name and check that the directory updates.
- Log out and choose each name in **Browse resumes**. Verify that experiences and their images display. Try writing without a token, then try editing or deleting the first account's item using the second account's token. Expect HTTP 401 for the anonymous request and HTTP 404 for cross-account writes.
- Create, edit, and delete an experience without an image. Confirm that item validation still works and that deleting the last experience removes that account from the directory.
- Select portrait, landscape, square, small, and transparent images. Confirm the square preview fills its canvas and the saved image displays after reload.
- Edit text without replacing an image, then replace/remove it and save. Cancel an image edit and confirm the stored experience stays unchanged.
- Try an unreadable file and failed uploads/saves. Confirm useful feedback, preserved previous image state, and retry. Form actions should be disabled during upload.
- Check image API error responses and that successful GET responses contain JPEG bytes.
- Seed disposable local blobs with recent, old, invalid, and missing timestamps. Run cleanup: only old, unreferenced blobs should disappear. Referenced blobs and blobs exactly at the captured 24-hour cutoff should survive. Repeat the run and check that database failures stop deletion.

Automated tests are intentionally outside this demo's scope. The design and acceptance checklist are in [image-upload.md](image-upload.md).
