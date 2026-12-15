# ClutchWare Server Builder

Premium black-and-purple Discord server builder dashboard.

## Features
- Discord OAuth2 sign-in with state validation.
- Access limited to the CW server owner and members with Discord Administrator permission.
- Gaming, Community and Support & Store setup templates.
- Creates missing categories and channels only; never deletes or overwrites existing channels.
- Confirmation phrase required before building.
- Health endpoint at `/health`.

## Deploy on Render
1. Create a Render Blueprint from this repository, or create a Node Web Service.
2. Build command: `npm install`; start command: `npm start`.
3. Add the environment variables shown in `.env.example`.
4. In Discord Developer Portal > OAuth2, add `https://YOUR-RENDER-URL/auth/discord/callback` as a redirect URI.
5. Invite the bot to the CW server with the `bot` and `applications.commands` scopes and the Manage Channels permission.
6. Give the bot role a position high enough to manage the channels/roles you intend it to manage.

## Required environment
See `.env.example`. Never commit your real `.env` file or share bot tokens.

## Important
Set `GUILD_ID` to the target server and `ADMIN_ROLE_IDS` to the exact Discord role IDs allowed into the dashboard. The server owner is also allowed. This initial version builds channel/category layouts only; it does not create roles, delete channels, or change existing permissions. Add a persistent session store before using this for a larger production deployment.