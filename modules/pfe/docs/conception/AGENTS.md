<!-- DOX framework: hierarchy of AGENTS.md work contracts. Nearest file controls local details; no child may weaken a parent. -->
# Conception · cas d'utilisation, séquences, modèle de données, tables SQL

## Core contract
- `index.html` is the conception page, static, in the Sceau documentation layout. It shows what the application does, never what it should do: a use case, a step or a column appears here only once it exists in `apps/`.
- Everything is generated from a source; edit the source, then run `outils/generer.sh`, never the produced files:
  - use cases: `outils/cas.py` (Graphviz lays out, the script draws the actors) → `diagrammes/cas-*.svg`;
  - login sequences: `diagrammes/sequence-*.mmd` (Mermaid, `diagrammes/mermaid.config.json`) → `.svg`;
  - conceptual model: `diagrammes/modele-conceptuel.dot` → `.svg`;
  - logical model, `sql/schema.sql`, the data dictionary and the SQL block of `index.html` (between `<!-- genere:… -->` markers): `outils/schema.py` reading an empty database after `prisma migrate deploy`, with the texts of `outils/descriptions.py`.
- The Prisma migrations stay the source of truth for the database; `sql/schema.sql` must replay on an empty database to the same `pg_dump -s` as the migrations.

## Update after editing
- New migration: add every new table and column to `outils/descriptions.py` (the generator stops on a missing description), regenerate, and replay `sql/schema.sql` on an empty database to compare.
- New route or rule visible to a profile: update the matching diagram in `outils/cas.py` and the captions in `index.html`.
- Diagram text uses Arial metrics (Arimo or Liberation Sans on Linux) so the SVG boxes fit the text on every machine.
