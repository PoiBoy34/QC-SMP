# mc-homelab : réseau Minecraft Java + Bedrock sur Proxmox

> **Pressé ?** Suis le [mini guide de déploiement](DEPLOIEMENT.md), étape par étape.

Un script, `./deploy.sh`, qui fait tout depuis ton PC :

1. crée une clé SSH dédiée et l'installe sur Proxmox (le mot de passe root est demandé une seule fois) ;
2. crée une VM Debian 13 (image cloud officielle, vérifiée par SHA512) avec IP fixe et ta clé ;
3. sécurise la VM : SSH par clé seulement, pas de root, pare-feu UFW, fail2ban, mises à jour de sécurité automatiques ;
4. installe Docker et lance le réseau du plan :

| Conteneur | Rôle | Joignable |
| --- | --- | --- |
| `mc-proxy` | Velocity + Geyser (NetherNet) + Floodgate + LuckPerms + MCXboxBroadcast | Internet : 25565/tcp, 19132/tcp+udp, 19133/udp |
| `mc-spawn` | Paper, hub en aventure, sans mobs ni faim (FancyNpcs, FAWE) | 127.0.0.1 seulement |
| `mc-smp` | Paper survie (CoreProtect) | 127.0.0.1 seulement |
| `mc-minijeu1`… | Paper isolé par mini-jeu (Skript, SkBee) | 127.0.0.1 seulement |
| `mc-mariadb` | Base LuckPerms : les rangs sont partagés par tous les serveurs | 127.0.0.1 seulement |
| `mc-ddns` | Garde ton domaine pointé sur l'IP de la maison (si domaine + jeton) | — |
| `lqdm-panneau` (service, pas un conteneur) | Panneau de contrôle web | Internet en HTTPS : 8443/tcp |

Plus : liste blanche commune à tous les serveurs, sauvegarde chaque nuit, certificat HTTPS
renouvelé automatiquement, et redémarrage automatique du proxy si l'IP de la maison change.

> **« La maison » dans ce dépôt = le site du serveur, chez ta mère** (routeur Bell Home Hub,
> réseau 192.168.2.0/24 : hôte Proxmox pve5 192.168.2.133, VM 192.168.2.134). Ce n'est pas
> ton propre domicile, qui est un autre réseau.

## Pourquoi Docker Compose et pas Crafty Controller

Crafty fait tourner tous les serveurs dans un seul conteneur et garde leur config dans sa propre
base de données. Ton plan veut le contraire : un conteneur par serveur, et un seul
`docker-compose.yml` identique sur le homelab et le dédié OVH. Ici, tout est décrit dans
`config.yml` et généré par Ansible. Passer au dédié revient donc à relancer le même déploiement
sur une autre IP. Crafty n'aide pas non plus pour Geyser et NetherNet, qui sont la partie fragile.
Les images [itzg](https://docker-minecraft-server.readthedocs.io/) téléchargent Paper, Velocity
et les plugins toutes seules. Pour gérer graphiquement, le réseau a son propre panneau web
(voir « Panneau de contrôle »), fait pour ces conteneurs.

## Démarrage

**Il te faut :** un PC sous Linux, macOS ou Windows avec WSL, et Ansible
(`sudo apt install ansible`, `brew install ansible` ou `pipx install --include-deps ansible`).
Il te faut aussi le mot de passe root de Proxmox et une IP libre pour la VM, à réserver dans le
modem (chez toi : Proxmox en 192.168.2.133, VM en 192.168.2.134, déjà dans `config.yml`).

```bash
# 1. Mets tes deux IP dans config.yml (proxmox_ip, vm_ip). Le reste est optionnel.
nano config.yml

# 2. Lance le déploiement (10 à 20 min la première fois)
./deploy.sh

# 3. À la fin, Ansible affiche un résumé : MAC de la VM, ports à ouvrir, état NetherNet, code Xbox.
```

Le script se relance sans risque : il ne recrée rien de ce qui existe déjà. Après une modification
de `config.yml` (nouveau mini-jeu, RAM, domaine…) :

```bash
./deploy.sh --tags serveur          # reconfigure la VM seulement
```

Il refuse de toucher une VM existante qui porte un autre nom, et de créer la VM si l'IP répond
déjà au ping.

## Routeur : ports à rediriger vers la VM

| Port | Protocole | Pour |
| --- | --- | --- |
| 25565 | TCP | Java |
| 19132 | **TCP et UDP** | Bedrock : signalisation NetherNet (TCP), ancien protocole RakNet (UDP) |
| 19133 | UDP | Bedrock : connexions NetherNet (WebRTC), consoles de l'onglet Amis comprises |
| 8443 | TCP | Panneau de contrôle web (HTTPS), si `panneau: true` |

Le tunnel Cloudflare Zero Trust ne peut pas transporter ce trafic : il faut une vraie redirection
de ports. Note que ça expose l'IP de la maison (risque DDoS noté dans le plan). C'est acceptable
pour développer, mais les tournages devraient se faire sur le dédié OVH.

## Domaine et HTTPS (recommandé)

Sans HTTPS, chaque joueur Bedrock voit « faire confiance à ce serveur ? » à sa première connexion.
Pour l'éviter, remplis dans `config.yml` :

- `domaine` : par ex. `mc.qcsmp.mekhorizon.org` ;
- `cloudflare_api_token`, dans **`secrets.yml`** (copie `secrets.yml.exemple`) : Cloudflare →
  *My Profile → API Tokens → Create Token → Edit zone DNS*, limité à la zone `mekhorizon.org`.
  Ce fichier n'est jamais poussé sur GitHub.

Le déploiement obtient alors un certificat Let's Encrypt par défi DNS (aucun port 80/443 à
ouvrir), le renouvelle tout seul, et crée ou met à jour l'enregistrement DNS vers ton IP en mode
**DNS only** (nuage gris : Cloudflare ne peut pas relayer le jeu).

