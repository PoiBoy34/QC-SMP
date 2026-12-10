#!/usr/bin/env python3
"""Génère le datapack de l'île du spawn (LQDM-Ile.zip) : une île enneigée qui flotte dans le ciel,
avec une place, un grand sapin de Noël décoré, des cadeaux, des cannes en sucre d'orge,
un bonhomme de neige, des îlots flottants autour et un mot de bienvenue.

Le monde du spawn est un monde vide (monde « plat » d'une couche d'air, voir generateur_spawn
dans group_vars/all.yml) : l'île flotte vers y=100, son dessous est un cône de roche.
L'île est construite une fois par la fonction lqdm:ile/construire (tâche tasks/ile.yml).
Tout est déterministe : relancer donne exactement la même île.

Usage : python3 outils/ile.py   → contenu/generes/spawn/LQDM-Ile.zip
"""
import io
import json
import math
import random
import zipfile
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
SORTIE = RACINE / "contenu" / "generes" / "spawn" / "LQDM-Ile.zip"

SOL = 100         # hauteur du sol au bord de l'île
PLACE_Y = 103     # sol de la place et du sapin
SAPIN = (0, -17)  # centre du sapin (au nord de la place)

rnd = random.Random(25122026)
cmds: list[str] = []


def c(s: str) -> None:
    cmds.append(s)


def rayon(theta: float) -> float:
    """Bord de l'île : un cercle irrégulier, pour ne pas faire « rond au compas »."""
    return 27 + 3.5 * math.sin(3 * theta + 1.0) + 2.0 * math.sin(5 * theta + 2.3) + 1.2 * math.sin(9 * theta)


def zone_plate(x: int, z: int) -> bool:
    """Endroits mis à plat à la hauteur de la place : la place, le chemin et le pied du sapin."""
    if x * x + z * z <= 10 * 10:
        return True
    if abs(x) <= 2 and SAPIN[1] <= z <= 0:
        return True
    dx, dz = x - SAPIN[0], z - SAPIN[1]
    return dx * dx + dz * dz <= 7 * 7


# --- 1. Terrain --------------------------------------------------------------------
haut: dict[tuple[int, int], int] = {}   # hauteur du sol de l'île (y du bloc du dessus)
ROCHES = ["stone"] * 6 + ["andesite", "tuff", "cobblestone", "mossy_cobblestone"]


def colonne(x: int, z: int, t: int, profondeur: int, neige: bool = True) -> None:
    """Une colonne d'île flottante : roche en dessous (pointe du cône), terre, herbe enneigée."""
    bas = t - profondeur
    if t - 4 >= bas:
        c(f"fill {x} {bas} {z} {x} {t - 4} {z} stone")
        # quelques blocs variés sur le dessous, pour que la pointe ne soit pas toute lisse
        c(f"setblock {x} {bas} {z} {rnd.choice(ROCHES)}")
    c(f"fill {x} {max(bas, t - 3)} {z} {x} {t - 1} {z} dirt")
    c(f"setblock {x} {t} {z} grass_block[snowy=true]")
    if neige:
        c(f"setblock {x} {t + 1} {z} snow")


for x in range(-40, 41):
    for z in range(-40, 41):
        r = math.hypot(x, z)
        R = rayon(math.atan2(z, x))
        d = r / R
        if d > 1:
            continue
        # Dessus : bombé doux, 100 au bord et ~104 au centre ; la place est mise à plat
        t = SOL + int(round(4.0 * (1 - d ** 1.7)))
        if zone_plate(x, z):
            t = PLACE_Y
        haut[(x, z)] = t
        # Dessous : cône irrégulier, jusqu'à ~25 blocs de profondeur au centre
        prof = 3 + int(round(22 * (1 - d) ** 0.9 + 2.5 * math.sin(x * 0.7) * math.cos(z * 0.55)))
        colonne(x, z, t, max(3, prof), neige=not zone_plate(x, z))

# Îlots flottants autour (chacun avec un petit sapin, plus bas à l'ajout des sapins)
ILOTS = [(31, -24, 96, 6), (-33, 17, 108, 5), (21, 31, 92, 5), (-26, -30, 99, 4)]
for cx, cz, cy, rr in ILOTS:
    for x in range(cx - rr, cx + rr + 1):
        for z in range(cz - rr, cz + rr + 1):
            d = math.hypot(x - cx, z - cz) / rr
            if d > 1:
                continue
            t = cy + int(round(1.5 * (1 - d)))
            haut[(x, z)] = t
            colonne(x, z, t, 2 + int(round(rr * 1.6 * (1 - d) ** 0.8)))

