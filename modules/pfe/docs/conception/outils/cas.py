"""Diagrammes de cas d'utilisation : Graphviz place les éléments, ce script dessine les acteurs.

    python3 conception/outils/cas.py

Chaque diagramme est décrit ci-dessous (acteurs, cas, liens). Le script écrit, pour chacun,
conception/diagrammes/cas-<nom>.svg.
"""

import re
import struct
import subprocess
import tempfile
import zlib
from pathlib import Path

DIAGRAMMES = Path(__file__).resolve().parent.parent / "diagrammes"
POLICE = "Arial"
ENCRE, TEINTE, TEXTE, TEXTE2, FILET_FORT, RELIEF = "#1D3F8F", "#E4E9F5", "#171717", "#4F4F4C", "#6F6F6B", "#EBEBE8"
L_ACTEUR, H_ACTEUR = 30, 46

# Acteurs secondaires : systèmes extérieurs, dessinés en boîte « système ».
SYSTEMES = {
    "google": "Google\n(OpenID Connect)",
    "courriel": "Serveur de courriel\n(SMTP)",
    "antivirus": "Antivirus\n(ClamAV)",
}

# Notation des liens : ("a", acteur, cas) association, ("i", base, inclus) « include »,
# ("e", base, extension) « extend », ("g", enfant, parent) généralisation entre acteurs.
CAS = {
    "ensemble": {
        "titre": "Plateforme de gestion des PFE",
        "acteurs": {"etudiant": "Étudiant", "enseignant": "Enseignant", "scolarite": "Scolarité"},
        "systemes": ["antivirus", "courriel"],
        "cas": {
            "catalogue": "Consulter le catalogue\ndes sujets",
            "postuler": "Postuler à un sujet",
            "pieces": "Déposer le mémoire et\nle rapport de plagiat",
            "dossier": "Suivre son dossier\net sa soutenance",
            "proposer": "Proposer un sujet",
            "candidatures": "Traiter les candidatures",
            "autorisation": "Déposer l'autorisation\nde soutenance",
            "rapport": "Déposer le rapport\nde soutenance",
            "verifier": "Vérifier les sujets",
            "affectations": "Suivre les affectations\net les dossiers",
            "programmer": "Programmer\nune soutenance",
            "archiver": "Archiver un dossier",
            "parametrer": "Paramétrer la plateforme",
            "journal": "Consulter le journal",
            "fichier": "Contrôler le fichier\n(PDF, taille, virus)",
            "notifier": "Notifier par avis\net courriel",
        },
        "liens": [
            ("a", "etudiant", "catalogue"), ("a", "etudiant", "postuler"), ("a", "etudiant", "pieces"),
            ("a", "etudiant", "dossier"),
            ("a", "enseignant", "proposer"), ("a", "enseignant", "candidatures"),
            ("a", "enseignant", "autorisation"), ("a", "enseignant", "rapport"),
            ("a", "scolarite", "verifier"), ("a", "scolarite", "affectations"), ("a", "scolarite", "programmer"),
            ("a", "scolarite", "rapport"), ("a", "scolarite", "archiver"), ("a", "scolarite", "parametrer"),
            ("a", "scolarite", "journal"),
            ("i", "pieces", "fichier"), ("i", "autorisation", "fichier"), ("i", "rapport", "fichier"),
            ("i", "candidatures", "notifier"), ("i", "verifier", "notifier"), ("i", "programmer", "notifier"),
            ("a", "fichier", "antivirus"), ("a", "notifier", "courriel"),
        ],
    },
    "commun": {
        "titre": "Authentification et parties communes",
        "acteurs": {"utilisateur": "Utilisateur", "etudiant": "Étudiant", "enseignant": "Enseignant", "scolarite": "Scolarité"},
        "generalisations": ["etudiant", "enseignant", "scolarite"],
        "systemes": ["google", "courriel"],
        "cas": {
            "connecter": "Se connecter avec\nson mot de passe",
            "cnx-google": "Se connecter\navec Google",
            "oubli": "Réinitialiser\nson mot de passe",
            "deconnecter": "Se déconnecter",
            "avis": "Consulter ses avis",
            "lire": "Marquer les avis\ncomme lus",
            "telecharger": "Télécharger une pièce\nd'un dossier",
            "session": "Vérifier la session\n(12 h, 30 min d'inactivité)",
        },
        "liens": [
            ("g", "etudiant", "utilisateur"), ("g", "enseignant", "utilisateur"), ("g", "scolarite", "utilisateur"),
            ("a", "utilisateur", "connecter"), ("a", "utilisateur", "deconnecter"), ("a", "utilisateur", "avis"),
            ("a", "utilisateur", "telecharger"),
            ("e", "connecter", "cnx-google"), ("e", "connecter", "oubli"), ("e", "avis", "lire"),
            ("i", "avis", "session"), ("i", "telecharger", "session"),
            ("a", "cnx-google", "google"), ("a", "oubli", "courriel"),
        ],
    },
    "etudiant": {
        "titre": "Espace étudiant",
        "acteurs": {"etudiant": "Étudiant"},
        "systemes": ["antivirus"],
        "cas": {
            "catalogue": "Consulter le catalogue\ndes sujets",
            "filtrer": "Rechercher et filtrer\n(domaine, mots)",
            "sujet": "Consulter un sujet",
            "postuler": "Postuler à un sujet",
            "eligibilite": "Vérifier l'éligibilité\n(non affecté, N candidatures,\nsujet ouvert et non complet)",
            "candidatures": "Suivre ses candidatures",
            "retirer": "Retirer une candidature\n(avant la clôture)",
            "dossier": "Consulter son dossier PFE",
            "memoire": "Déposer le mémoire final",
            "plagiat": "Déposer le rapport\nde plagiat",
            "remplacer": "Remplacer une pièce\n(avant la programmation)",
            "fichier": "Contrôler le fichier\n(PDF, taille, virus)",
            "soutenance": "Consulter sa soutenance\n(date, salle, jury, décision)",
        },
        "liens": [
            ("a", "etudiant", "catalogue"), ("a", "etudiant", "sujet"), ("a", "etudiant", "postuler"),
            ("a", "etudiant", "candidatures"), ("a", "etudiant", "dossier"), ("a", "etudiant", "memoire"),
            ("a", "etudiant", "plagiat"), ("a", "etudiant", "soutenance"),
            ("e", "catalogue", "filtrer"), ("i", "postuler", "eligibilite"), ("e", "candidatures", "retirer"),
            ("i", "memoire", "fichier"), ("i", "plagiat", "fichier"),
            ("e", "memoire", "remplacer"), ("e", "plagiat", "remplacer"),
            ("a", "fichier", "antivirus"),
        ],
    },
    "enseignant": {
        "titre": "Espace enseignant",
        "acteurs": {"enseignant": "Enseignant\n(encadrant)", "president": "Président\ndu jury"},
        "generalisations": ["president"],
        "meme_colonne": True,
        "systemes_a_part": True,
        "systemes": ["antivirus"],
        "cas": {
            "rediger": "Rédiger un sujet\n(brouillon)",
            "soumettre": "Soumettre un sujet\nà la scolarité",
            "corriger": "Corriger un sujet\nà modifier",
            "supprimer": "Supprimer un brouillon",
            "cloturer": "Clôturer un sujet",
            "candidatures": "Consulter les\ncandidatures reçues",
            "accepter": "Accepter une\ncandidature",
            "affecter": "Affecter l'étudiant\n(retire ses autres\ncandidatures)",
            "refuser": "Refuser une candidature\n(motif)",
            "encadres": "Suivre ses étudiants\nencadrés",
            "autorisation": "Déposer l'autorisation\nde soutenance",
            "jurys": "Consulter ses jurys",
            "rapport": "Déposer le rapport\nde soutenance",
            "decision": "Saisir la décision\net la note",
            "fichier": "Contrôler le fichier\n(PDF, taille, virus)",
        },
        "liens": [
            ("g", "president", "enseignant"),
            ("a", "enseignant", "rediger"), ("a", "enseignant", "soumettre"), ("a", "enseignant", "corriger"),
            ("a", "enseignant", "supprimer"), ("a", "enseignant", "cloturer"), ("a", "enseignant", "candidatures"),
            ("a", "enseignant", "encadres"), ("a", "enseignant", "autorisation"), ("a", "enseignant", "jurys"),
            ("a", "president", "rapport"),
            ("e", "candidatures", "accepter"), ("e", "candidatures", "refuser"), ("i", "accepter", "affecter"),
            ("i", "autorisation", "fichier"), ("i", "rapport", "fichier"), ("i", "rapport", "decision"),
            ("a", "fichier", "antivirus"),
        ],
    },
    "scolarite-suivi": {
        "titre": "Scolarité : sujets, affectations et dossiers",
        "acteurs": {"scolarite": "Scolarité"},
        "systemes": ["courriel"],
        "cas": {
            "tableau": "Consulter le tableau\nde bord",
            "exporter": "Exporter l'état des\naffectations (Excel, PDF)",
            "prendre": "Prendre en charge\nun sujet",
            "decider": "Décider d'un sujet\n(valider, demander des\nmodifications, refuser)",
            "affectations": "Contrôler les affectations",
            "annuler": "Annuler une affectation\n(sans pièce déposée)",
            "dossiers": "Suivre les dossiers",
            "rappel": "Envoyer un rappel\nde pièce manquante",
            "archiver": "Archiver un dossier",
            "journal": "Consulter le journal",
            "exporter-journal": "Exporter le journal",
            "notifier": "Notifier par avis\net courriel",
        },
        "liens": [
            ("a", "scolarite", "tableau"), ("a", "scolarite", "prendre"), ("a", "scolarite", "decider"),
            ("a", "scolarite", "affectations"), ("a", "scolarite", "dossiers"), ("a", "scolarite", "archiver"),
            ("a", "scolarite", "journal"),
            ("e", "tableau", "exporter"), ("e", "affectations", "annuler"), ("e", "dossiers", "rappel"),
            ("e", "journal", "exporter-journal"),
            ("i", "decider", "notifier"), ("i", "annuler", "notifier"), ("i", "rappel", "notifier"),
            ("i", "archiver", "notifier"),
            ("a", "notifier", "courriel"),
        ],
    },
    "scolarite-soutenances": {
        "titre": "Scolarité : soutenances et paramètres",
        "acteurs": {"scolarite": "Scolarité"},
        "systemes": ["antivirus", "courriel"],
        "cas": {
            "programmer": "Programmer une soutenance\n(plage, salle, jury)",
            "conflits": "Vérifier les conflits\n(salle, jury, étudiant)",
            "deplacer": "Déplacer ou annuler\nune soutenance",
            "rapport": "Déposer le rapport\nde soutenance",
            "campagne": "Paramétrer la campagne\n(dates, limites)",
            "salles": "Gérer les salles\net les plages",
            "comptes": "Importer les comptes\n(CSV)",
            "gerer": "Débloquer un compte,\nautoriser un juré",
            "courriels": "Régler les courriels\n(événements, expéditeur)",
            "essai": "Envoyer un courriel\nd'essai",
            "fichier": "Contrôler le fichier\n(taille, virus)",
            "notifier": "Notifier par avis\net courriel",
        },
        "liens": [
            ("a", "scolarite", "programmer"), ("a", "scolarite", "rapport"), ("a", "scolarite", "campagne"),
            ("a", "scolarite", "salles"), ("a", "scolarite", "comptes"), ("a", "scolarite", "gerer"),
            ("a", "scolarite", "courriels"),
            ("i", "programmer", "conflits"), ("e", "programmer", "deplacer"), ("i", "programmer", "notifier"),
            ("i", "rapport", "fichier"), ("i", "rapport", "notifier"), ("i", "deplacer", "notifier"),
            ("i", "comptes", "fichier"), ("e", "courriels", "essai"),
            ("a", "fichier", "antivirus"), ("a", "notifier", "courriel"), ("a", "essai", "courriel"),
        ],
    },
}


