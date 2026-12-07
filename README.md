# RAFADIGITALID — AI Photo to Video

RAFADIGITALID is an Indonesian-language photo-to-video interface served as a static page with a Netlify Functions backend. The bundled backend uses the official Runway Image to Video API with the `gen4_turbo` model. No package install or build command is required.

## Run locally

Run `netlify dev --port 8889` from the project root, then open `http://localhost:8889`. The page uses the same-origin backend by default. Set `RUNWAYML_API_SECRET` as a secret Netlify environment variable available to Functions in the intended deploy context. Local generation needs the variable in the `dev` context. Use a key from a Runway API organization with API credits available. Without it the backend reports that generation is not configured; it does not return sample results.

## Video workflow

- Choose a JPG, PNG, or WebP up to 10 MiB. For the bundled backend, the browser converts photos above 3 MiB to a smaller JPEG before uploading. Photos and prompts are forwarded to Runway and not stored by this site.
- Runway generates 5- or 10-second videos in 9:16, 16:9, or 1:1. The backend includes camera and character directions and motion intensity in the prompt; they are not deterministic model controls.
- The page polls the provider's real job status. Successful results can be played and downloaded as MP4. The signed result link lasts up to two hours and the video is streamed without permanent storage. Download the file to keep it. The Netlify proxy serves at most 19 MB per response; use a shorter duration for an oversized result.
- The API is public in a context where the key is set. A domain-wide submission rate limit helps reduce abuse but does not replace controlling access or monitoring Runway credit usage.

## Backend contract

Use **Koneksi Backend** to override the default with the base URL of a compatible backend. Clear the field to use this site's Functions again. The deployed page expects HTTPS; HTTP is accepted for local development on loopback addresses. This URL is a browser preference; never put provider credentials in it.

| Endpoint | Expected behavior |
| --- | --- |
| `GET /api/health` | Returns a truthy `provider` when a key is configured. The key is only verified when used by Runway. |
| `POST /api/generate` | Accepts multipart fields `image`, `prompt`, `duration`, `ratio`, `camera`, `character`, and `intensity`; returns `202` with JSON `jobId`. |
| `GET /api/jobs/:id` | Returns JSON with `status` and optional `progress` (0–100). A `done` result must include `videoUrl`; a `failed` result ends polling. |
| `GET /api/jobs/:id/video` | The bundled backend's temporary, same-origin MP4 stream. |

For a separately hosted compatible backend, allow the site's origin through CORS. Cross-origin video also needs CORS for the download button.
