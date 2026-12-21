# Vue dashboard

Status: complete
Contract: brief.md
Branch: feat/vue-dashboard in /home/risan/projects/code/cf-analytics/.claude/worktrees/vue-dashboard — base main @ 4d6f86d

The Worker serves the Vue application and its Vite assets under the existing dashboard Access check. Vue Router keeps report links and the legacy Sites query working. The light theme uses Tailwind, self-hosted IBM Plex Sans and Mono, Lucide icons and a Reka UI site picker.

Pages and Sources have separate TanStack tables with sorting, fuzzy search and pagination over the rows in the breakdown. The Sites table opens installation code with syntax highlighting. The overview and engagement charts offer accessible data dialogs and CSV downloads.

The map uses locally bundled world-atlas shapes and country-flag-emoji-json SVGs. City data contains names and country codes only, so the city report is a ranked list. The three device charts apply report filters backed by matching D1 predicates and cache keys. No migrations, production SQL, tracking changes or repository rename are needed.