# --- 2. La place (rayon 7) -----------------------------------------------------------
for x in range(-7, 8):
    for z in range(-7, 8):
        r2 = x * x + z * z
        if r2 > 7 * 7 + 3:
            continue
        if r2 <= 2:
            b = "chiseled_stone_bricks"
        elif abs(r2 - 5 * 5) <= 4:
            b = "polished_andesite"
        else:
            b = rnd.choice(["stone_bricks"] * 5 + ["mossy_stone_bricks", "cracked_stone_bricks"])
        c(f"setblock {x} {PLACE_Y} {z} {b}")
# Chemin de la place au sapin
for z in range(SAPIN[1] + 4, -6):
    for x in (-1, 0, 1):
        c(f"setblock {x} {PLACE_Y} {z} {'polished_andesite' if x == 0 else 'stone_bricks'}")

# Lampadaires autour de la place (sauf devant le chemin du nord et le chemin du sud)
for k in range(8):
    a = k * math.pi / 4 + math.pi / 8
    x, z = int(round(8.5 * math.cos(a))), int(round(8.5 * math.sin(a)))
    c(f"fill {x} {PLACE_Y + 1} {z} {x} {PLACE_Y + 2} {z} spruce_fence")
    c(f"setblock {x} {PLACE_Y + 3} {z} lantern")

# Point d'apparition : la rosace du centre, avec quatre lumières au ras du sol
for x, z in ((2, 0), (-2, 0), (0, 2), (0, -2)):
    c(f"setblock {x} {PLACE_Y} {z} sea_lantern")

# Banc à l'est (à l'ouest : le babillard, plus bas)
for z in (-1, 0, 1):
    c(f"setblock 5 {PLACE_Y + 1} {z} spruce_stairs[facing=east]")

# --- 3. Le grand sapin ---------------------------------------------------------------
sx, sz = SAPIN
c(f"fill {sx - 6} {PLACE_Y} {sz - 6} {sx + 6} {PLACE_Y} {sz + 6} snow_block replace grass_block")
pied, cime = PLACE_Y + 1, PLACE_Y + 19
c(f"fill {sx} {pied} {sz} {sx} {cime - 1} {sz} spruce_log")
decorations = ["red_concrete"] * 4 + ["gold_block"] * 2 + ["sea_lantern", "shroomlight", "glowstone"]
for y in range(pied + 2, cime):
    etage = (y - pied - 2)
    # cône en « étages » : le rayon diminue mais repart un peu à chaque étage
    rr = max(0.6, 6.2 * (1 - etage / (cime - pied - 2)) + (1.0 if etage % 3 == 0 else 0.0))
    n = int(math.ceil(rr))
    for dx in range(-n, n + 1):
        for dz in range(-n, n + 1):
            dist = math.hypot(dx, dz)
            if dist > rr or (dx == 0 and dz == 0):
                continue
            bord = dist > rr - 1.1
            bloc = "spruce_leaves[persistent=true]"
            if bord and rnd.random() < 0.16:
                bloc = rnd.choice(decorations)
            c(f"setblock {sx + dx} {y} {sz + dz} {bloc}")
# Étoile au sommet
c(f"setblock {sx} {cime} {sz} gold_block")
c(f"setblock {sx} {cime + 1} {sz} glowstone")
for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
    c(f"setblock {sx + dx} {cime + 1} {sz + dz} gold_block")
c(f"setblock {sx} {cime + 2} {sz} gold_block")

# Cadeaux au pied du sapin
cadeaux = [(-3, 4, "red_wool", 1), (-2, 5, "lime_wool", 2), (2, 5, "light_blue_wool", 1),
           (3, 4, "white_wool", 1), (4, 2, "magenta_wool", 2), (-4, 2, "yellow_wool", 1),
           (0, 6, "red_wool", 1), (5, -1, "lime_wool", 1), (-5, -1, "light_blue_wool", 1)]
for dx, dz, laine, h in cadeaux:
    c(f"fill {sx + dx} {pied} {sz + dz} {sx + dx} {pied + h - 1} {sz + dz} {laine}")
    c(f"setblock {sx + dx} {pied + h} {sz + dz} white_carpet")