def etiquette(texte: str) -> str:
    return texte.replace('"', '\\"').replace("\n", "\\n")


def html(texte: str) -> str:
    return texte.replace("&", "&amp;").replace("<", "&lt;").replace("\n", "<BR/>")


def dot(nom: str, d: dict, image: Path) -> str:
    l = [
        f"digraph cas_{nom.replace('-', '_')} {{",
        f'  graph [rankdir=LR, newrank=true, nodesep=0.22, ranksep=0.55, pad=0.25, bgcolor="transparent", fontname="{POLICE}"];',
        f'  node [fontname="{POLICE}", fontsize=12, fontcolor="{TEXTE}"];',
        f'  edge [fontname="{POLICE}", fontsize=10.5, fontcolor="{TEXTE2}", color="{TEXTE2}", arrowsize=0.8, penwidth=1.1];',
    ]
    for a, libelle in d["acteurs"].items():
        l.append(
            f'  {a} [shape=plain, label=<<TABLE BORDER="0" CELLSPACING="0" CELLPADDING="2">'
            f'<TR><TD FIXEDSIZE="TRUE" WIDTH="{L_ACTEUR}" HEIGHT="{H_ACTEUR}"><IMG SRC="{image}"/></TD></TR>'
            f'<TR><TD>{html(libelle)}</TD></TR></TABLE>>];'
        )
    for s in d.get("systemes", []):
        l.append(
            f'  {s} [shape=box, style="filled", fillcolor="{RELIEF}", color="{FILET_FORT}", margin="0.12,0.06", '
            f'label=<<FONT POINT-SIZE="10" COLOR="{TEXTE2}">«système»</FONT><BR/>{html(SYSTEMES[s])}>];'
        )
    l.append(
        f'  subgraph cluster_systeme {{ label=<<B>{html(d["titre"])}</B>>; labeljust=l; fontsize=13; '
        f'style="filled"; fillcolor="#FFFFFF"; color="{FILET_FORT}"; margin=14;'
    )
    for c, libelle in d["cas"].items():
        l.append(
            f'    "{c}" [shape=ellipse, style="filled", fillcolor="{TEINTE}", color="{ENCRE}", margin="0.06,0.04", label="{etiquette(libelle)}"];'
        )
    l.append("  }")
    # Acteurs à gauche. Avec une généralisation, les acteurs spécialisés passent devant l'acteur
    # général (flèche vers la droite), sauf si le diagramme les veut dans la même colonne.
    if d.get("generalisations") and not d.get("meme_colonne"):
        l.append(f'  {{ rank=min; {"; ".join(d["generalisations"])} }}')
    else:
        l.append(f'  {{ rank=min; {"; ".join(d["acteurs"])} }}')
    if d.get("systemes"):
        l.append(f'  {{ rank=max; {"; ".join(d["systemes"])} }}')
    if d.get("systemes_a_part"):
        # Liens invisibles : les systèmes ont leur propre colonne, à droite de tous les cas.
        l += [f'  "{c}" -> {d["systemes"][0]} [style=invis, weight=0];' for c in d["cas"]]
    for genre, x, y in d["liens"]:
        x, y = f'"{x}"', f'"{y}"'
        if genre == "a":
            # Poids fort : le cas reste dans la colonne voisine de son acteur, le système près de son cas.
            l.append(f"  {x} -> {y} [dir=none, weight=4];")
        elif genre == "i":
            l.append(f'  {x} -> {y} [style=dashed, arrowhead=vee, label="«include»"];')
        elif genre == "e":
            # Tracé de la base vers l'extension pour la mise en page, flèche vers la base.
            l.append(f'  {x} -> {y} [style=dashed, dir=back, arrowtail=vee, label="«extend»"];')
        elif genre == "g":
            l.append(f"  {x} -> {y} [arrowhead=empty, arrowsize=1.2];")
    l.append("}")
    return "\n".join(l) + "\n"


