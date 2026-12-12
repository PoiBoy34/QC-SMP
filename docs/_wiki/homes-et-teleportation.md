---
title: "Homes et téléportation"
categorie: Le serveur
ordre: 4
description: "Créer des homes, les rendre publics, se téléporter chez un ami, partir au hasard avec /rtp."
---
Sur la survie, tu peux marquer tes endroits préférés (tes **homes**), rejoindre tes amis et
partir explorer loin du spawn. L'essentiel est aussi dans le [menu LQDM](/wiki/menu-lqdm/).

## Avant de partir

Une téléportation prend **5 secondes**. Ne bouge pas et ne te fais pas frapper, sinon elle est annulée.

## Tes homes

- `/sethome base` crée un home appelé « base » là où tu te trouves.
- `/home base` t'y ramène, d'où que tu sois sur la survie.
- `/homes` affiche la liste de tes homes.
- `/delhome base` le supprime.

Tu peux en avoir **10**. Le nom s'écrit **sans espace ni accent** : lettres, chiffres, `-` et `_`.

## Modifier un home

- `/edithome base rename maison` le renomme.
- `/edithome base relocate` le déplace là où tu es.
- `/edithome base description Ma ferme` lui ajoute une description.

## Les homes publics

Tu as un magasin ou une ferme à partager ? `/edithome magasin privacy public` laisse tout le monde
y aller. `/edithome magasin privacy private` le referme.

Pour visiter ceux des autres : `/phomelist` donne la liste, et `/phome Pseudo.magasin` t'y emmène.

> Un home public montre où il se trouve à tout le monde : évite de le faire à côté de tes coffres.

## Rejoindre un ami

1. `/tpa Pseudo` : tu demandes à aller chez ton ami.
2. Ton ami a **60 secondes** pour taper `/tpaccept` (ou `/tpdeny` pour refuser).
3. Te voilà chez lui !

`/tpahere Pseudo` fait l'inverse : tu demandes à ton ami de venir chez toi. Tu ne veux plus
recevoir de demandes ? `/tpignore`.

> Ton ami joue sur console ou téléphone ? Son pseudo commence par un point : `/tpa .SonGamertag`.

## Partir à l'aventure

`/rtp` t'envoie au hasard à au moins 300 blocs du centre, pour trouver un coin tranquille. Tu peux
le refaire toutes les **10 minutes**. Il ne marche pas dans le End.

## Revenir en arrière

`/back` te ramène là où tu étais avant ta dernière téléportation. Si tu viens de mourir, il te
ramène là où tu es **mort**.

## Et dans le End ?

Quand l'équipe remet le End à neuf, les homes qui s'y trouvent sont **supprimés**. Ceux du monde
principal et du Nether restent.