# --- 4. Cannes en sucre d'orge le long du chemin ---------------------------------------
for z in range(SAPIN[1] + 6, -7, 3):
    for x, cote in ((-3, "east"), (3, "west")):
        for i in range(4):
            c(f"setblock {x} {PLACE_Y + 1 + i} {z} {'red_concrete' if i % 2 == 0 else 'white_concrete'}")
        crochet = x + (1 if cote == "east" else -1)
        c(f"setblock {crochet} {PLACE_Y + 4} {z} red_concrete")
        c(f"setblock {crochet} {PLACE_Y + 3} {z} white_concrete")

# --- 5. Bonhomme de neige (est de la place) ------------------------------------------
bx, bz = 11, 4
by = haut.get((bx, bz), PLACE_Y)
c(f"fill {bx} {by + 1} {bz} {bx} {by + 2} {bz} snow_block")
c(f"setblock {bx} {by + 3} {bz} carved_pumpkin[facing=west]")
c(f"setblock {bx} {by + 4} {bz} red_wool")          # tuque rouge…
c(f"setblock {bx} {by + 5} {bz} white_carpet")      # …avec son pompon

# --- 6. Petits sapins enneigés autour --------------------------------------------------
def petit_sapin(x: int, z: int, taille: int) -> None:
    y0 = haut.get((x, z))
    if y0 is None:
        return
    c(f"setblock {x} {y0 + 1} {z} air")
    c(f"fill {x} {y0 + 1} {z} {x} {y0 + taille} {z} spruce_log")
    for i, rr in enumerate([2, 2, 1, 1, 1, 0][: taille - 1]):
        y = y0 + 2 + i
        for dx in range(-rr, rr + 1):
            for dz in range(-rr, rr + 1):
                if (dx or dz) and abs(dx) + abs(dz) <= rr + (1 if rr == 2 else 0):
                    c(f"setblock {x + dx} {y} {z + dz} spruce_leaves[persistent=true]")
    c(f"setblock {x} {y0 + taille + 1} {z} spruce_leaves[persistent=true]")
    c(f"setblock {x} {y0 + taille + 2} {z} snow")


for x, z, t in ([(-15, -17, 5), (-18, 6, 5), (-11, 15, 6), (14, -9, 6), (17, 8, 5),
                 (9, -21, 5), (-10, -22, 5), (19, -2, 4), (4, 18, 4)]
                + [(cx, cz, 4) for cx, cz, _, _ in ILOTS]):
    petit_sapin(x, z, t)

# --- 7. Belvédère au sud : chemin jusqu'au bord, plateforme avec garde-corps ----------
bord_sud = int(rayon(math.pi / 2)) - 1
for z in range(8, bord_sud + 1):
    for x in (-1, 0, 1):
        y = haut.get((x, z), SOL)
        c(f"setblock {x} {y} {z} dirt_path")
        c(f"setblock {x} {y + 1} {z} air")
by = haut.get((0, bord_sud), SOL)
for z in range(bord_sud + 1, bord_sud + 5):
    for x in range(-2, 3):
        c(f"setblock {x} {by} {z} spruce_planks")
for z in range(bord_sud + 1, bord_sud + 5):
    for x in (-3, 3):
        c(f"setblock {x} {by} {z} spruce_planks")
        c(f"setblock {x} {by + 1} {z} spruce_fence")
for x in range(-3, 4):
    c(f"setblock {x} {by} {bord_sud + 5} spruce_planks")
    c(f"setblock {x} {by + 1} {bord_sud + 5} spruce_fence")
for x in (-3, 3):
    c(f"setblock {x} {by + 2} {bord_sud + 5} lantern")
    c(f"fill {x} {by - 3} {bord_sud + 2} {x} {by - 1} {bord_sud + 2} spruce_log")

# --- 7b. Le Québec : drapeau fleurdelisé ------------------------------------------------
# Drapeau de 19 × 13 au sud de la place (plan z = DRAPEAU_Z), lisible depuis la place.
# Croix blanche au centre, une fleur de lys blanche dans chaque quart, fond bleu.
DRAPEAU_Z, MAT_X = 12, -10
haut_mat = PLACE_Y + 21
y_mat = haut.get((MAT_X, DRAPEAU_Z), PLACE_Y)
c(f"setblock {MAT_X} {y_mat + 1} {DRAPEAU_Z} air")
c(f"fill {MAT_X} {y_mat + 1} {DRAPEAU_Z} {MAT_X} {haut_mat} {DRAPEAU_Z} spruce_fence")
c(f"setblock {MAT_X} {haut_mat + 1} {DRAPEAU_Z} gold_block")
LYS = ["..#..",
       ".###.",
       "#.#.#",
       "#####",
       "..#..",
       ".#.#."]