def bonhomme(x: float, y: float, w: float, h: float) -> str:
    cx, s = x + w / 2, h / H_ACTEUR
    t = lambda v: y + v * s
    trait = f'stroke="{TEXTE}" stroke-width="1.6" fill="none" stroke-linecap="round"'
    return (
        f'<g class="acteur"><circle cx="{cx:.1f}" cy="{t(7):.1f}" r="{6 * s:.1f}" {trait}/>'
        f'<path d="M{cx:.1f},{t(13):.1f} V{t(30):.1f} M{cx - 11 * s:.1f},{t(19):.1f} H{cx + 11 * s:.1f} '
        f'M{cx - 9 * s:.1f},{t(44):.1f} L{cx:.1f},{t(30):.1f} L{cx + 9 * s:.1f},{t(44):.1f}" {trait}/></g>'
    )


def remplacer_images(svg: str, image: Path) -> str:
    motif = re.compile(r"<image [^>]*?/>")

    def un(m: re.Match) -> str:
        balise = m.group(0)
        if str(image) not in balise:
            return balise
        v = {k: float(re.sub(r"[^0-9.\-]", "", re.search(rf'\b{k}="([^"]+)"', balise).group(1))) for k in ("x", "y", "width", "height")}
        return bonhomme(v["x"], v["y"], v["width"], v["height"])

    svg = motif.sub(un, svg)
    if str(image) in svg:
        raise SystemExit("une image d'acteur n'a pas été remplacée")
    return svg


