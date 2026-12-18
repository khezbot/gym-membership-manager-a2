# Postman collections

| File | Work package | Requirements | Requests | Checks |
|---|---|---|---|---|
| `WP1.postman_collection.json` | WP1 Membership expiry (Mohammad) | FR-09, NFR-05 | 8 | 16 |
| `WP2.postman_collection.json` | WP2 Concession pricing (Felix) | FR-10, NFR-06 | 19 | 28 |
| `WP4.postman_collection.json` | WP4 Front-desk check-in (George) | FR-12, NFR-08 | 14 | 27 |

## How to run them

1. In Postman: **Import** → choose the file.
2. Start the backend: `cd backend && npm run dev` (the API runs on http://localhost:5001).
3. WP1 and WP4: run `npm run seed:demo` in `backend/` first, then fill in `adminPassword` and `demoPassword` under the collection's **Variables** (Current value). No passwords are stored in these files.
4. Open the collection → **Run** → **Run collection**. Every check should pass.

WP2 registers a new test member on every run, so it needs no other set-up.

To test the deployed app instead, set `baseUrl` to `http://<load balancer DNS name>`.
