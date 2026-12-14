<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules

- List views (`*_list`) are typed through `src/lib/view-rows.ts`, never straight from the generated `Views` types. Why: the generated file marks every view column nullable and is rewritten on each migration.
- Dashboard and alert totals come from the `dashboard_summary()` database function (`src/lib/dashboard.ts`), not from downloading rows. Why: the lists hold thousands of rows and the function runs with the caller's RLS.
- List filters go through `useRemoteList` (`filters`, `where`, `or`) and are mirrored in validated route search params. Why: dashboard alerts link to pre-filtered lists; numeric-looking params arrive as numbers, so compare them as text.
- Tables render inside `hidden md:block`, paired with `MobileList`/`MobileCard` (`src/components/mobile-list.tsx`) for small screens. Why: tables must not scroll sideways on phones.
- Alert thresholds and their query conditions live as pure functions in `src/lib/asset-alerts.ts` with tests in `src/lib/__tests__`. Why: the dashboard counters and the list filters must agree.
- `audit_log.actor_id` is forced to the signed-in user by the `qa_audit_actor` trigger and the insert policy. Why: nobody may write history in someone else's name; only service-role code can set another actor.
- Trigger-only and admin `SECURITY DEFINER` functions have EXECUTE revoked from `anon`/`PUBLIC`. Why: they must not be callable through the public API.
- The dark theme class is applied only by the signed-in layout (`useTheme`). Why: the sign-in screen has its own fixed two-tone design.
