#!/usr/bin/env python3
"""Extrait du jar officiel du serveur les recettes et les échanges des villageois, en version compacte,
pour que le panneau (serveur/panneau/economie.py) cherche les boucles d'argent dans l'admin shop.

Usage : python3 outils/recettes_economie.py mojang_26.3.jar   → serveur/panneau/recettes.json
(le jar : dossier cache/ d'un serveur Paper). À refaire à chaque nouvelle version de Minecraft.
"""
import io
import json
import sys
import zipfile
from pathlib import Path

SORTIE = Path(__file__).resolve().parent.parent / 'serveur' / 'panneau' / 'recettes.json'
CUISSONS = {'smelting', 'blasting', 'smoking', 'campfire_cooking', 'stonecutting'}


def main():
    z = zipfile.ZipFile(sys.argv[1])
    interne = [n for n in z.namelist() if n.startswith('META-INF/versions/') and n.endswith('.jar')]
    version = interne[0].split('/')[2] if interne else '?'
    if interne:
        z = zipfile.ZipFile(io.BytesIO(z.read(interne[0])))
    lire = lambda n: json.loads(z.read(n))
    base = 'data/minecraft/'
    court = lambda i: i.removeprefix('minecraft:').upper()

    def tag(nom):
        res = []
        for v in lire(f'{base}tags/item/{nom}.json')['values']:
            v = v if isinstance(v, str) else v['id']
            res += tag(v[1:].removeprefix('minecraft:')) if v.startswith('#') else [court(v)]
        return res

    def choix(ing):
        """Un ingrédient → la liste des items acceptés."""
        if isinstance(ing, list):
            return sorted({x for i in ing for x in choix(i)})
        if isinstance(ing, dict):
            ing = ing.get('item') or '#' + ing['tag']
        return sorted(tag(ing[1:].removeprefix('minecraft:'))) if ing.startswith('#') else [court(ing)]

    def regrouper(ingredients):
        n = {}
        for i in ingredients:
            k = tuple(choix(i))
            n[k] = n.get(k, 0) + 1
        return [[list(k), v] for k, v in sorted(n.items())]

    recettes = []
    for n in sorted(z.namelist()):
        if not (n.startswith(base + 'recipe/') and n.endswith('.json')):
            continue
        r = lire(n)
        t = r['type'].removeprefix('minecraft:')
        if t == 'crafting_shaped':
            ing = [r['key'][c] for ligne in r['pattern'] for c in ligne if c != ' ']
        elif t == 'crafting_shapeless':
            ing = r['ingredients']
        elif t in CUISSONS:
            ing = [r['ingredient']]
        else:
            continue
        res = r['result'] if isinstance(r['result'], dict) else {'id': r['result']}
        recettes.append([court(res['id']), res.get('count', 1), regrouper(ing)])

    def nombre(x):      # le plus avantageux pour le joueur
        c = x.get('count', 1)
        return int(c if isinstance(c, (int, float)) else c.get('min', c.get('min_inclusive', 1)))

    echanges = []
    for n in sorted(z.namelist()):
        if not (n.startswith(base + 'villager_trade/') and n.endswith('.json')):
            continue
        e = lire(n)
        veut = [e['wants']] + ([e['additional_wants']] if e.get('additional_wants') else [])
        echanges.append([n.split('/')[3], court(e['gives']['id']), nombre(e['gives']),
                         [[[court(v['id'])], max(1, nombre(v))] for v in veut]])
    SORTIE.write_text(json.dumps({'version': version, 'recettes': recettes, 'echanges': echanges},
                                 separators=(',', ':')) + '\n')
    print(f'{SORTIE.name} : Minecraft {version}, {len(recettes)} recettes, {len(echanges)} échanges, '
          f'{SORTIE.stat().st_size // 1024} Ko')


main()
