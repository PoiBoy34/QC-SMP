#!/usr/bin/env python3
"""
Économie du SMP : lecture de l'argent (OpenEco), des ventes (EconomyShopGUI) et contrôle des prix de /shop.

Sert deux fois :
  - dans le panneau (onglet Économie), sur les vraies données du serveur, en lecture seule ;
  - ici, avant de publier un changement de prix :
        python3 serveur/panneau/economie.py serveur/fichiers      (code 1 s'il y a un problème)

Bibliothèque standard Python uniquement.
"""
import collections
import json
import pathlib
import re
import sqlite3
import sys
import time

ICI = pathlib.Path(__file__).resolve().parent

# Jamais en vente dans l'admin shop : bannis du serveur, uniques, ou à gagner en jouant.
INTERDITS_SHOP = re.compile(
    r'NETHERITE|ANCIENT_DEBRIS|TOTEM|^MACE$|HEAVY_CORE|BREEZE_ROD|ELYTRA|SPAWNER|^VAULT$|TRIAL_KEY|DRAGON|SPAWN_EGG|BEACON'
    r'|NETHER_STAR|CONDUIT|HEART_OF_THE_SEA|SHULKER|ENCHANTED|GOLDEN_APPLE|TRIDENT|WITHER_SKELETON_SKULL|_HEAD$'
    r'|COMMAND|BARRIER|BEDROCK|STRUCTURE_|JIGSAW|REINFORCED_DEEPSLATE|END_PORTAL|^LIGHT$|DEBUG_STICK|TNT|SMITHING_TEMPLATE'
    r'|EXPERIENCE_BOTTLE|_ORE$|^RAW_|BUDDING|^(DIAMOND|EMERALD)')

# Items qu'une ferme produit sans effort : prix de vente unitaire à partir duquel ça devient dangereux.
FERMES = {   # item: (prix à surveiller, items par heure, moyen). Ordres de grandeur, pas des mesures du serveur.
    'IRON_INGOT': (3, 400, 'Une petite ferme à fer (golems)'),
    'GOLD_INGOT': (2, 1500, 'Une ferme à or du Nether (piglins)'),
    'EMERALD': (3, 500, 'Une salle de villageois ou une ferme à raids'),
    'REDSTONE': (1, 800, 'Une ferme à sorcières'),
    'COPPER_INGOT': (2, 200, 'Une ferme à noyés'),
    'COAL': (2, 300, 'Une ferme à squelettes du Wither'),
    'QUARTZ': (2, 1500, 'Le minage rapide dans le Nether'),
    'LAPIS_LAZULI': (2, 600, 'Le minage avec Fortune III'),
}


def lire_yaml(chemin):
    """Petit lecteur pour les fichiers shops/*.yml : seulement des clés imbriquées et des valeurs simples."""
    racine = {}
    pile = [(-1, racine)]
    for ligne in pathlib.Path(chemin).read_text(encoding='utf-8').splitlines():
        m = re.match(r'^( *)([^\s#:-][^:]*|\'[^\']*\'|"[^"]*"):(?: +(.*))?$', ligne.rstrip())
        if not m:
            continue
        retrait, cle, valeur = len(m[1]), m[2].strip('\'"'), (m[3] or '').strip()
        while pile[-1][0] >= retrait:
            pile.pop()
        if not valeur or valeur.startswith('#'):
            pile[-1][1][cle] = nouveau = {}
            pile.append((retrait, nouveau))
        else:
            pile[-1][1][cle] = valeur.strip('\'"')
    return racine


def argent(x):
    return f'{x:,.0f}'.replace(',', chr(0x202F))      # espace fine insécable


def nombre(x, defaut=None):
    try:
        return float(x)
    except (TypeError, ValueError):
        return defaut


def lire_shop(dossier):
    """[{item, categorie, achat, vente}] ; prix à l'unité, None = impossible. achat = payé par le joueur."""
    res = []
    dossier = pathlib.Path(dossier)
    for f in sorted(dossier.rglob('*.yml')):
        for page in (lire_yaml(f).get('pages') or {}).values():
            for d in (page.get('items') or {}).values():
                if not isinstance(d, dict) or 'material' not in d or 'section' in d:
                    continue
                par = nombre(d.get('stack-size'), 1) or 1
                achat, vente = nombre(d.get('buy'), -1), nombre(d.get('sell'), -1)
                res.append({'item': d['material'].upper(), 'categorie': f.stem,
                            'achat': achat / par if achat >= 0 else None,
                            'vente': vente / par if vente >= 0 else None})
    return res


def lire_bannis(fichier):
    """Les items interdits au marché /ah (liste noire d'AuctionHouse, règles « material »)."""
    try:
        return set(re.findall(r'key: *([A-Z_0-9]+)', pathlib.Path(fichier).read_text(encoding='utf-8')))
    except OSError:
        return set()