## Latence : Cloudflare et réseau de la maison

Cloudflare DNS n'ajoute pas de lag : le nom est résolu une fois à la connexion, puis le jeu
parle directement à ta maison. Ce qui ajouterait du lag (ou casserait tout), c'est de faire
**passer** le trafic de jeu par Cloudflare. Donc :

| Nom | Type Cloudflare | Pourquoi |
| --- | --- | --- |
| `mc.qcsmp.mekhorizon.org` | A, **DNS only (nuage gris)**, TTL 1 min | Le jeu va en direct. Géré par `mc-ddns`. |
| `qcsmp.mekhorizon.org` | CNAME vers `poiboy34.github.io`, **DNS only** | Site de téléchargement du launcher (GitHub Pages) |
| pages web (carte, panneau…) | Tunnel Zero Trust | Du HTTP seulement, jamais le nom du jeu |

- Jamais de nuage orange, de tunnel ni de Spectrum pour `play.` : le proxy orange ne transporte
  pas le jeu. Spectrum ne couvrirait que Java, et NetherNet (WebRTC en UDP) a besoin d'un accès direct.
- Pas d'enregistrement AAAA (IPv6) tant que l'IPv6 n'est pas ouvert de bout en bout : sinon les
  clients essaient l'IPv6 d'abord et attendent avant de se rabattre sur l'IPv4.
- Pas besoin de SRV : les ports par défaut (25565, 19132) sont utilisés, et Bedrock ne lit pas les SRV.
- Si la zone a des enregistrements CAA, ajoutes-y `letsencrypt.org`, sinon le certificat échoue.
- Ce que le launcher télécharge (manifeste, nouvelles, état du serveur) doit rester public :
  derrière Zero Trust Access, le launcher recevrait la page de connexion au lieu du fichier.

Ce qui compte vraiment pour le lag, par ordre d'importance :

1. **Le CPU.** `proxmox_cpu_performance: true` fixe le gouverneur « performance » sur l'hôte.
   Pré-génère aussi le monde du SMP avant d'ouvrir (la génération de chunks est la première
   cause de lag sur un SMP neuf) :
   ```bash
   ./outils.sh cmd smp "worldborder set 6000"
   ./outils.sh cmd smp "chunky radius 3000"
   ./outils.sh cmd smp "chunky start"        # suivre : ./outils.sh logs smp
   ```
2. **L'upload de la maison.** Compte environ 0,5 à 1 Mbit/s par joueur, avec des pointes au
   chargement des chunks. Si ton forfait a peu d'upload, baisse `VIEW_DISTANCE` du SMP à 8.
   N'envoie pas de vidéo sur YouTube pendant une session : un upload saturé fait exploser le
   ping de tout le monde. Un routeur avec SQM (OpenWrt, OPNsense) règle ce problème.
