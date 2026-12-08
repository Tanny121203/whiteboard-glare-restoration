# Temporary presentation deployment

Keep the backend bound to 127.0.0.1. Set WB_DEMO_KEY to a random secret of at least 24 characters and WB_CORS_ORIGINS to the exact Netlify HTTPS origin before starting the server. Never put the access key in Git, Netlify build variables, or a URL. Share only with authorized presentation participants. Without a key, do not start a public tunnel.

The Netlify frontend has a connection form accessible via its Online/Offline control. Enter the HTTPS Quick Tunnel origin and the access key, then Connect. Credentials live only in browser memory. Refreshing requires reentry. Local development without a tunnel uses blank fields.

The asynchronous API submits one model job at a time, polls status and fetches the PNG when complete. Results are held in RAM, expire for retrieval after 15 minutes and are pruned on new submissions. The server admits at most one inference at a time. The existing synchronous route is blocked in presentation mode. Stop after current remains cooperative only between models, not within a model. These measures are for a short controlled demonstration, not production security or guaranteed uptime. Stop the tunnel and server when done.
