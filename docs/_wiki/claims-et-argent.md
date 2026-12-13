---
title: "Argent, boutique et terrains"
categorie: Le serveur
ordre: 5
description: "Gagner de l'argent, la boutique /shop, le marché des joueurs /ah et protéger ton terrain avec /claim."
# Page masquée : retirer la ligne « published: false » quand tout est installé et testé sur le SMP.
# Prix à garder pareils : serveur/fichiers/shop/shops/resources.yml et serveur/fichiers/claims/config.yml.
published: false
---
Sur le SMP, tu gagnes de l'argent du jeu en vendant tes minerais. Il sert à acheter des blocs, à faire
des affaires avec les autres joueurs et à **protéger ton terrain**. Tout le monde commence à 0 $.

Tout est dans le menu : `/menu`, puis **Argent et boutique** (ou `/argent`).

## Gagner de l'argent

Tape `/shop` et ouvre **Vendre tes minerais**, ou vends tout ton inventaire d'un coup avec `/sellall inventory`.

| Item | Prix à l'unité |
|---|---|
| Fragment de netherite | 300 $ |
| Diamant | 100 $ |
| Lingot de fer | 3 $ |
| Émeraude, lingot d'or, lingot de cuivre, charbon, lapis-lazuli, redstone, quartz | 1 $ |

Un **bloc** de minerai vaut 9 fois le prix d'un item. Fais d'abord cuire le minerai brut : il ne se vend pas tel quel.

`/sellall inventory` vend **tous** les minerais que tu portes : range d'abord ceux que tu veux garder.

## La boutique du serveur

`/shop` vend des blocs, de la déco, des plantes et de la nourriture. Elle est faite pour les constructions :
les items rares y coûtent très cher (une éponge vaut 2 000 $), et les meilleurs n'y sont pas. Pas de
netherite, d'élytres, de totems ni de spawners : ça se gagne en jouant.

| Commande | Ce qu'elle fait |
|---|---|
| `/shop` | Ouvre la boutique |
| `/sellall hand` | Vend ce que tu tiens dans la main |
| `/sellall inventory` | Vend tous les minerais de ton inventaire |

## Le marché des joueurs

`/ah` montre ce que les autres joueurs vendent. Pour vendre toi aussi :

1. Tiens l'item dans ta main.
2. Tape `/ah sell` et ton prix, par exemple `/ah sell 500`. C'est le prix pour **toute la pile**.
3. Quand c'est vendu, va chercher ton argent dans `/ah`, **Mes ventes**.

| Commande | Ce qu'elle fait |
|---|---|
| `/ah` | Ouvre le marché |
| `/ah sell <prix>` | Met en vente ce que tu tiens, pour 48 heures |
| `/ah bid <prix>` | Lance une enchère de 2 heures à partir de ce prix |
| `/ah search <item>` | Cherche un item |
| `/ah announce` | Active ou coupe les annonces de ventes dans le tchat |

Tu peux avoir **10 ventes** à la fois, et le marché garde **1 %** du prix. Un item pas vendu se reprend dans
**Mes ventes**. L'armure en netherite et les totems y sont interdits.

## Ton argent

| Commande | Ce qu'elle fait |
|---|---|
| `/bal` | Ton solde |
| `/pay <pseudo> <montant>` | Envoie de l'argent à un joueur |
| `/baltop` | Les joueurs les plus riches |

## Protéger ton terrain

`/claim` protège le **chunk** où tu te trouves (un carré de 16 × 16 blocs, sur toute la hauteur) :
les autres ne peuvent plus y casser, y construire ni ouvrir tes coffres.

1. Place-toi dans le chunk, dans le **monde principal**.
2. Tape `/claim`.
3. Pour en protéger un autre, déplace-toi dedans et recommence.

Le premier coûte **250 $**, puis chaque nouveau chunk coûte une fois et demie le prix du
précédent : 375 $, 563 $, 844 $... Tu peux en avoir **16**.

| Commande | Ce qu'elle fait |
|---|---|
| `/claim` | Protège le chunk où tu es |
| `/claim see` | Montre les bords du terrain |
| `/claim add <pseudo>` | Donne accès à un ami (10 au maximum) |
| `/claim remove <pseudo>` | Retire son accès |
| `/claim settings` | Les réglages du terrain |
| `/claim list` | Tes terrains |
| `/unclaim` | Abandonne le terrain, **sans remboursement** |

## Bon à savoir

- Le **PvP reste actif** dans les terrains : ils protègent tes blocs, pas toi.
- Pas de terrains protégés dans le Nether ni dans le End.
- Après **60 jours** sans te connecter, tes terrains sont libérés.
- Une arnaque au marché ou un bug qui donne de l'argent : préviens un admin.