3. **Les joueurs à la maison.** Si ton routeur ou un Pi-hole/AdGuard le permet, ajoute un DNS
   local `mc.qcsmp.mekhorizon.org → <vm_ip>` : les appareils de la maison passent directement par le
   réseau local au lieu de faire l'aller-retour par le routeur (et ça marche même si le routeur
   ne gère pas le « NAT loopback »). Sans risque pour Geyser, qui annonce des IP, pas le nom.
4. **Vérifie que tu n'es pas derrière un CGNAT** : l'IP WAN affichée par le routeur doit être
   la même que celle de `curl -4 ifconfig.me`. Si le routeur affiche 100.64.x.x ou 10.x.x.x,
   les redirections de ports ne peuvent pas marcher : demande une IP publique à ton FAI.

## NetherNet (Bedrock 26.60 et plus)

Depuis le **27 octobre 2026** (Bedrock 26.60), les joueurs Bedrock à jour ne se connectent
plus qu'en NetherNet : signalisation en TCP, puis connexion WebRTC en UDP. Ce que le déploiement
règle (vérifié dans le code source de Geyser et de MCXboxBroadcast, au 31 octobre) :

- `geyser_transport: "both"` : NetherNet **et** l'ancien protocole RakNet, pour les appareils
  pas encore à jour (Geyser 2.12.1 accepte Bedrock 26.40 à 26.60). Geyser est passé en
  `nethernet` par défaut le 26 octobre. Quand plus personne n'est en retard, mets
  `geyser_transport: "nethernet"` et redéploie.
- Signalisation intégrée sur 19132/TCP, WebRTC sur 19133/UDP, en HTTPS avec le certificat du domaine.
- Geyser annonce l'IP publique (joueurs d'Internet) **et** l'IP locale (joueurs à la maison, en
  direct). Si l'IP de la maison change, `veille-proxy.sh` met l'annonce à jour en moins de 10 min.
- **MCXboxBroadcast** (onglet Amis des consoles) n'ouvre plus de ports à lui : il relaie la
  demande de la console à la signalisation de Geyser, et la console se connecte ensuite à Geyser
  comme tout le monde (19133/UDP). Ce relais vérifie le certificat HTTPS sur le nom du serveur :
  le déploiement le fait donc viser le domaine, que le conteneur du proxy résout en local
  (`extra_hosts`), sans passer par le modem.
- Geyser et MCXboxBroadcast sont retéléchargés à chaque redémarrage du proxy : `./outils.sh maj`
  prend les derniers builds.

Vérification : `./outils.sh nethernet` doit montrer la signalisation démarrée et les adresses annoncées.

**Tests à faire au premier déploiement, avant de publier le guide**, sur Xbox, PlayStation et Switch :

| Test | Xbox | PS | Switch |
| --- | --- | --- | --- |
| Ajouter le compte du serveur en ami → onglet Amis → Rejoindre | ☐ | ☐ | ☐ |
| Pas de question « faire confiance » (HTTPS) | ☐ | ☐ | ☐ |
| Avec un compte enfant (autorisations parentales) | ☐ | ☐ | ☐ |
| Mobile ou Windows : ajout direct de l'adresse | ☐ | | |
| Un joueur depuis la maison (même réseau que le serveur) | ☐ | | |

État des outils au 31 octobre :

- **Geyser 2.12.1** : 26.60 supporté depuis le 21 octobre, NetherNet par défaut depuis le 26.
- **MCXboxBroadcast** : 26.60 depuis le 27 octobre (build 162 du 29 octobre), nouveau système
  de relais. C'est la méthode console du guide.
- **BedrockConnect** : compatible 26.60 et NetherNet depuis le 27 octobre, mais il faut changer
  le DNS de chaque console vers un serveur tiers. Pas installé : à garder en plan B si un modèle
  de console refusait la méthode Amis.

## Accès à distance : NetBird

Avec `netbird: true`, le déploiement installe NetBird **sur l'hôte Proxmox** et le connecte à
ton serveur NetBird auto-hébergé (`netbird_url`, https://netbird.mekhorizon.org). L'hôte devient
*routing peer* : tes appareils NetBird joignent tout le réseau de la maison (interface Proxmox,
`ssh mc`, `./outils.sh`, `./deploy.sh`) de partout. Les joueurs n'y passent jamais.

- Sur l'hôte plutôt que dans un conteneur : rien à bricoler (pas de `/dev/net/tun` à passer à un
  LXC), et l'accès reste possible quand une VM ou un conteneur est en panne, c'est-à-dire
  justement quand on en a besoin.
