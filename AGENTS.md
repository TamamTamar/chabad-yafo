# Public design system

Read [docs/public-design-system.md](docs/public-design-system.md) before changing public buttons or fields.

- New public buttons must use `styles/_public-controls.scss` mixins; new public fields must explicitly opt into the public mixins in `styles/_form-fields.scss`. Use semantic `$public-*` tokens from `_variables.scss`; do not create page-specific button/field designs.
- Preserve the existing brand, content, native semantics, validation, handlers, payloads and refs. Local styles are for layout and documented contextual needs; do not restore pill buttons as the form default or add shadows, gradients or animations when consolidating controls.
- Keep public styles explicitly scoped in CSS Modules. Do not change legacy token values, global base rules, or admin defaults. Inspect direct and indirect admin consumers before changing shared Sass/components.
- Review desktop, tablet, mobile and focus/error/disabled/loading states. Verify compiled CSS and visual parity for unaffected admin consumers. Migrate only the pages authorized for the current task.

## Git and deployments

- GitHub is the source of truth for project code. Before starting a task, verify that the work is based on the latest `origin/main`.
- Record completed work in clear commits for each task. Do not leave completed work as undocumented local changes.
- Push or deploy only with explicit approval. Every deployment must use a commit available on GitHub.
- After deploying, verify that the local release commit, GitHub, Railway, and Netlify agree.
- Use separate branches and worktrees when isolation helps. Document them and synchronize the primary checkout when the task is complete.
- Preserve work that has not been integrated and avoid reverting previous improvements.
