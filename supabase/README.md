# Galaxy Christmas Tree · Supabase Sharing Backend Setup

This directory provides an isolated sharing backend for the Christmas tree, defaulting to Supabase project `zpqbbawremufcxxszgde` (to switch to a separate project, update `src/config/supabase.js`).

## Isolated Resources

- Tables: `public.tree_share_capacity`, `public.tree_share_quota`, `public.tree_shares`, `public.tree_share_sessions`, `public.tree_share_objects`, `public.tree_share_object_refs`, `public.tree_share_cleanup`, `public.tree_share_revoked_targets`
- Transactional RPC: `public.tree_share_transaction(p_action text, p_input jsonb)`
- Private Storage bucket: `tree-share-photos` (allows `image/jpeg` only, max 300 KiB per file)
- Edge Function: `tree-share`

## Deployment Steps

1. **Create database tables & private bucket**: Run [tree-share.sql](./tree-share.sql) in the Supabase SQL Editor.
2. **Audit Storage policies**: Ensure `storage.objects` has no existing wildcard policies allowing `anon`/`authenticated` read/write access to `tree-share-photos`.
3. **Deploy Edge Function**: Deploy `supabase/functions/tree-share/`.
4. **Disable legacy gateway JWT check**: In the Supabase Dashboard, turn off **Verify JWT with legacy secret** for `tree-share` (the project uses a Publishable Key and verifies anonymous browser credentials and `tree_shares` permissions inside the function).
5. **Minimal smoke test**: Test `begin -> upload -> finish -> read -> revoke -> clear` with a tiny synthetic JPEG, clean up test data, then build and deploy to GitHub Pages.
