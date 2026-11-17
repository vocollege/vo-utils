# Package URL and Configuration Contracts

`vo-utils` is not a deployed site and owns no server routes. Its three npm packages are consumed by all VO-College frontends, and they centralize parts of the URL behavior used to reach `vo-app`, document storage, and admin pages.

## Packages

| Package | URL responsibility |
| --- | --- |
| `@vocollege/app` | Runtime configuration, auth redirects/logout, GraphQL HTTP/subscription clients, and document GraphQL client |
| `@vocollege/components` | Shared UI that builds admin session/user URLs and uses configured API bases for file management |
| `@vocollege/theme` | No URL behavior; shared MUI theme, CSS, fonts/assets |

## `VoConfig` URL Contract

Consumer applications initialize these values; the package defaults are empty strings:

| Setting | Composition/use |
| --- | --- |
| `BASE_URL` | Current frontend base URL |
| `AUTH` | Frontend auth callback path, normally `/auth` |
| `HOME` | Frontend home path, normally `/` |
| `LOGIN` | Frontend login path, normally `/login` |
| `AUTH_BASE_URL` | Shared `vo-app` auth host |
| `AUTH_ENDPOINT` | OAuth prefix, normally `/oauth` |
| `AUTH_LOGIN` | Backend login path, normally `/login` |
| `API_BASE_URL` | Shared `vo-app` HTTP host |
| `API_ENDPOINT` | REST prefix, normally `/api/v1` |
| `API_GRAPHQL` | GraphQL path, normally `/api/v1/graphql` |
| `API_SUBSCRIPTIONS_BASE_URL` | Websocket/subscription host, currently relevant to `vo-validig` |
| `API_GRAPHQL_SUBSCRIPTIONS` | Subscription path, normally `/api/v1/graphql` |
| `DOCS_BASE_URL` | Document API host |
| `DOCS_ENDPOINT` | Document REST prefix, normally `/api/v1` |
| `DOCS_GRAPHQL` | Document GraphQL path, normally `/api/v1/graphql` |
| `ADMIN_BASE_URL` | `vo-admin` base used by shared account/session UI |

## URLs Constructed by Shared Packages

| Package/module | Result |
| --- | --- |
| `@vocollege/app` `VoApi` | `API_BASE_URL + API_GRAPHQL` |
| `@vocollege/app` `VoApi` subscriptions | `API_SUBSCRIPTIONS_BASE_URL + API_GRAPHQL_SUBSCRIPTIONS` |
| `@vocollege/app` `VoDocs` | `DOCS_BASE_URL + DOCS_GRAPHQL` |
| `@vocollege/app` `VoAuth` | `BASE_URL + AUTH` for the frontend callback |
| `@vocollege/app` `VoRouter.logout` | `AUTH_BASE_URL + /logout`, with redirect back to the frontend |
| `@vocollege/components` account session | `ADMIN_BASE_URL + /session` |
| `@vocollege/components` user editor | `ADMIN_BASE_URL + /users/:id` plus query parameters |
| `@vocollege/components` file manager | Requests against `API_BASE_URL` |

## Direct Asset URL

`@vocollege/components` currently contains a fallback/example account image at `https://vofront-files.vo-college.se/uploads/e1896b00-a244-4263-bb2b-29e136974cd1.jpg?d=100x100`.

## Change Safety

- Changing a configuration key, concatenation rule, callback path, or default affects every consuming frontend.
- Keep base URLs free of unexpected trailing slashes because paths are concatenated directly.
- Validate `vo-admin`, `vo-front`, `vo-pages`, `vo-cert`, and `vo-validig` after public URL-contract changes.
- Backend endpoints referenced here are implemented by the shared `vo-app` service; update both repositories together when the contract changes.
