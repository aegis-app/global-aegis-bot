# Contributing

This project follows the unified development workflow shared across
the maintainer's repositories (adopted from aegis-app/aegis-bot).

## Development workflow

1. **Open an issue first.** Every change starts with an issue (use
   the issue templates). Describe the purpose, the planned work,
   and the definition of done.
2. **Create a branch from `main`** named `<type>/<issue-number>-<slug>`,
   e.g. `feat/12-map-rendering`, `fix/9-stale-guard`, `docs/3-readme`.
3. **Implement and test.** Run `npm run build` and `npm test`
   locally; both must pass.
4. **Open a pull request.** Fill in the PR template and link the
   issue with `Closes #<number>`.
5. **Merge with "Rebase and merge"** to keep the history of `main`
   linear, then delete the branch.

## Commit messages

Commit messages use **Conventional Commits with English subjects**:

```
feat: add regional map rendering
fix: baseline stale events replayed after reconnect
docs: record the region box table in DESIGN.md
```

Types in use: `feat`, `fix`, `docs`, `test`, `chore`, `refactor`.

## Releases

1. Bump the version in `package.json` and add a CHANGELOG entry.
2. Tag the commit `vX.Y.Z` and push the tag.
3. Publish a notes-only GitHub Release from the CHANGELOG entry.