- Paquet officiel (dépôt pkgs.netbird.io, comme l'installateur de NetBird). Seul ce dépôt
  est mis à jour : sans abonnement Proxmox, un `apt update` complet échoue sur le dépôt *enterprise*.
- `--disable-dns` : Proxmox garde la main sur son DNS. `--disable-client-routes` : l'hôte ne
  prend jamais les routes des autres pairs (sortie Internet, etc.). Routage IPv4 seulement,
  pour ne pas couper l'IPv6 automatique de l'hôte.
- **Deux routeurs** : l'hôte Proxmox et la VM Minecraft (groupe `res-maison`, route en
  haute disponibilité). Si l'un tombe, l'accès passe par l'autre.
- Connexion : **toujours par la clé** `netbird_setup_key` de `secrets.yml` (passée par un fichier
  effacé tout de suite). Un pair connecté par clé n'expire jamais ; par lien SSO
  (`./outils.sh netbird`), il expire après 24 h sur ce serveur NetBird : dépannage seulement.
- Une seule fois, dans le tableau de bord NetBird : la route `192.168.2.0/24` par l'hôte
  (voir le [mini guide](DEPLOIEMENT.md), étape 5).
- Avec *Masquerade*, la VM voit les connexions arriver de l'IP de l'hôte : le pare-feu de la
  VM, qui accepte SSH depuis le réseau local et l'hôte, n'a rien à changer.
- Tailscale, utilisé avant, est désinstallé de l'hôte une fois NetBird connecté.

## Versions crack (`crack: true`)

Le serveur accepte les joueurs sans compte Minecraft acheté, sans qu'ils puissent voler le pseudo
de quelqu'un. Le proxy passe en `online-mode = false`, et c'est le plugin
[VeloAuth](https://modrinth.com/plugin/veloauth) (Velocity, licence MIT, version figée et vérifiée
par SHA-512) qui décide qui doit se connecter comment :

```
                       ┌─ compte acheté ── connexion Microsoft exigée ─► spawn (UUID Mojang, données intactes)
joueur ─► Velocity ────┤─ Bedrock (Floodgate) ───────────────────────► spawn (comme avant)
          + VeloAuth   └─ version crack ─► salle d'attente (PicoLimbo) ─ /register, /login ─► spawn
```

- **Pseudos réservés** : un pseudo qui appartient à un compte acheté exige la connexion
  Microsoft. Une version crack qui le prend est refusée, avec un message qui lui dit de choisir un
  pseudo qui n'existe pas (message de Velocity, remplacé par `tasks/veloauth-base.yml`).
- **Pseudos crack** : protégés par leur mot de passe (BCrypt). Les variantes de majuscules
  (`poiboy34` contre `PoiBoy34`) sont bloquées. 5 mauvais mots de passe = blocage temporaire.
  3 comptes au plus par adresse IP.
- **Salle d'attente** : [PicoLimbo](https://github.com/Quozul/PicoLimbo) (conteneur `mc-limbo`,
  127.0.0.1 seulement). Le joueur y voit un titre, une barre et un message qui expliquent :
  « Ce serveur accepte les versions crack… /register motdepasse motdepasse ». 3 minutes pour se
  connecter, sinon il est expulsé.
- **Messages** : `fichiers/veloauth/messages_qc.properties` (français adapté au serveur).
- **Comptes** : base `veloauth` dans MariaDB, sauvegardée chaque nuit avec LuckPerms.
- **Commandes** : joueurs `/register`, `/login`, `/changepassword`, `/2fa setup` (facultatif) ;
  admin, dans la console du proxy : `vauth unregister Pseudo` (oubli de mot de passe), `vauth conflicts`,
  `vauth stats`.
- **Panneau** : les joueurs crack apparaissent en « Java crack ».
- **Revenir en arrière** : `crack: false` dans `config.yml`, puis `./deploy.sh --tags serveur`.

Testé le 5 déc. 2026 (banc local, bots) : inscription → spawn, retour avec `/login`, mauvais mot de
passe, blocage après 5 essais, `PoiBoy34` et `Notch` en version crack refusés, `elfedunord26`
refusé quand `ElfeDuNord26` existe.

> Attention : les clients crack enfreignent les conditions de Mojang. Avec `liste_blanche: false`,
> n'importe qui peut entrer : garder un œil sur le serveur (bots).

## Île du spawn

