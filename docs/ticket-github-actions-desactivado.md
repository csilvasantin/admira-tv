# Ticket para GitHub Support: Actions desactivado en la cuenta csilvasantin (28-nov-2026)

Preparado por SubNeo · MacStudio. **Lo abre Carlos** en <https://support.github.com/contact> (categoría: Actions / Account).
Sin secretos: no incluye tokens ni datos de facturación más allá de lo que se ve en la propia cuenta.

---

**Subject:** Account appears flagged: profile/repos 404 when logged out and "Actions has been disabled for this user", no notice

**Body:**

Hello,

GitHub Actions stopped running for every repository on my personal account **csilvasantin** on **2026-11-28 at about 14:12 UTC**. Since then no workflow run has been created in any of my repositories, for any trigger:

- **push**: e.g. `csilvasantin/admira-tv` pushes to `main` at 21:47 UTC and 21:57 UTC (commits `5c633c77`, `3d09ecb3`) and `csilvasantin/32.-ConsejoAdmiraNextGame` at 22:04 UTC created no run. Check suites from other apps (Vercel, Render, Cursor, Claude) were created for the same commits, so the push events were delivered.
- **schedule**: a `*/10 * * * *` keep-alive workflow in `csilvasantin/32.-ConsejoAdmiraNextGame` has not run since.
- **workflow_dispatch**: `POST /repos/csilvasantin/32.-ConsejoAdmiraNextGame/actions/workflows/266391293/dispatches` at 22:47 UTC returned **HTTP 422 "Actions has been disabled for this user."**

The last runs on the account were at 14:07–14:12 UTC the same day (`32.-ConsejoAdmiraNextGame`, `admira-store`), all successful.

What we checked on our side:
- Plan: Free. Billing shows $0 billable for November; Actions compute well within the included amount (private repositories used ~583 of 2,000 included minutes). No spending-limit or budget warnings, no banners and no notifications or emails about Actions being disabled.
- Account is not suspended; 2FA is enabled.
- Repository settings: Actions enabled, "Allow all actions"; workflows are active and valid (they ran normally until that time).
- githubstatus.com shows Actions as operational.

In addition, **my account appears to be hidden from the public**: logged out, `https://github.com/csilvasantin`, `https://github.com/csilvasantin/admira-tv`, `https://api.github.com/repos/csilvasantin/admira-tv` and `https://raw.githubusercontent.com/csilvasantin/<repo>/main/README.md` all return **404** (checked 2026-11-29 ~00:00 UTC), while they work when signed in. It looks like the account has been flagged. I have not received any email about it. Please review the flag; these are public repositories of my company (Admira Digital Networks S.L.).

Side note: in `csilvasantin/admira-tv` the workflow-runs listing (`GET /repos/csilvasantin/admira-tv/actions/runs`) reports `total_count: 4` with the latest run on 2026-10-23, although runs exist after that date when queried by `head_sha` (e.g. run 45798480421 on 2026-11-26). The listing index seems stale.

Could you tell us why Actions was disabled for this user and re-enable it? These workflows deploy our company website (admira.tv, Admira Digital Networks S.L.) and we are deploying by hand meanwhile.

Thank you,
Carlos Silva
