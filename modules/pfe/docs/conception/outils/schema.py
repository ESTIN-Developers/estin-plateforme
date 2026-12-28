"""Lit le schéma d'une base migrée et produit les pièces de conception qui en dépendent.

    python3 conception/outils/schema.py postgresql://pfe:pfe@localhost:5432/pfe_conception

La base doit sortir de `prisma migrate deploy` sur une base vide. Le script écrit :
- conception/sql/schema.sql : les tables finales, rejouables sur une base vide ;
- conception/diagrammes/modele-logique.svg : le modèle logique (toutes les colonnes) ;
- le dictionnaire de données et le script SQL dans conception/index.html, entre les marqueurs
  <!-- genere:dictionnaire --> et <!-- genere:sql -->.
"""

import html
import json
import re
import subprocess
import sys
import textwrap
from pathlib import Path

from descriptions import DOMAINES, TABLES

RACINE = Path(__file__).resolve().parent.parent
POLICE = "Arial"


def requete(base: str, sql: str):
    sortie = subprocess.run(
        ["psql", base, "-X", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql],
        check=True, capture_output=True, text=True,
    ).stdout.strip()
    return json.loads(sortie) if sortie else []


def lire(base: str) -> dict:
    enums = requete(base, """
      select json_agg(json_build_object('nom', t.typname, 'valeurs',
        (select json_agg(e.enumlabel order by e.enumsortorder) from pg_enum e where e.enumtypid = t.oid))
        order by t.typname)
      from pg_type t join pg_namespace n on n.oid = t.typnamespace
      where n.nspname = 'public' and t.typtype = 'e'""")
    colonnes = requete(base, """
      select json_agg(json_build_object('table', c.relname, 'nom', a.attname,
        'type', format_type(a.atttypid, a.atttypmod), 'nonnul', a.attnotnull,
        'defaut', pg_get_expr(d.adbin, d.adrelid)) order by c.relname, a.attnum)
      from pg_attribute a join pg_class c on c.oid = a.attrelid
      join pg_namespace n on n.oid = c.relnamespace
      left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
      where n.nspname = 'public' and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
        and c.relname <> '_prisma_migrations'""")
    contraintes = requete(base, """
      select json_agg(json_build_object('table', c.relname, 'nom', k.conname, 'type', k.contype,
        'def', pg_get_constraintdef(k.oid), 'cible', f.relname,
        'colonnes', (select json_agg(a.attname order by x.n) from unnest(k.conkey) with ordinality x(num, n)
                     join pg_attribute a on a.attrelid = k.conrelid and a.attnum = x.num))
        order by c.relname, k.contype, k.conname)
      from pg_constraint k join pg_class c on c.oid = k.conrelid
      join pg_namespace n on n.oid = c.relnamespace left join pg_class f on f.oid = k.confrelid
      where n.nspname = 'public' and c.relname <> '_prisma_migrations' and k.contype in ('p', 'u', 'f', 'c')""")
    index = requete(base, """
      select json_agg(json_build_object('table', t.relname, 'nom', i.relname, 'unique', x.indisunique,
        'def', pg_get_indexdef(x.indexrelid),
        'colonnes', (select json_agg(a.attname order by k.n) from unnest(x.indkey) with ordinality k(num, n)
                     join pg_attribute a on a.attrelid = x.indrelid and a.attnum = k.num))
        order by t.relname, i.relname)
      from pg_index x join pg_class i on i.oid = x.indexrelid join pg_class t on t.oid = x.indrelid
      join pg_namespace n on n.oid = t.relnamespace
      where n.nspname = 'public' and t.relname <> '_prisma_migrations'
        and not exists (select 1 from pg_constraint k where k.conindid = x.indexrelid)""")
    fonctions = requete(base, """
      select json_agg(pg_get_functiondef(p.oid) order by p.proname)
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'""")
    declencheurs = requete(base, """
      select json_agg(pg_get_triggerdef(t.oid) order by t.tgname)
      from pg_trigger t join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and not t.tgisinternal""")
    return {
        "enums": enums or [],
        "colonnes": colonnes or [],
        "contraintes": contraintes or [],
        "index": index or [],
        "fonctions": fonctions or [],
        "declencheurs": declencheurs or [],
    }


def ordre_tables() -> list[str]:
    return [t for _, tables in DOMAINES for t in tables]


