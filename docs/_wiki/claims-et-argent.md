---
title: "Protéger ton terrain avec /claim"
categorie: Le serveur
ordre: 5
description: "Gagner de l'argent avec /vendre et protéger tes chunks avec /claim."
# Page masquée : retirer la ligne « published: false » quand les claims sont installés et testés sur le SMP.
# Vérifier alors les prix avec serveur/fichiers/claims/config.yml et contenu/skript/economie.sk.
published: false
---
`/claim` protège le **chunk** où tu te trouves (un carré de 16 × 16 blocs, sur toute la hauteur) :
les autres ne peuvent plus y casser, y construire ni ouvrir tes coffres. Ça coûte de l'argent du jeu.

## Gagner de l'argent

Tiens des minerais dans ta main et tape `/vendre`.

| Item | Prix à l'unité |
|---|---|
| Fragment de netherite | 300 $ |
| Diamant | 100 $ |
| Émeraude | 5 $ |
| Lingot d'or | 4 $ |
| Lingot de fer | 3 $ |
| Lingot de cuivre, charbon, lapis-lazuli, redstone, quartz | 1 $ |

| Commande | Ce qu'elle fait |
|---|---|
| `/vendre` | Vend ce que tu tiens dans la main |
| `/vendre prix` | La liste des prix |
| `/bal` | Ton solde |
| `/pay <pseudo> <montant>` | Envoie de l'argent à un joueur |
| `/baltop` | Les joueurs les plus riches |

## Protéger un chunk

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
- Pas de claims dans le Nether ni dans le End.
- Après **60 jours** sans te connecter, tes terrains sont libérés.