def couts(shop, donnees):
    """Le prix le plus bas pour obtenir chaque item en partant du shop : achat, fabrication, cuisson, échanges."""
    cout, origine = {}, {}
    for p in shop:
        if p['achat'] is not None and p['achat'] < cout.get(p['item'], 1e18):
            cout[p['item']], origine[p['item']] = p['achat'], 'acheté au shop'
    etapes = [(r, n, ing, 'fabriqué ou cuit') for r, n, ing in donnees['recettes']]
    # Échanges payés en émeraudes exclus : certains tournent en rond entre villageois, même sans le shop.
    etapes += [(r, n, ing, f'échange avec un villageois ({m})') for m, r, n, ing in donnees['echanges']
               if all('EMERALD' not in options for options, _ in ing)]
    change = True
    while change:
        change = False
        for res, n, ingredients, comment in etapes:
            total, avec = 0.0, []
            for options, quantite in ingredients:
                c, o = min(((cout.get(o, 1e18), o) for o in options), default=(1e18, ''))
                total += c * quantite
                avec.append(f'{quantite} {o}')
            if total / n < cout.get(res, 1e18) - 1e-9 and total < 1e17:
                cout[res], origine[res] = total / n, f'{comment} avec ' + ' + '.join(avec)
                change = True
    return cout, origine


def verifier(shop, bannis, donnees):
    """[{niveau: grave|attention, titre, detail}]"""
    pb = []

    def ajouter(niveau, titre, detail):
        pb.append({'niveau': niveau, 'titre': titre, 'detail': detail})

    vus = collections.Counter((p['item']) for p in shop)
    for item, n in vus.items():
        if n > 1:
            ajouter('attention', f'{item} est {n} fois dans le shop', "Garde une seule ligne, pour n'avoir qu'un prix.")
    for p in shop:
        if p['achat'] is not None and (p['item'] in bannis or INTERDITS_SHOP.search(p['item'])):
            ajouter('grave', f"{p['item']} est en vente", "Item banni, unique ou réservé au jeu : retire-le de l'admin shop.")
        if p['achat'] is not None and p['vente'] is not None and p['vente'] >= p['achat']:
            ajouter('grave', f"{p['item']} : revente à profit",
                    f"Le shop le vend {p['achat']:g} $ et le rachète {p['vente']:g} $.")
    cout, origine = couts(shop, donnees)
    for p in shop:
        c = cout.get(p['item'])
        if p['vente'] and c is not None and c < p['vente'] and p['achat'] is None:
            ajouter('grave', f"{p['item']} : boucle d'argent",
                    f"Obtenu pour {c:.2f} $ ({origine[p['item']]}), puis vendu {p['vente']:g} $ au shop.")
    # Villageois guéri d'une zombification : ses prix peuvent tomber à 1 item pour 1 émeraude.
    emeraude = next((p['vente'] for p in shop if p['item'] == 'EMERALD' and p['vente']), 0)
    remise = sorted({o for _, gain, _, ing in donnees['echanges'] if gain == 'EMERALD' and len(ing) == 1
                     for o in ing[0][0] if cout.get(o, 1e18) < emeraude})
    if remise:
        ajouter('attention', 'Villageois guéris : émeraudes presque gratuites',
                f"Avec les rabais, 1 seul item peut valoir 1 émeraude ({emeraude:g} $). Moins chers que ça au shop : "
                + ', '.join(remise) + '.')
    for p in shop:
        f = FERMES.get(p['item'])
        if f and p['vente'] and p['vente'] >= f[0]:
            ajouter('attention', f"{p['item']} à {p['vente']:g} $ : facile à produire en masse",
                    f"{f[2]} peut en donner environ {argent(f[1])} à l'heure, soit {argent(f[1] * p['vente'])} $ sans effort.")
    return pb


_jeu = {}


def donnees_jeu():
    if not _jeu:
        _jeu.update(json.loads((ICI / 'recettes.json').read_text()))
    return _jeu


# --- L'argent des joueurs (base SQLite d'OpenEco) ------------------------------------------

JOUR = 86400
GAIN_SUSPECT = 20000       # $ gagnés en 24 h par un seul joueur (200 diamants)
MONNAIE = 'openeco'