def verifier(schema: dict) -> None:
    en_base = {c["table"] for c in schema["colonnes"]}
    decrites = set(ordre_tables())
    erreurs = []
    if en_base != decrites or decrites != set(TABLES):
        erreurs.append(f"tables sans description : {sorted(en_base - decrites)}, en trop : {sorted(decrites - en_base)}")
    for c in schema["colonnes"]:
        if c["table"] in TABLES and c["nom"] not in TABLES[c["table"]][2]:
            erreurs.append(f"colonne sans description : {c['table']}.{c['nom']}")
    for t, (_, _, cols) in TABLES.items():
        for nom in cols:
            if not any(c["table"] == t and c["nom"] == nom for c in schema["colonnes"]):
                erreurs.append(f"colonne décrite mais absente : {t}.{nom}")
    if erreurs:
        sys.exit("\n".join(erreurs))


def q(nom: str) -> str:
    """Identifiant SQL, entre guillemets seulement quand c'est nécessaire."""
    return nom if re.fullmatch(r"[a-z_][a-z0-9_]*", nom) else f'"{nom}"'


def type_colonne(c: dict) -> str:
    if c["defaut"] and c["defaut"].startswith("nextval(") and c["type"] == "integer":
        return "serial"
    return c["type"].replace("public.", "")


# ---------- schema.sql ----------

def sql(schema: dict) -> str:
    par_table = lambda cle: {t: [x for x in schema[cle] if x["table"] == t] for t in ordre_tables()}
    colonnes, contraintes, index = par_table("colonnes"), par_table("contraintes"), par_table("index")
    l = [
        "-- Plateforme de gestion des PFE · ESTIN",
        "-- Tables finales de la base PostgreSQL.",
        "--",
        "-- Généré par conception/outils/schema.py à partir d'une base vide passée par toutes les",
        "-- migrations de apps/api/prisma/migrations. Les migrations restent la source de vérité :",
        "-- ce script sert à lire le schéma d'un coup d'œil et à le recréer à l'identique.",
        "",
        "-- ========== Types énumérés ==========",
        "",
    ]
    for e in schema["enums"]:
        valeurs = ",\n".join(f"  '{v}'" for v in e["valeurs"])
        l += [f'CREATE TYPE "{e["nom"]}" AS ENUM (\n{valeurs}\n);', ""]

    for domaine, tables in DOMAINES:
        l += [f"-- ========== {domaine} ==========", ""]
        for t in tables:
            titre, role, _ = TABLES[t]
            l.append(f"-- {titre}")
            l += [f"-- {ligne}" for ligne in textwrap.wrap(role, 92)]
            lignes = []
            for c in colonnes[t]:
                d = f"  {q(c['nom'])} {type_colonne(c)}"
                if c["nonnul"] and type_colonne(c) != "serial":
                    d += " NOT NULL"
                if c["defaut"] and not c["defaut"].startswith("nextval("):
                    d += f" DEFAULT {c['defaut']}"
                lignes.append(d)
            for k in sorted(contraintes[t], key=lambda k: "pcuf".index(k["type"])):
                lignes.append(f"  CONSTRAINT {q(k['nom'])} {k['def']}")
            l += [f"CREATE TABLE {q(t)} (", ",\n".join(lignes), ");", ""]
            for i in index[t]:
                l.append(i["def"].replace("public.", "").replace(" USING btree", "") + ";")
            if index[t]:
                l.append("")

    l += ["-- ========== Journal en ajout seul ==========", ""]
    for f in schema["fonctions"]:
        l += [f.replace("public.", "").strip() + ";", ""]
    for d in schema["declencheurs"]:
        l += [d.replace("public.", "") + ";", ""]
    return "\n".join(l).rstrip() + "\n"


# ---------- Modèle logique (Graphviz) ----------

ENCRE, TEINTE, TEXTE, TEXTE2, FILET, FILET_FORT = "#1D3F8F", "#E4E9F5", "#171717", "#4F4F4C", "#D6D6D2", "#6F6F6B"


def type_court(c: dict) -> str:
    t = c["type"].replace("public.", "").replace('"', "")
    t = t.replace("timestamp(3) with time zone", "timestamptz").replace("character varying", "varchar")
    return {"integer": "int", "boolean": "bool"}.get(t, t)