Le spawn n'est plus un monde plat : c'est une **île enneigée qui flotte dans le ciel** (monde vide,
il y neige), avec un dessous de roche en pointe et quatre îlots flottants autour. Dessus :

- une place en pierre avec lampadaires et bancs, et le mot de bienvenue au milieu, juste devant
  le point d'apparition ;
- un grand sapin de Noël décoré (étoile, boules, lumières) et ses cadeaux ;
- des cannes en sucre d'orge le long du chemin, des petits sapins enneigés ;
- **le Québec** : un grand drapeau fleurdelisé avec « Je me souviens », une **cabane à sucre
  grandeur nature** où l'on se promène (11 × 10 : évaporateur et cheminée qui fume, grande table,
  barils, comptoir de sirop), un bonhomme de neige avec sa tuque rouge ;
- un belvédère au sud, au bord du vide ;
- **le point d'apparition** : la rosace au centre de la place (quatre lumières au sol) ; on y
  arrive tourné vers le sapin ;
- **un babillard** à l'ouest de la place : des panneaux cliquables (Survie, Mini-jeux, Règles,
  Menu, Noël, Spawn). Un clic droit lance la commande, sur Java et Bedrock ; le texte ne se
  modifie pas. C'est le titre (1re ligne) qui choisit la commande : `contenu/skript/spawn.sk`.
  Pour en ajouter un : `PANNEAUX` dans `outils/ile.py`, plus une ligne dans `spawn.sk`.
- **Inventaire de lobby** : en arrivant, l'inventaire est vidé (celui de la survie, sur le SMP,
  n'est pas touché) et on reçoit la **boussole du menu**, qu'on ne peut ni jeter, ni déplacer, ni
  perdre : elle revient toute seule (vérifié aux 3 secondes). Les op en créatif ne sont pas touchés.

Aperçu (vu du dessus, puis du sud) : `apercu-ile-spawn.png`.

- **Construction** : `outils/ile.py` génère le datapack `contenu/generes/spawn/LQDM-Ile.zip`
  (une fonction `lqdm:ile/construire`, environ 14 500 commandes, toujours la même île).
- **Premier déploiement** (`tasks/ile.yml`) : l'ancien monde plat est gardé dans
  `serveurs/spawn/world-plat-avant-ile`, un monde vide est créé (`generateur_spawn`), puis l'île
  est construite. Le fichier `.ile-construite` évite de recommencer.
- **Barrières invisibles** sur tout le bord de l'île et du belvédère (4 blocs de haut). En
  secours, qui tomberait sous y = 70 est ramené au spawn (`contenu/skript/spawn.sk`).
- **Faim** : le spawn est en difficulté paisible, donc la barre reste pleine. On ne peut pas la
  cacher sans pack de textures.
- **Protections** (mode aventure + WorldGuard, à chaque déploiement) : personne ne casse ni ne
  pose de bloc, pas de coffres, cadres ni véhicules, pas de PvP, de dégâts ni de mobs ; la neige
  ne fond pas. Les joueurs **peuvent interagir** : panneaux cliquables, boutons, portes, PNJ
  (FancyNpcs), scripts. Les op peuvent construire.
- **Taille** : bordure de 120 blocs (`taille_lobby`).
- **Modifier l'île** : changer `outils/ile.py`, `python3 outils/ile.py`, déployer, puis
  `./outils.sh cmd spawn "forceload add -48 -48 47 47"`, attendre 5 s,
  `./outils.sh cmd spawn "function lqdm:ile/construire"` et `./outils.sh cmd spawn "forceload remove all"`.
- Les PNJ (FancyNpcs) gardent leurs anciennes coordonnées : à replacer sur l'île après le
  déploiement (`/npc movehere`).

## Packs et événements saisonniers (ex. Noël)

- **Bedrock** : dépose le `.mcpack` dans `contenu/packs-bedrock/`. Geyser l'envoie à chaque
  connexion après `./deploy.sh --tags serveur`. Retire-le du dossier et redéploie : il
  disparaît aussi du serveur.