def lire_argent(base, maintenant=None):
    """Soldes, courbe de l'argent total, variation par jour et gains par joueur. Lecture seule."""
    t = maintenant or time.time()
    db = sqlite3.connect(f'{pathlib.Path(base).resolve().as_uri()}?mode=ro', uri=True, timeout=5)
    try:
        soldes = db.execute('''SELECT a.name, CAST(b.balance AS REAL) FROM account_balances b JOIN accounts a
            ON a.id = b.account_id WHERE b.currency_id = ? AND b.balance > 0 ORDER BY 2 DESC''', (MONNAIE,)).fetchall()
        # Un paiement entre joueurs fait deux lignes qui s'annulent : la somme donne l'argent créé ou détruit.
        heures = db.execute('''SELECT ts / 3600000, SUM(balance_after - balance_before) FROM transactions
            WHERE currency_id = ? OR currency_id IS NULL GROUP BY 1 ORDER BY 1''', (MONNAIE,)).fetchall()

        def gains(depuis):
            return db.execute('''SELECT a.name, SUM(x.balance_after - x.balance_before) FROM transactions x
                JOIN accounts a ON a.id = x.target_id WHERE x.type = 'GIVE' AND x.ts >= ?
                AND (x.currency_id = ? OR x.currency_id IS NULL) GROUP BY a.id ORDER BY 2 DESC LIMIT 10''',
                              (int((t - depuis) * 1000), MONNAIE)).fetchall()
        gains_jour, gains_semaine = gains(JOUR), gains(7 * JOUR)
    finally:
        db.close()
    total = sum(s for _, s in soldes)
    # La courbe finit sur le vrai total : un compte supprimé laisse un écart, reporté au début.
    cumul = total - sum(d for _, d in heures)
    courbe, jours = [], {}
    for h, d in heures:
        if not courbe:
            courbe.append([h * 3600, round(cumul, 2)])
        cumul += d
        courbe.append([(h + 1) * 3600, round(cumul, 2)])
        jour = time.strftime('%Y-%m-%d', time.localtime(h * 3600))
        jours[jour] = jours.get(jour, 0) + d
    if courbe:
        courbe[-1][0] = min(courbe[-1][0], int(t))
        courbe.append([int(t), round(total, 2)])
    derniers = [time.strftime('%Y-%m-%d', time.localtime(t - n * JOUR)) for n in range(29, -1, -1)]
    return {'total': round(total, 2), 'comptes': len(soldes),
            'riches': [[n, round(s, 2)] for n, s in soldes[:10]], 'courbe': courbe,
            'jours': [[j, round(jours.get(j, 0), 2)] for j in derniers],
            'gains_jour': [[n, round(s, 2)] for n, s in gains_jour],
            'gains_semaine': [[n, round(s, 2)] for n, s in gains_semaine]}


def alertes_argent(a, maintenant=None):
    t = maintenant or time.time()
    res = []
    for nom, gain in a['gains_jour']:
        if gain >= GAIN_SUSPECT:
            res.append({'niveau': 'attention', 'titre': f'{nom} a gagné {argent(gain)} $ en 24 h',
                        'detail': 'Grosse vente, ferme automatique ou bug ? Demande-lui ce que c\'était.'})
    if a['comptes'] >= 5 and a['total'] >= 10000 and a['riches'][0][1] > a['total'] / 2:
        part = round(100 * a['riches'][0][1] / a['total'])
        res.append({'niveau': 'attention', 'titre': f"{a['riches'][0][0]} a {part} % de tout l'argent",
                    'detail': 'Les autres ne peuvent plus suivre au marché : ajoute quelque chose de cher à acheter.'})
    avant = [s for h, s in a['courbe'] if h <= t - 7 * JOUR]
    if avant and avant[-1] > 10000 and a['total'] > 1.5 * avant[-1]:
        res.append({'niveau': 'attention',
                    'titre': f"L'argent total a augmenté de {round(100 * (a['total'] / avant[-1] - 1))} % en 7 jours",
                    'detail': 'Les prix du marché vont monter. Baisse ce que le shop paie, ou ajoute des dépenses.'})
    return res


_cache = {'temps': 0, 'valeur': None}


def etat(smp):
    """Tout ce que montre l'onglet Économie. smp = dossier du serveur de survie."""
    if _cache['valeur'] and time.time() - _cache['temps'] < 20:
        return _cache['valeur']
    plugins = pathlib.Path(smp) / 'plugins'
    base, prix = plugins / 'openeco' / 'economy.db', plugins / 'EconomyShopGUI' / 'shops'
    res = {'argent': None, 'prix': None, 'alertes': []}
    if base.is_file():
        try:
            res['argent'] = lire_argent(base)
            res['alertes'] += alertes_argent(res['argent'])
        except sqlite3.Error as e:
            res['alertes'].append({'niveau': 'grave', 'titre': "Base d'argent illisible", 'detail': str(e)})
    if prix.is_dir():
        shop = lire_shop(prix)
        res['prix'] = {
            'a_acheter': sum(p['achat'] is not None for p in shop),
            'ventes': [[p['item'], p['vente']] for p in shop if p['vente'] is not None],
            'chers': [[p['item'], p['achat']] for p in sorted((p for p in shop if p['achat'] is not None),
                                                             key=lambda p: -p['achat'])[:12]]}
        res['alertes'] += verifier(shop, lire_bannis(plugins / 'AuctionHouse' / 'data' / 'blacklist.yml'), donnees_jeu())
    res['alertes'].sort(key=lambda a: a['niveau'] != 'grave')
    _cache.update(temps=time.time(), valeur=res)
    return res


if __name__ == '__main__':
    base = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ICI.parent / 'fichiers')
    le_shop = lire_shop(base / 'shop' / 'shops')
    problemes = verifier(le_shop, lire_bannis(base / 'marche' / 'blacklist.yml'), donnees_jeu())
    print(f"{sum(p['achat'] is not None for p in le_shop)} items à acheter, {sum(p['vente'] is not None for p in le_shop)} à vendre")
    for p in problemes:
        print('❌' if p['niveau'] == 'grave' else '⚠️ ', p['titre'], '—', p['detail'])
    graves = sum(p['niveau'] == 'grave' for p in problemes)
    print('✅ aucun problème grave' if not graves else f'{graves} problème(s) grave(s)')
    sys.exit(bool(graves))