def dot(schema: dict) -> str:
    cles = {}
    for k in schema["contraintes"]:
        for col in k["colonnes"] or []:
            cles.setdefault((k["table"], col), set()).add({"p": "PK", "f": "FK", "u": "UK", "c": ""}[k["type"]])
    for i in schema["index"]:
        if i["unique"] and len(i["colonnes"]) == 1:
            cles.setdefault((i["table"], i["colonnes"][0]), set()).add("UK")
    uniques = {(i["table"], i["colonnes"][0]) for i in schema["index"] if i["unique"] and len(i["colonnes"]) == 1}
    uniques |= {(k["table"], k["colonnes"][0]) for k in schema["contraintes"] if k["type"] in "pu" and len(k["colonnes"]) == 1}

    l = [
        "digraph modele_logique {",
        f'  graph [rankdir=LR, splines=true, nodesep=0.3, ranksep=0.9, pad=0.2, bgcolor="transparent", fontname="{POLICE}", newrank=true];',
        f'  node [shape=plain, fontname="{POLICE}", fontsize=11, fontcolor="{TEXTE}"];',
        f'  edge [color="{TEXTE2}", penwidth=1.1, arrowsize=0.9, fontname="{POLICE}", fontsize=10, fontcolor="{TEXTE2}"];',
    ]
    for t in ordre_tables():
        lignes = [f'<TR><TD COLSPAN="3" BGCOLOR="{ENCRE}" ALIGN="LEFT"><FONT COLOR="#FFFFFF"><B>{t}</B></FONT></TD></TR>']
        for c in [c for c in schema["colonnes"] if c["table"] == t]:
            marques = sorted(cles.get((t, c["nom"]), set()) - {""}, key=["PK", "FK", "UK"].index)
            nom = f'<B>{c["nom"]}</B>' if "PK" in marques else c["nom"]
            if not c["nonnul"]:
                nom += f'<FONT COLOR="{TEXTE2}"> ?</FONT>'
            lignes.append(
                f'<TR><TD ALIGN="LEFT" PORT="{c["nom"]}">{nom}</TD>'
                f'<TD ALIGN="LEFT"><FONT COLOR="{TEXTE2}">{html.escape(type_court(c))}</FONT></TD>'
                + (f'<TD ALIGN="LEFT" PORT="{c["nom"]}_d"><FONT COLOR="{ENCRE}">{" ".join(marques)}</FONT></TD></TR>' if marques else f'<TD PORT="{c["nom"]}_d"></TD></TR>')
            )
        corps = "".join(lignes)
        l.append(f'  {t} [label=<<TABLE BORDER="1" COLOR="{FILET_FORT}" CELLBORDER="0" CELLSPACING="0" CELLPADDING="4" BGCOLOR="#FFFFFF">{corps}</TABLE>>];')
    # Liens tracés de la table référencée (à gauche) vers la table qui porte la clé étrangère :
    # patte d'oie côté « plusieurs », cercle quand la clé peut rester vide.
    for k in schema["contraintes"]:
        if k["type"] != "f":
            continue
        col = k["colonnes"][0]
        nonnul = next(c["nonnul"] for c in schema["colonnes"] if c["table"] == k["table"] and c["nom"] == col)
        unique = (k["table"], col) in uniques
        cote_fils = ("tee" if unique else "crow") + ("tee" if nonnul else "odot")
        cote_parent = "teetee" if nonnul else "teeodot"
        l.append(f'  {k["cible"]}:id_d:e -> {k["table"]}:{col}:w [dir=both, arrowtail={cote_parent}, arrowhead={cote_fils}];')
    l.append("}")
    return "\n".join(l) + "\n"


# ---------- Dictionnaire (HTML) ----------

def type_lisible(c: dict) -> str:
    t = type_colonne(c).replace('"', "")
    return t.replace("timestamp(3) with time zone", "timestamptz(3)").replace("character varying", "varchar")


def defaut_lisible(c: dict) -> str:
    if not c["defaut"]:
        return ""
    if c["defaut"].startswith("nextval("):
        return "auto"
    return re.sub(r"::[A-Za-z\"]+$", "", c["defaut"])


