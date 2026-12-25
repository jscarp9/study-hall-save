# Study hall online backup

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/jscarp9/study-hall-server)

A small Cloudflare Worker that stores backups for the Study hall app. The app encrypts everything on the device first, so this server never sees readable data. It keeps many versions and has no delete.

Keep the Worker name `study-hall-save` when deploying. The app looks for it by that name.
