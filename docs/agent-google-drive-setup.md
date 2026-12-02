# Google Drive durable setup

## Operator deployment prerequisites
Enable Google Drive API in the existing Google Cloud project. Configure the web OAuth client redirect URI exactly: https://cluster-note-api.xcxc84584.workers.dev/oauth/drive/callback . Keep the existing authorized JavaScript origin. Publish the OAuth consent app when ready and meet applicable Google verification requirements. Testing-mode external refresh tokens can expire after seven days.

Run database/migrations/20261202-drive.sql against Neon before deploying Worker. Set GOOGLE_DRIVE_CLIENT_SECRET and DRIVE_TOKEN_KEY using wrangler secret put (32 random bytes encoded standard base64 for DRIVE_TOKEN_KEY). Never commit secrets. Back up the encryption key securely; changing it without migration makes stored tokens unreadable. Deploy Worker before publishing frontend.

The authorization code uses one-time database state, PKCE, account-subject check and drive.file. Tokens are never returned to the browser. Refresh tokens are encrypted with AES-GCM and owner-associated data. User can verify or disconnect the repository; disconnect removes local server binding, does not delete Drive files, and removes stored credentials when no other bindings remain. Google-wide grant revocation is available in Google Account settings. Setup currently uses interactive Google sign-in for its separate Note session; the Drive grant itself survives across devices. No Agent execution, file migration, GitHub or R2 implementation.