def dictionnaire(schema: dict) -> str:
    tables = len({c["table"] for c in schema["colonnes"]})
    l = [
        f'<p class="chiffres"><span><b>{tables}</b> tables</span><span><b>{len(schema["colonnes"])}</b> colonnes</span>'
        f'<span><b>{len(schema["enums"])}</b> types énumérés</span><span><b>{sum(k["type"] == "f" for k in schema["contraintes"])}</b> clés étrangères</span>'
        f'<span><b>{len(schema["index"])}</b> index</span></p>',
        '<h3 class="sub-title" id="types">Types énumérés</h3>',
        '<div class="defile"><table class="spec dd"><thead><tr><th scope="col">Type</th><th scope="col">Valeurs</th><th scope="col">Colonnes</th></tr></thead><tbody>',
    ]
    for e in schema["enums"]:
        colonnes = [f'{c["table"]}.{c["nom"]}' for c in schema["colonnes"] if c["type"].replace("public.", "").strip('"') == e["nom"]]
        l.append(
            f'<tr><td class="ref">{e["nom"]}</td><td class="ref t2">{", ".join(e["valeurs"])}</td>'
            f'<td class="ref t2">{"<br>".join(colonnes)}</td></tr>'
        )
    l.append("</tbody></table></div>")
    l.append('<h3 class="sub-title" id="dictionnaire">Dictionnaire de données</h3>')
    for domaine, tables in DOMAINES:
        liens = "".join(f'<a href="#t-{t}">{t}</a>' for t in tables)
        l.append(f'<p class="index-tables"><span class="t2">{html.escape(domaine)}</span>{liens}</p>')
    for domaine, tables in DOMAINES:
        l.append(f'<h4 class="domaine">{html.escape(domaine)}</h4>')
        for t in tables:
            titre, role, descr = TABLES[t]
            cles = {}
            for k in [k for k in schema["contraintes"] if k["table"] == t]:
                for col in k["colonnes"] or []:
                    if k["type"] == "p":
                        cles.setdefault(col, []).append("Clé primaire" if len(k["colonnes"]) == 1 else "Clé primaire (composée)")
                    elif k["type"] == "f":
                        cles.setdefault(col, []).append(f'→ <a href="#t-{k["cible"]}">{k["cible"]}</a>')
            for i in [i for i in schema["index"] if i["table"] == t and i["unique"]]:
                for col in i["colonnes"]:
                    cles.setdefault(col, []).append("Unique" if len(i["colonnes"]) == 1 else f'Unique avec {", ".join(x for x in i["colonnes"] if x != col)}')
            l.append(f'<div class="table-dd" id="t-{t}">')
            l.append(f'<h5><span class="ref">{t}</span> <span class="t2">{html.escape(titre)}</span></h5>')
            l.append(f'<p class="sec-desc small">{html.escape(role)}</p>')
            l.append('<div class="defile"><table class="spec dd"><thead><tr><th scope="col">Colonne</th><th scope="col">Type</th><th scope="col">Facultatif</th><th scope="col">Défaut</th><th scope="col">Clés</th><th scope="col">Description</th></tr></thead><tbody>')
            for c in [c for c in schema["colonnes"] if c["table"] == t]:
                l.append(
                    f'<tr><td class="ref">{c["nom"]}</td><td class="ref t2">{html.escape(type_lisible(c))}</td>'
                    f'<td>{"" if c["nonnul"] else "oui"}</td><td class="ref t2">{html.escape(defaut_lisible(c))}</td>'
                    f'<td class="cles">{"<br>".join(cles.get(c["nom"], []))}</td><td>{html.escape(descr[c["nom"]])}</td></tr>'
                )
            l.append("</tbody></table></div></div>")
    return "\n".join(l)


def remplacer(page: str, marqueur: str, contenu: str) -> str:
    motif = re.compile(rf"(<!-- genere:{marqueur} -->).*?(<!-- /genere:{marqueur} -->)", re.S)
    if not motif.search(page):
        sys.exit(f"marqueur genere:{marqueur} introuvable dans index.html")
    return motif.sub(lambda m: f"{m.group(1)}\n{contenu}\n{m.group(2)}", page)


def main() -> None:
    base = sys.argv[1] if len(sys.argv) > 1 else "postgresql://pfe:pfe@localhost:5432/pfe_conception"
    schema = lire(base)
    verifier(schema)

    script = sql(schema)
    (RACINE / "sql").mkdir(exist_ok=True)
    (RACINE / "sql" / "schema.sql").write_text(script, encoding="utf-8")

    svg = subprocess.run(["dot", "-Tsvg"], input=dot(schema), capture_output=True, text=True, check=True).stdout
    (RACINE / "diagrammes" / "modele-logique.svg").write_text(re.sub(r"<!--.*?-->\n?", "", svg, flags=re.S), encoding="utf-8")

    page = RACINE / "index.html"
    if page.exists():
        contenu = page.read_text(encoding="utf-8")
        contenu = remplacer(contenu, "dictionnaire", dictionnaire(schema))
        contenu = remplacer(contenu, "sql", f'<pre class="code"><code>{html.escape(script)}</code></pre>')
        page.write_text(contenu, encoding="utf-8")
    tables = len({c["table"] for c in schema["colonnes"]})
    print(f"{tables} tables, {len(schema['colonnes'])} colonnes, {len(schema['enums'])} types énumérés")


if __name__ == "__main__":
    main()