- **Java** : une ligne dans `modpacks/LQDM/resourcepacks.txt` (pack Modrinth), puis `./publish.sh`.
- **Plugin de Noël** (SMP) : [Christmas Season](https://modrinth.com/plugin/christmas-season),
  éteint tant qu'on ne l'allume pas. `./outils.sh snapshot` d'abord (il change les biomes),
  puis `./outils.sh cmd smp "xmas on"` ; en janvier, `./outils.sh cmd smp "xmas off"` remet
  tout comme avant. Les joueurs : `/advent` (calendrier de l'Avent), `/xmasoptout`.

## Toujours debout : gardien et mises à jour Bedrock automatiques

- **Gardien** (`bin/gardien.sh`, toutes les 2 minutes) : relance Docker s'il ne répond plus,
  recrée un conteneur coincé (« dead » / « created », par ex. après une coupure de courant),
  redémarre un conteneur « unhealthy » depuis 10 minutes, relance NetBird décroché. Un serveur
  arrêté exprès (panneau, `./outils.sh`) reste arrêté, même après un `./deploy.sh` (pour le relancer : panneau, Démarrer). Journal : `journalctl -u mc-gardien`.
- **Mises à jour Bedrock** (`bin/maj-bedrock.sh`, toutes les 15 minutes) : quand Geyser,
  Floodgate ou MCXboxBroadcast sortent une nouvelle version (une nouvelle version de Bedrock
  bloque les consoles à jour tant que Geyser n'a pas suivi), elle est téléchargée et vérifiée
  (SHA-256), puis le proxy redémarre : tout de suite si personne n'est connecté ; sinon avec un
  avertissement 2 minutes avant, dès que des joueurs Bedrock sont refusés, et au plus tard 1 h
  après. Si Geyser ne redémarre pas, l'ancienne version revient toute seule (et la version
  fautive n'est plus reprise). Forcer : `./outils.sh maj-bedrock`. Journal : `journalctl -u mc-maj-bedrock`.
- **Mondes** (panneau, onglet *Mondes*) : Nether et End de chaque serveur, activer, désactiver,
  réinitialiser. L'ancien monde va dans `/opt/minecraft/mondes-retires/` (jamais effacé seul).
  Réinitialiser le End supprime aussi les homes qui s'y trouvent (copie de la base HuskHomes gardée
  avec l'ancien monde).
  Case « Garder l'inventaire à la mort » (keepInventory) par monde : par exemple seulement
  dans le End. Immédiat, sans redémarrage.

## Modération, lag et protections

Rôles LuckPerms (tout le réseau) : `moderateurs` et `administrateurs` dans `config.yml`, puis
`./deploy.sh --tags serveur`. Commandes (`contenu/skript/admin.sk`, Java et Bedrock) :

| Rôle | Commandes |
|---|---|
| modo | `/vanish` (`/v`), `/invsee Pseudo`, `/ec Pseudo`, `/freeze Pseudo`, `/sc message` (tchat staff), `/lag`, `/topluck`, alertes anti-xray, `/co inspect`, `/co lookup` |
| admin | tout ce que fait modo, plus `/fly`, `/god`, `/heal`, `/clearlag`, `/topluck reset`, `/co rollback`, `/spark` |

- **Anti-xray** : celui de Paper sur le SMP (les minerais enfouis sont cachés : un pack xray ne
  voit rien). En plus, alerte aux modos quand quelqu'un mine 10 diamants ou débris antiques en
  10 minutes, et `/topluck` classe les joueurs (minerais rares pour 1000 blocs de pierre).
- **Lag** : `/lag` (entités par monde), `/spark tps`, `/spark profiler`. Nettoyage automatique
  toutes les 5 minutes s'il y a plus de 600 items au sol (30 s d'avertissement), et limites de
  flèches / orbes d'XP gardées par chunk.
- **Protections** : spawn intouchable (WorldGuard), CoreProtect (qui a cassé quoi, retour en
  arrière), anti-spam du tchat (1 message par seconde, pas deux fois le même en 10 s).

## Vocal de proximité

Deux systèmes, parce que Bedrock n'accepte aucun mod qui touche au micro :

- **Simple Voice Chat** (dans le jeu, Java avec le modpack) : plugin sur le proxy et les serveurs
  Paper, mod dans `modpacks/LQDM/mods.txt`. Le proxy écoute en **UDP 25565** (même numéro que
  Java) : sur le routeur, la règle 25565 doit être en TCP **et** UDP. Chaque serveur Paper a son
  port interne (port du serveur − 1000 : spawn 24566, smp 24567), sur 127.0.0.1 seulement.
- **OpenAudioMc** (navigateur, `/audio`, Java et Bedrock) : passe par le nuage d'OpenAudioMc,
  aucun port. À lier une fois à un compte : `/openaudio setup` (en jeu, op) donne le lien vers
  leur tableau de bord ; y activer le vocal.

Les deux ne se mélangent pas : un joueur sur Simple Voice Chat n'entend pas ceux de `/audio`.
Pour les joueurs : **`/vocal`** affiche les étapes selon leur appareil (console : code sur
session.openaudiomc.net, puis `/audio CODE` ; `/voice` est le même que `/audio`).
Pour les joueurs Bedrock, `/vocal` donne seulement les consignes de leur appareil (téléphone :
la page sur un autre appareil ; console : sur le téléphone ; PC Windows : le navigateur) :
`contenu/skript/appareil.sk` lit l'appareil dans Floodgate grâce à l'addon **skript-reflect**
(version figée dans `group_vars/all.yml`). Sans lui, `/vocal` donne les consignes pour tous.

## Noël sur le SMP (jusqu'au 6 janvier)

- `/ec` : son coffre de l'Ender de n'importe où (tout le temps, pas seulement à Noël).
- **Boss** la nuit, rarement, près d'un joueur : **Krampus** (chaînes, diablotins) et **le Roi
  de l'Hiver** (gel, soldats de glace). Butin : diamants, netherite, tourtières. `/noelboss krampus|roi` (op).
- **Elfes** : une canne en bonbon (clic droit) = une bénédiction (minage rapide, vitesse,
  vision nocturne, chance, rabais...), parfois une farce. Tuer un elfe : malédiction de Noël.
- **Wichtel** : leurs coups jouent des tours (faim, nausée, lacets attachés...), mais ils
  cachent parfois émeraudes et trésors.
- **Le End** (tout le temps) : endermen du Néant, Gardes du Dragon à mi-vie, et le **Gardien du
  Néant** à la mort du dragon (totem, netherite). Le End se ferme / se réinitialise dans le panneau.

## Discord : tchat relié au jeu

Le plugin [VelocityDiscord](https://github.com/fooooooooooooooo/VelocityDiscord), sur le proxy,
relie le tchat de **tous** les serveurs (Java et consoles) à un salon Discord, dans les deux
sens. Seuls les messages des joueurs passent (pas d'arrivées, départs, morts ni progrès), et la
commande `/list` de Discord dit qui est en ligne. Il s'installe dès que `discord_token` (secrets.yml) et `discord_salon`
(config.yml) sont remplis.

1. https://discord.com/developers/applications → **New Application** (par ex. « LQDM »).
2. Onglet **Bot** : **Reset Token**, copie le jeton dans `discord_token` de `secrets.yml`.
   Plus bas, active **Server Members Intent** et **Message Content Intent**.
3. Onglet **OAuth2 → URL Generator** : coche `bot` et `applications.commands`, puis les
   permissions *View Channels*, *Send Messages*, *Embed Links* et *Read Message History*.
   Ouvre le lien généré et ajoute le bot au serveur Discord LQDM. Il faut le droit
   « Gérer le serveur » sur ce Discord : sinon, demande à CampFire012.
4. Crée un salon (par ex. `#tchat-minecraft`). Dans Discord : Paramètres → Avancés → **Mode
   développeur**, puis clic droit sur le salon → **Copier l'identifiant** → `discord_salon`
   dans `config.yml`.
5. Facultatif, mais plus joli : salon → **Modifier le salon → Intégrations → Webhooks →
   Nouveau webhook → Copier l'URL du webhook**, dans `discord_webhook` de `secrets.yml`. Chaque
   message s'affiche alors sous le nom et la tête du skin du joueur.
6. `./deploy.sh --tags serveur`.

Le tchat en jeu reste séparé par serveur (spawn, SMP, mini-jeux) : seul le salon Discord voit
tout. Pour gérer la liste blanche depuis Discord, il faudra un petit bot de plus : à faire le
jour où la liste blanche sera activée.

## Compte Xbox du serveur (onglet Amis des consoles)

Crée un compte Microsoft **dédié** (jamais le tien : il peut être signalé). Au premier démarrage,
le résumé d'Ansible affiche un code. Tu peux aussi le revoir avec :

```bash
./outils.sh xbox
```

Ouvre https://www.microsoft.com/link, entre le code et connecte-toi avec le compte dédié. Le
serveur accepte ensuite automatiquement les demandes d'ami.

## Panneau de contrôle

`https://mc.qcsmp.mekhorizon.org:8443` (le domaine du jeu, port `panneau_port`). Dans un
navigateur, de partout, sans NetBird :

- **Tableau de bord** : chaque serveur (en marche ou non, CPU, mémoire, joueurs), mémoire,
  CPU et disque de la VM ; démarrer, arrêter, redémarrer ; annonce à tous les joueurs.
- **Joueurs** : tous ceux venus au moins une fois (Java et Bedrock), en ligne ou non, temps de
  jeu, morts, distance… Fiche par joueur : envoyer sur un serveur, mode de jeu, message,
  expulser, bannir, op, grade LuckPerms, liste blanche.
- **Admins** : les op, en ajouter ou en retirer ; les grades LuckPerms.
- **Console** : le journal en direct de chaque serveur (proxy compris) et une ligne de commande.
- **Journaux** : les anciens journaux, avec filtre et téléchargement.
- **Plugins et datapacks** : glisser-déposer un `.jar` (ou un datapack `.zip`), désactiver,
  supprimer, puis redémarrer le serveur en un clic.
- **Historique** : qui a fait quoi, avec son compte.

Comptes : `panneau_comptes` dans `config.yml`, un par personne. Les mots de passe sont créés
sur la VM au déploiement : `./outils.sh panneau` les affiche, `./outils.sh panneau nouveau
<compte>` en change un (s'il a fuité). Retirer un nom de la liste coupe son accès au déploiement
suivant.

Sécurité : HTTPS avec le certificat Let's Encrypt du jeu, cookie de session sécurisé, 5 mauvais
mots de passe = adresse bloquée une heure (fail2ban), service systemd durci. Un compte du
panneau peut tout faire sur les serveurs (comme `docker`) : ne le donne qu'à des admins de
confiance. Sans domaine ni certificat, le panneau reste fermé à Internet (réseau local seulement,
en HTTP).

## Au quotidien

```bash
./outils.sh                          # aide
./outils.sh etat                     # conteneurs, CPU, RAM
./outils.sh verifier                 # le serveur vu d'Internet : DNS, Java, Bedrock (comme le site)
./outils.sh whitelist JosephMC       # joueur Java
./outils.sh whitelist .Gamertag      # joueur Bedrock (avec le point de Floodgate)
./outils.sh console smp              # console (« exit » pour sortir, le serveur continue)
./outils.sh logs proxy
./outils.sh snapshot                 # instantané Proxmox avant un tournage
./outils.sh netbird                  # connecter NetBird sur l'hôte, ou voir son état
./outils.sh maj                      # mettre à jour Paper, Geyser, plugins
./outils.sh panneau                  # adresse, comptes et mots de passe du panneau web
./outils.sh erreurs spawn            # erreurs Skript et datapacks d'un serveur
ssh mc                               # shell sur la VM (raccourci ajouté par deploy.sh)
```

Pour donner les droits admin sur tout le réseau (rangs partagés via MariaDB) :
`./outils.sh cmd proxy "lpv user JosephMC permission set * true"`, ou un groupe LuckPerms.

## Sur la VM

```
/opt/minecraft/
├── docker-compose.yml    généré, ne pas modifier à la main
├── .env                  mots de passe générés (rcon, MariaDB)
├── proxy/                Velocity, Geyser, Floodgate (plugins/, velocity.toml)
├── serveurs/<nom>/       un dossier par serveur Paper (monde, plugins, scripts Skript)
├── partage/whitelist.json
├── sauvegardes/          chaque nuit à 04:30, gardées 7 jours
└── secrets/, certs/, bin/
```

Les sauvegardes restent sur la VM tant que `sauvegarde_rsync` est vide. Pour une vraie copie hors
serveur, remplis-le (NAS, autre machine) ou active une sauvegarde Proxmox de la VM
(*Datacenter → Backup*) vers un autre disque.

## Limites connues

- `mc_version: "LATEST"` suit la dernière version de Paper. Si un plugin n'existe pas encore
  pour cette version, le serveur démarre sans lui (avertissement dans `./outils.sh logs <serveur>`).
  Fige la version une fois que tout est validé.
- ViaVersion est installé sur les serveurs Paper : Geyser parle toujours la dernière version
  Java, et ViaVersion évite de bloquer les joueurs Bedrock quand Paper a un peu de retard.
- Les gamertags qui contiennent des espaces ne passent pas par `./outils.sh whitelist` : utilise
  directement `./outils.sh cmd spawn "fwhitelist add <gamertag>"`.