L, H = 19, 13
for col in range(L):
    for lig in range(H):
        blanc = col == 9 or lig == 6                      # la croix
        qc, ql = (col if col < 9 else col - 10), (lig if lig < 6 else lig - 7)
        pc, pl = qc - 2, ql - 0                           # fleur centrée dans son quart (9 × 6)
        if 0 <= pc < 5 and 0 <= pl < 6 and LYS[pl][pc] == "#":
            blanc = True
        x, y = MAT_X + 1 + col, haut_mat - lig
        c(f"setblock {x} {y} {DRAPEAU_Z} {'white_wool' if blanc else 'blue_wool'}")

# --- 7c. Le Québec : cabane à sucre (à l'ouest), grandeur nature : on s'y promène -----
# 11 × 10 blocs, 5 de haut sous les poutres, toit à deux pentes ouvert jusqu'au faîte.
# Dedans : l'évaporateur (fourneaux, chaudrons, cheminée qui fume), la grande table avec
# ses bancs, les barils d'eau d'érable, le comptoir de sirop (blocs de miel) et des lanternes.
x0, x1, z0, z1 = -20, -10, -11, -2
# (l'ancien petit sapin de (-12, -12), déplacé : ses restes au nord de la zone dégagée)
for bloc in ("spruce_leaves", "spruce_log", "snow"):
    c(f"fill -14 {SOL - 2} -15 -10 {PLACE_Y + 12} -14 air replace {bloc}")
PORTE = (-7, -6)                       # ouverture de 2 blocs dans le mur est, vers la place
fy = max(haut.get((x, z), SOL) for x in range(x0, x1 + 1) for z in range(z0, z1 + 1))
c(f"fill {x0 - 1} {fy + 1} {z0 - 2} {x1 + 2} {fy + 15} {z1 + 2} air")
c(f"fill {x0} {fy - 4} {z0} {x1} {fy - 1} {z1} cobblestone")
c(f"fill {x0} {fy + 1} {z0} {x1} {fy + 5} {z1} spruce_planks hollow")
c(f"fill {x0 + 1} {fy + 5} {z0 + 1} {x1 - 1} {fy + 5} {z1 - 1} air")      # plafond ouvert
c(f"fill {x0} {fy} {z0} {x1} {fy} {z1} spruce_planks")
for x in (x0, x1):
    for z in (z0, z1):
        c(f"fill {x} {fy + 1} {z} {x} {fy + 5} {z} stripped_spruce_log")
# Poutres d'un mur à l'autre, lanternes suspendues
for x in range(x0 + 2, x1 - 1, 3):
    c(f"fill {x} {fy + 5} {z0 + 1} {x} {fy + 5} {z1 - 1} stripped_dark_oak_log[axis=z]")
    for z in (z0 + 3, z1 - 3):
        c(f"setblock {x} {fy + 4} {z} lantern[hanging=true]")
# Fenêtres sur les longs murs (nord et sud) et à l'ouest
for x in range(x0 + 2, x1 - 1, 3):
    for z in (z0, z1):
        c(f"fill {x} {fy + 2} {z} {x + 1} {fy + 3} {z} glass_pane")
c(f"fill {x0} {fy + 2} {z0 + 2} {x0} {fy + 3} {z0 + 3} glass_pane")
c(f"fill {x0} {fy + 2} {z1 - 3} {x0} {fy + 3} {z1 - 2} glass_pane")
# Porte : grande ouverture (pas de porte à actionner, le spawn est protégé)
c(f"fill {x1} {fy + 1} {PORTE[0]} {x1} {fy + 3} {PORTE[1]} air")
c(f"fill {x1 - 1} {fy} {PORTE[0]} {x1 + 1} {fy} {PORTE[1]} red_wool")
c(f"setblock {x1 + 1} {fy + 4} {PORTE[0] - 1} lantern")
c(f"setblock {x1 + 1} {fy + 4} {PORTE[1] + 1} lantern")
dehors = haut.get((x1 + 2, PORTE[0]), PLACE_Y)
for y in range(dehors + 1, fy + 1):                                        # marches si la cabane est plus haute
    c(f"fill {x1 + 1} {y} {PORTE[0]} {x1 + 1} {y} {PORTE[1]} spruce_stairs[facing=west]")
