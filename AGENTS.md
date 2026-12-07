# Project Guide

- `public/index.html` is the single-page RAFADIGITALID interface and the deployed homepage. Markup, styling, and browser logic are kept together to preserve the standalone artifact.
- `netlify.toml` publishes `public/` directly. There is no package manager, framework, or build command.
- Keep UI copy in Indonesian and retain native, keyboard-accessible controls. Keep source assets inside `public/` when they are used by the page.
- Video generation uses the external backend contract in `README.md`. The browser remembers only the backend base URL. Do not add provider credentials to the browser or store uploaded media on this site.