def png_vide(w: int, h: int) -> bytes:
    def bloc(genre: bytes, donnees: bytes) -> bytes:
        return struct.pack(">I", len(donnees)) + genre + donnees + struct.pack(">I", zlib.crc32(genre + donnees))

    lignes = b"".join(b"\0" + b"\0\0\0\0" * w for _ in range(h))
    return (
        b"\x89PNG\r\n\x1a\n"
        + bloc(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
        + bloc(b"IDAT", zlib.compress(lignes))
        + bloc(b"IEND", b"")
    )


def main() -> None:
    with tempfile.TemporaryDirectory() as dossier:
        # Graphviz réserve la place de l'acteur avec une image vide (il ne lit pas les SVG vides),
        # remplacée ensuite par le bonhomme.
        image = Path(dossier) / "acteur.png"
        image.write_bytes(png_vide(L_ACTEUR, H_ACTEUR))
        for nom, d in CAS.items():
            svg = subprocess.run(
                ["dot", "-Tsvg"], input=dot(nom, d, image), capture_output=True, text=True, check=True
            ).stdout
            # Commentaires de Graphviz retirés : ils contiennent le chemin temporaire de l'image.
            svg = re.sub(r"<!--.*?-->\n?", "", svg, flags=re.S)
            (DIAGRAMMES / f"cas-{nom}.svg").write_text(remplacer_images(svg, image), encoding="utf-8")
            print(f"cas-{nom}.svg")


if __name__ == "__main__":
    main()