# Toit à deux pentes (faîte est-ouest), pignons en planches
zn, zs, y = z0 - 1, z1 + 1, fy + 6
while zn < zs:
    c(f"fill {x0 - 1} {y} {zn} {x1 + 1} {y} {zn} dark_oak_stairs[facing=south]")
    c(f"fill {x0 - 1} {y} {zs} {x1 + 1} {y} {zs} dark_oak_stairs[facing=north]")
    if zn + 1 <= zs - 1:
        for x in (x0, x1):
            c(f"fill {x} {y} {zn + 1} {x} {y} {zs - 1} spruce_planks")
    zn, zs, y = zn + 1, zs - 1, y + 1
c(f"fill {x0 - 1} {y} {zs} {x1 + 1} {y} {zn} dark_oak_slab")
# L'évaporateur (mur ouest) : fourneaux allumés, chaudrons de sirop dessus, cheminée de briques
for z in range(z0 + 3, z1 - 2):
    c(f"setblock {x0 + 2} {fy + 1} {z} furnace[facing=east,lit=true]")
    c(f"setblock {x0 + 2} {fy + 2} {z} water_cauldron[level=3]")
c(f"fill {x0 + 1} {fy + 1} {z0 + 3} {x0 + 1} {fy + 2} {z1 - 3} bricks")
c(f"fill {x0 + 1} {fy + 3} {PORTE[0]} {x0 + 1} {y + 2} {PORTE[1]} bricks")
c(f"setblock {x0 + 1} {y + 3} {PORTE[0]} campfire[lit=true,signal_fire=true]")
c(f"setblock {x0 + 1} {y + 3} {PORTE[1]} campfire[lit=true,signal_fire=true]")
# La grande table et ses bancs
for x in range(x0 + 5, x1 - 2):
    c(f"setblock {x} {fy + 1} {PORTE[0]} spruce_slab[type=top]")
    c(f"setblock {x} {fy + 1} {PORTE[1]} spruce_slab[type=top]")
    c(f"setblock {x} {fy + 1} {PORTE[0] - 1} spruce_stairs[facing=north]")
    c(f"setblock {x} {fy + 1} {PORTE[1] + 1} spruce_stairs[facing=south]")
for x in (x0 + 6, x1 - 4):
    c(f"setblock {x} {fy + 2} {PORTE[0]} candle[lit=true,candles=3]")
c(f"setblock {x0 + 8} {fy + 2} {PORTE[1]} cake")
# Barils d'eau d'érable (coin nord-est) et comptoir de sirop (coin sud-est)
for x in range(x1 - 3, x1):
    c(f"setblock {x} {fy + 1} {z0 + 1} barrel[facing=up]")
c(f"setblock {x1 - 2} {fy + 2} {z0 + 1} barrel[facing=up]")
for x in range(x1 - 3, x1):
    c(f"setblock {x} {fy + 1} {z1 - 1} spruce_planks")
    c(f"setblock {x} {fy + 2} {z1 - 1} honey_block")
c(f"setblock {x0 + 1} {fy + 1} {z0 + 1} composter")
c(f"setblock {x0 + 1} {fy + 1} {z1 - 1} composter")
# Chaudières dehors, de chaque côté de l'entrée
for z in (PORTE[0] - 3, PORTE[1] + 3):
    c(f"setblock {x1 + 2} {haut.get((x1 + 2, z), fy) + 1} {z} water_cauldron[level=2]")

# --- 7d. Babillard : panneaux cliquables (exemple pour en ajouter d'autres) -------------
# Un clic sur un panneau lance la commande (Skript, contenu/skript/tous.sk). WorldGuard laisse
# les joueurs interagir (« use »/« interact » permis), mais pas casser ni ouvrir les coffres.
BX = -7
c(f"fill {BX} {PLACE_Y + 1} -2 {BX} {PLACE_Y + 3} 2 spruce_planks")
for z in (-2, 2):
    c(f"fill {BX} {PLACE_Y + 1} {z} {BX} {PLACE_Y + 3} {z} stripped_spruce_log")
