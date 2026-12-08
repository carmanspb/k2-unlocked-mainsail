# K2 Unlocked Mainsail agent instructions

Start with the [shared K2 Unlocked agent instructions](https://github.com/carmanspb/k2-unlocked/blob/develop/AGENTS.md) and follow the linked guides for your task. Use `../k2-unlocked/AGENTS.md` when the sibling checkout belongs to `carmanspb/k2-unlocked` and reflects the current `develop` guidance. Otherwise, use GitHub. Report when neither source is accessible.

## Mainsail-specific rules

Verify that `origin` identifies `carmanspb/k2-unlocked-mainsail`. Target `develop` for standalone K2 Unlocked PRs and the dependency branch for stacked changes. Follow the [Mainsail contribution guide](agent_docs/CONTRIBUTING.md) for Conventional Commits and commit sign-off. Use the shared K2 Unlocked PR workflow for work in this fork. Promote `develop` to `main` with a merge commit. Keep the separate `Upstream_Mainsail` branch pristine, and integrate upstream changes through `develop`. Follow the [shared release pipeline](https://github.com/carmanspb/k2-unlocked/blob/develop/docs/development/package-releases.md).

Mainsail is a Vue 2.7 + TypeScript web interface for Klipper 3D printer firmware, using Vuetify 2, Vuex 3, and Vite.

> **CRITICAL:** Use **Vue Class Components** with decorators (`@Component`, `@Prop`, `@Watch`).
> Do NOT use Vue 3 `<script setup>` or Options API syntax.

### Commands

- `npm run serve` - Dev server (port 8080)
- `npm run build` - Production build
- `npm run lint:fix` - Fix linting
- `npm run format` - Format code
- `npm run test:unit` - Unit tests (Vitest)
- `npm run test:ui` - E2E tests (Cypress)

### Local guides

| Topic                             | File                                                         |
| --------------------------------- | ------------------------------------------------------------ |
| Project structure & store modules | [agent_docs/ARCHITECTURE.md](agent_docs/ARCHITECTURE.md)     |
| Vue Class Components & TypeScript | [agent_docs/VUE_TYPESCRIPT.md](agent_docs/VUE_TYPESCRIPT.md) |
| Formatting, naming, patterns      | [agent_docs/CODE_STYLE.md](agent_docs/CODE_STYLE.md)         |
| Vuetify, icons, i18n              | [agent_docs/UI_I18N.md](agent_docs/UI_I18N.md)               |
| Code review checklist             | [agent_docs/CODE_REVIEW.md](agent_docs/CODE_REVIEW.md)       |
| Git workflow & PRs                | [agent_docs/CONTRIBUTING.md](agent_docs/CONTRIBUTING.md)     |
