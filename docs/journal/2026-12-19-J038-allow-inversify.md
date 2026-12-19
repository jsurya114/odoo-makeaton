# J-038: Dependency injection with Inversify is allowed

- Date: 19 December 2026
- Contributor/agent: Jasil M, with Claude (AI-assisted)
- Branch / issue / PR: `docs/allow-inversify` → `develop`; unblocks PR #45
- Summary: The engineering standards forbade a dependency-injection container (§4) and required lead approval for new dependencies (§1). The lead decided that for the final round the application should show a structured composition root, so Inversify is approved and the standards now describe how to use it.
- Decisions: One container per module, typed tokens, `reflect-metadata` imported once, fakes bound in tests. Existing function-style modules are left alone. A module does not mix both styles. The risk accepted is extra setup (decorator settings, a polyfill) in exchange for visible structure; the previous review point on PR #45 (remove Inversify) is withdrawn.
- Database and migrations: None.
- Checks and results: documentation only; `npm run check` passes.
- Follow-ups: PR #45 still needs the payment-notification fix and the money-cast fix from the review. Check `tsconfig` decorator options when the first container lands.