c(f"fill {BX} {PLACE_Y + 4} -2 {BX} {PLACE_Y + 4} 2 spruce_slab")
PANNEAUX = [  # (z, hauteur, titre, couleur, commande, sous-titre)
    (-1, 3, "Survie", "dark_green", "smp", "le SMP"),
    (0, 3, "Mini-jeux", "dark_purple", "games", "choisir un jeu"),
    (1, 3, "Règles", "dark_red", "rules", "à lire !"),
    (-1, 2, "Menu", "dark_blue", "menu", "du serveur"),
    (0, 2, "Noël", "red", "noel", "l'événement"),
    (1, 2, "Spawn", "dark_aqua", "spawn", "revenir ici"),
]
for z, h, titre, coul, cmd, sous in PANNEAUX:
    lignes = (f'[{{text:"{titre}",color:"{coul}",bold:true,'
              f'click_event:{{action:"run_command",command:"/{cmd}"}}}},'
              f'{{text:"{sous}",color:"black"}},{{text:"(clic)",color:"gray"}},""]')
    c(f"setblock {BX + 1} {PLACE_Y + h} {z} spruce_wall_sign[facing=east]"
      f"{{is_waxed:1b,front_text:{{messages:{lignes}}}}}")
c(f"setblock {BX} {PLACE_Y + 3} -3 lantern")
c(f"setblock {BX} {PLACE_Y + 3} 3 lantern")

# --- 7e. Barrières invisibles sur tout le bord de l'île (sauf l'accès au belvédère) ----
ile = {(x, z) for x in range(-40, 41) for z in range(-40, 41)
       if math.hypot(x, z) <= rayon(math.atan2(z, x))}
for (x, z) in ile:
    if all((x + dx, z + dz) in ile for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1))):
        continue
    if abs(x) <= 2 and z > 0 and z >= bord_sud - 2:
        continue                     # le chemin continue sur le belvédère (garde-corps en bois)
    t = haut[(x, z)]
    c(f"fill {x} {t + 1} {z} {x} {t + 4} {z} barrier")
# Belvédère : barrières derrière les garde-corps
for z in range(bord_sud + 1, bord_sud + 6):
    for x in (-3, 3):
        c(f"fill {x} {by + 2} {z} {x} {by + 4} {z} barrier replace air")
for x in range(-3, 4):
    c(f"fill {x} {by + 2} {bord_sud + 5} {x} {by + 4} {bord_sud + 5} barrier replace air")

# --- 8. Mots de bienvenue (affichages de texte, refaits à chaque construction) ----------
c("kill @e[type=text_display,tag=lqdm_ile]")
textes = [
    (0, PLACE_Y + 3.9, -5, '{text:"Les Québécois De Minecraft",color:"gold",bold:true}'),
    (0, PLACE_Y + 3.3, -5, '{text:"Joyeux Noël, bienvenue chez nous !",color:"white"}'),
    (0, PLACE_Y + 2.8, -5, '{text:"Boussole = menu du serveur",color:"aqua"}'),
    (BX + 0.6, PLACE_Y + 4.6, 0, '{text:"Babillard",color:"gold",bold:true}'),
    (MAT_X + 10, PLACE_Y + 6.6, DRAPEAU_Z, '{text:"Je me souviens",color:"white",italic:true}'),
    (x1 + 1, fy + 5.4, -6.5, '{text:"Cabane à sucre",color:"gold",bold:true}'),
]
for x, y, z, t in textes:
    c(f"summon text_display {x + 0.5} {y} {z + 0.5} "
      f"{{text:{t},billboard:\"center\",Tags:[\"lqdm_ile\"],shadow:true,background:1073741824}}")

# --- 9. Point d'apparition ------------------------------------------------------------
c(f"setworldspawn 0 {PLACE_Y + 1} 0 180 0")   # regard vers le nord : le sapin
c("kill @e[type=item]")

# --- Datapack ---------------------------------------------------------------------------
fonction = "\n".join(["# Généré par outils/ile.py : ne pas modifier à la main"] + cmds) + "\n"
pack = {"pack": {"description": "LQDM : île du spawn", "pack_format": 121,
                 "min_format": 82, "max_format": 999}}
SORTIE.parent.mkdir(parents=True, exist_ok=True)
buf = io.BytesIO()
with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
    for nom, contenu in (("pack.mcmeta", json.dumps(pack, indent=2, ensure_ascii=False) + "\n"),
                         ("data/lqdm/function/ile/construire.mcfunction", fonction)):
        info = zipfile.ZipInfo(nom, date_time=(1980, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        zf.writestr(info, contenu)
SORTIE.write_bytes(buf.getvalue())
print(f"{SORTIE.relative_to(RACINE)} : {len(cmds)} commandes")
