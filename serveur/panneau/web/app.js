// Panneau LQDM : interface. Parle à panneau.py (même adresse, /api/...).
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const etat = { serveurs: [], paper: [], onglet: 'tableau', flux: null, joueurs: [] };

  // --- Outils ---------------------------------------------------------------------------
  function el(tag, attrs = {}, ...enfants) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'texte') e.textContent = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const x of enfants.flat()) if (x !== null && x !== undefined && x !== false) e.append(x instanceof Node ? x : String(x));
    return e;
  }

  async function api(chemin, options = {}) {
    const init = { method: options.methode || 'GET', headers: {}, credentials: 'same-origin' };
    if (init.method !== 'GET') init.headers['X-LQDM'] = '1';
    if (options.json !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(options.json);
    } else if (options.corps !== undefined) {
      init.body = options.corps;
    }
    const r = await fetch('/api/' + chemin, init);
    if (r.status === 401 && chemin !== 'connexion') { afficherConnexion(); throw new Error('connexion requise'); }
    const type = r.headers.get('Content-Type') || '';
    const d = type.includes('json') ? await r.json() : await r.text();
    if (!r.ok) throw new Error((d && d.erreur) || ('erreur ' + r.status));
    return d;
  }

  function note(texte, genre = 'ok') {
    const n = el('div', { class: 'note ' + genre, texte });
    $('#notes').append(n);
    setTimeout(() => n.remove(), genre === 'erreur' ? 7000 : 3500);
  }
  const echec = (e) => note(e.message, 'erreur');

  const octets = (n) => {
    if (!n && n !== 0) return '?';
    const u = ['o', 'Ko', 'Mo', 'Go', 'To'];
    let i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return n.toFixed(i ? 1 : 0).replace('.', ',') + ' ' + u[i];
  };
  const duree = (s) => {
    s = Math.floor(s || 0);
    const j = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
    if (j) return j + ' j ' + h + ' h';
    if (h) return h + ' h ' + m + ' min';
    return m + ' min';
  };
  const depuis = (t) => {
    if (!t) return 'jamais';
    const s = Date.now() / 1000 - t;
    if (s < 90) return 'à l’instant';
    return 'il y a ' + duree(s);
  };
  const date = (t) => new Date(t * 1000).toLocaleString('fr-CA', { dateStyle: 'medium', timeStyle: 'short' });
  const nomServeur = (n) => ({ proxy: 'Proxy (Velocity)', spawn: 'Spawn', smp: 'Survie (SMP)' }[n] || n);
  const tete = (j) => el('img', {
    class: 'tete', alt: '', width: 28, height: 28, loading: 'lazy',
    src: j.edition === 'Java' && j.uuid ? 'https://mc-heads.net/avatar/' + j.uuid + '/28' : 'icone.svg',
  });

  // --- Connexion ------------------------------------------------------------------------
  function afficherConnexion() {
    fermerFlux();
    $('#app').hidden = true;
    $('#ecran-connexion').hidden = false;
    $('#form-connexion [name=compte]').focus();
  }

  $('#form-connexion').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const err = $('#erreur-connexion');
    err.hidden = true;
    try {
      const d = await api('connexion', { methode: 'POST', json: { compte: f.compte.value.trim(), mot_de_passe: f.mot_de_passe.value } });
      f.mot_de_passe.value = '';
      demarrer(d.compte);
    } catch (x) {
      err.textContent = x.message;
      err.hidden = false;
    }
  });

  $('#deconnexion').addEventListener('click', async () => {
    try { await api('deconnexion', { methode: 'POST' }); } catch (_) { /* déjà déconnecté */ }
    afficherConnexion();
  });

  function demarrer(compte) {
    $('#compte-connecte').textContent = 'Connecté : ' + compte;
    $('#ecran-connexion').hidden = true;
    $('#app').hidden = false;
    ouvrir(location.hash.slice(1) || 'tableau');
  }

  // --- Onglets --------------------------------------------------------------------------
  const chargeurs = {
    tableau: chargerTableau, joueurs: chargerJoueurs, admins: chargerAdmins,
    console: ouvrirConsole, journaux: chargerJournaux, fichiers: chargerFichiers, mondes: chargerMondes,
    economie: chargerEconomie, historique: chargerHistorique,
  };
  function ouvrir(nom) {
    if (!chargeurs[nom]) nom = 'tableau';
    etat.onglet = nom;
    $$('.menu [data-onglet]').forEach((b) => b.classList.toggle('actif', b.dataset.onglet === nom));
    $$('.onglet').forEach((s) => { s.hidden = s.id !== nom; });
    history.replaceState(null, '', '#' + nom);
    if (nom !== 'console') fermerFlux();
    chargeurs[nom]();
  }
  $$('.menu [data-onglet]').forEach((b) => b.addEventListener('click', () => ouvrir(b.dataset.onglet)));

  function remplirChoix(select, avecProxy) {
    const avant = select.value;
    const noms = etat.serveurs.filter((s) => s.genre === 'paper' || (avecProxy && s.genre === 'proxy')).map((s) => s.nom);
    select.replaceChildren(...noms.map((n) => el('option', { value: n, texte: nomServeur(n) })));
    if (noms.includes(avant)) select.value = avant;
  }
  async function serveurs() {
    if (!etat.serveurs.length) {
      const d = await api('etat');
      etat.serveurs = d.serveurs;
    }
    return etat.serveurs;
  }

  // --- Tableau de bord ------------------------------------------------------------------
  function barre(pc) {
    const b = el('div', { class: 'barre' }, el('span'));
    b.firstChild.style.width = Math.min(100, Math.max(0, pc)) + '%';
    if (pc > 85) b.classList.add('haut');
    return b;
  }
  function tuile(titre, valeur, detail, pc) {
    return el('div', { class: 'carte tuile' }, el('span', { class: 'discret', texte: titre }),
      el('strong', { texte: valeur }), detail ? el('span', { class: 'discret', texte: detail }) : null,
      pc !== undefined ? barre(pc) : null);
  }

  async function actionServeur(nom, action) {
    const mots = { demarrer: 'Démarrer', arreter: 'Arrêter', redemarrer: 'Redémarrer', sauver: 'Sauvegarder le monde de' };
    if (action !== 'sauver' && !confirm(mots[action] + ' ' + nomServeur(nom) + ' ?')) return;
    note(mots[action] + ' ' + nomServeur(nom) + '…');
    try {
      await api('serveur/' + nom + '/' + action, { methode: 'POST' });
      note(nomServeur(nom) + ' : fait');
      etat.serveurs = [];
      if (etat.onglet === 'tableau') chargerTableau();
    } catch (e) { echec(e); }
  }
  function boutonsServeur(s, dansConsole) {
    const marche = s.etat === 'running';
    return el('div', { class: 'actions-serveur' },
      marche
        ? [el('button', { class: 'bouton', texte: 'Redémarrer', onclick: () => actionServeur(s.nom, 'redemarrer') }),
          el('button', { class: 'bouton danger', texte: 'Arrêter', onclick: () => actionServeur(s.nom, 'arreter') })]
        : el('button', { class: 'bouton principal', texte: 'Démarrer', onclick: () => actionServeur(s.nom, 'demarrer') }),
      marche && s.genre === 'paper' ? el('button', { class: 'bouton', texte: 'Sauver le monde', onclick: () => actionServeur(s.nom, 'sauver') }) : null,
      s.genre !== 'autre' && !dansConsole ? el('button', { class: 'bouton', texte: 'Console', onclick: () => { $('#serveur-console').dataset.voulu = s.nom; ouvrir('console'); } }) : null);
  }

  async function chargerTableau() {
    try {
      const d = await api('etat');
      etat.serveurs = d.serveurs;
      const sys = d.systeme || {};
      const total = d.serveurs.reduce((n, s) => n + (s.joueurs ? s.joueurs.length : 0), 0);
      const tuiles = [tuile('Joueurs connectés', String(total), 'sur tout le réseau')];
      if (sys.memoire) tuiles.push(tuile('Mémoire de la VM', octets(sys.memoire.utilise) + ' / ' + octets(sys.memoire.total), null, 100 * sys.memoire.utilise / sys.memoire.total));
      if (sys.charge) tuiles.push(tuile('Charge CPU', sys.charge[0].toFixed(2).replace('.', ','), (sys.coeurs || '?') + ' cœurs', 100 * sys.charge[0] / (sys.coeurs || 1)));
      if (sys.disque) tuiles.push(tuile('Disque', octets(sys.disque.utilise) + ' / ' + octets(sys.disque.total), null, 100 * sys.disque.utilise / sys.disque.total));
      if (sys.allume_depuis) tuiles.push(tuile('VM allumée depuis', duree(sys.allume_depuis)));
      $('#tuiles-systeme').replaceChildren(...tuiles);

      $('#serveurs').replaceChildren(...d.serveurs.map((s) => {
        const marche = s.etat === 'running';
        return el('article', { class: 'carte serveur' + (marche ? '' : ' eteint') },
          el('header', {}, el('span', { class: 'pastille ' + (marche ? 'verte' : 'rouge') }),
            el('h3', { texte: nomServeur(s.nom) }), el('span', { class: 'discret', texte: s.statut })),
          el('dl', {},
            el('dt', { texte: 'CPU' }), el('dd', { texte: s.cpu || '–' }),
            el('dt', { texte: 'Mémoire' }), el('dd', { texte: s.memoire || '–' }),
            s.joueurs ? [el('dt', { texte: 'Joueurs' }), el('dd', { texte: s.joueurs.length + ' / ' + s.max })] : null),
          s.joueurs && s.joueurs.length ? el('p', { class: 'joueurs-serveur', texte: s.joueurs.join(', ') }) : null,
          boutonsServeur(s));
      }));
      $('#maj-tableau').textContent = 'Mis à jour à ' + new Date().toLocaleTimeString('fr-CA');
    } catch (e) { echec(e); }
  }

  $('#form-annonce').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('annonce', { methode: 'POST', json: { texte: e.target.texte.value } });
      e.target.reset();
      note('Annonce envoyée');
    } catch (x) { echec(x); }
  });

  // --- Joueurs --------------------------------------------------------------------------
  async function actionJoueur(joueur, action, extra = {}) {
    try {
      const d = await api('joueur', { methode: 'POST', json: { joueur, action, ...extra } });
      const sorties = Object.entries(d.sorties || {}).map(([s, t]) => nomServeur(s) + ' : ' + (t || 'ok'));
      note(sorties[0] ? sorties.join(' · ').slice(0, 220) : 'Fait');
      return d;
    } catch (e) { echec(e); return null; }
  }

  function roles(j) {
    return el('span', { class: 'roles' },
      j.op ? el('span', { class: 'badge or', texte: 'Admin' }) : null,
      j.banni ? el('span', { class: 'badge rouge', texte: 'Banni' }) : null,
      j.liste_blanche ? el('span', { class: 'badge', texte: 'Liste blanche' }) : null,
      el('span', { class: 'badge discret', texte: j.edition }));
  }

  async function chargerJoueurs() {
    try {
      const d = await api('joueurs');
      etat.joueurs = d.joueurs;
      etat.paper = d.serveurs;
      afficherJoueurs();
    } catch (e) { echec(e); }
  }
  function afficherJoueurs() {
    const q = $('#filtre-joueurs').value.trim().toLowerCase();
    const liste = etat.joueurs.filter((j) => !q || j.nom.toLowerCase().includes(q));
    $('#liste-joueurs').replaceChildren(...(liste.length ? liste.map((j) => el('tr', {},
      el('td', {}, el('span', { class: 'joueur' }, tete(j), el('strong', { texte: j.nom }))),
      el('td', {}, j.en_ligne ? el('span', { class: 'badge vert', texte: 'En ligne · ' + nomServeur(j.en_ligne) }) : el('span', { class: 'discret', texte: 'Hors ligne' })),
      el('td', { texte: j.stats && j.stats.temps_jeu ? duree(j.stats.temps_jeu) : '–' }),
      el('td', { texte: j.en_ligne ? 'maintenant' : depuis(j.vu) }),
      el('td', {}, roles(j)),
      el('td', {}, el('button', { class: 'bouton', texte: 'Gérer', onclick: () => fiche(j) })),
    )) : [el('tr', {}, el('td', { colspan: 6, class: 'discret', texte: q ? 'Aucun joueur trouvé.' : 'Aucun joueur pour l’instant.' }))]));
  }
  $('#filtre-joueurs').addEventListener('input', afficherJoueurs);

  function fiche(j) {
    const s = j.stats || {};
    const recharger = async () => { await chargerJoueurs(); const n = etat.joueurs.find((x) => x.nom === j.nom); if (n) fiche(n); };
    const agir = (action, extra, confirmer) => async () => {
      if (confirmer && !confirm(confirmer)) return;
      if (await actionJoueur(j.nom, action, extra)) recharger();
    };
    const demander = (action, question, cle = 'valeur') => async () => {
      const v = prompt(question);
      if (v === null) return;
      if (await actionJoueur(j.nom, action, { [cle]: v })) recharger();
    };
    const choixServeur = el('select', {}, (etat.paper || []).map((n) => el('option', { value: n, texte: nomServeur(n) })));
    const choixMode = el('select', {}, [['survival', 'Survie'], ['creative', 'Créatif'], ['adventure', 'Aventure'], ['spectator', 'Spectateur']]
      .map(([v, t]) => el('option', { value: v, texte: t })));
    const infos = el('pre', { class: 'sortie', hidden: true });

    $('#contenu-fiche').replaceChildren(
      el('header', { class: 'entete-fiche' }, tete(j), el('div', {}, el('h2', { texte: j.nom }), roles(j))),
      el('dl', { class: 'infos' },
        el('dt', { texte: 'État' }), el('dd', { texte: j.en_ligne ? 'En ligne sur ' + nomServeur(j.en_ligne) : 'Hors ligne, vu ' + depuis(j.vu) + (j.vu_sur ? ' (' + nomServeur(j.vu_sur) + ')' : '') }),
        el('dt', { texte: 'UUID' }), el('dd', { class: 'code', texte: j.uuid || '?' }),
        el('dt', { texte: 'Temps de jeu' }), el('dd', { texte: s.temps_jeu ? duree(s.temps_jeu) : '–' }),
        el('dt', { texte: 'Morts' }), el('dd', { texte: String(s.morts ?? '–') }),
        el('dt', { texte: 'Monstres tués' }), el('dd', { texte: String(s.monstres_tues ?? '–') }),
        el('dt', { texte: 'Joueurs tués' }), el('dd', { texte: String(s.joueurs_tues ?? '–') }),
        el('dt', { texte: 'Distance parcourue' }), el('dd', { texte: s.distance ? s.distance.toLocaleString('fr-CA') + ' blocs' : '–' })),
      el('h3', { texte: 'Actions' }),
      el('div', { class: 'actions-joueur' },
        j.en_ligne ? [
          el('div', { class: 'ligne' }, choixServeur, el('button', { class: 'bouton', texte: 'Envoyer sur ce serveur', onclick: () => agir('envoyer', { valeur: choixServeur.value })() })),
          el('div', { class: 'ligne' }, choixMode, el('button', { class: 'bouton', texte: 'Changer le mode de jeu', onclick: () => agir('mode', { valeur: choixMode.value })() })),
          el('button', { class: 'bouton', texte: 'Message privé', onclick: demander('message', 'Message à ' + j.nom + ' :') }),
          el('button', { class: 'bouton', texte: 'Expulser', onclick: demander('expulser', 'Raison de l’expulsion (facultatif) :', 'raison') }),
        ] : null,
        j.op
          ? el('button', { class: 'bouton', texte: 'Retirer admin (deop)', onclick: agir('deop', {}, 'Retirer les droits d’admin à ' + j.nom + ' ?') })
          : el('button', { class: 'bouton', texte: 'Rendre admin (op)', onclick: agir('op', {}, 'Donner TOUS les droits (op) à ' + j.nom + ' ?') }),
        el('button', { class: 'bouton', texte: 'Donner un grade', onclick: demander('grade', 'Grade LuckPerms (ex. : default, vip, moderateur) :') }),
        j.liste_blanche
          ? el('button', { class: 'bouton', texte: 'Retirer de la liste blanche', onclick: agir('liste_blanche_retirer') })
          : el('button', { class: 'bouton', texte: 'Ajouter à la liste blanche', onclick: agir('liste_blanche_ajouter') }),
        j.banni
          ? el('button', { class: 'bouton', texte: 'Débannir', onclick: agir('debannir') })
          : el('button', { class: 'bouton danger', texte: 'Bannir', onclick: demander('bannir', 'Raison du bannissement de ' + j.nom + ' :', 'raison') }),
        el('button', { class: 'bouton', texte: 'Voir ses grades', onclick: async () => {
          const d = await actionJoueur(j.nom, 'infos');
          if (d) { infos.textContent = Object.values(d.sorties).join('\n'); infos.hidden = false; }
        } })),
      infos);
    const dlg = $('#fiche');
    if (!dlg.open) dlg.showModal();
  }

  // --- Admins ---------------------------------------------------------------------------
  async function chargerAdmins() {
    try {
      const d = await api('admins');
      $('#liste-admins').replaceChildren(...(d.admins.length ? d.admins.map((j) => el('div', { class: 'carte element' },
        el('span', { class: 'joueur' }, tete(j), el('strong', { texte: j.nom }), roles(j)),
        el('span', { class: 'discret', texte: j.en_ligne ? 'En ligne · ' + nomServeur(j.en_ligne) : 'vu ' + depuis(j.vu) }),
        el('button', { class: 'bouton', texte: 'Retirer admin', onclick: async () => {
          if (!confirm('Retirer les droits d’admin à ' + j.nom + ' ?')) return;
          if (await actionJoueur(j.nom, 'deop')) chargerAdmins();
        } }))) : [el('p', { class: 'discret', texte: 'Aucun admin (op) pour l’instant.' })]));
      $('#grades').textContent = d.grades || '';
    } catch (e) { echec(e); }
  }
  $('#form-admin').addEventListener('submit', async (e) => {
    e.preventDefault();
    const joueur = e.target.joueur.value.trim();
    if (!confirm('Donner TOUS les droits (op) à ' + joueur + ' sur tous les serveurs ?')) return;
    if (await actionJoueur(joueur, 'op')) { e.target.reset(); chargerAdmins(); }
  });

  // --- Console --------------------------------------------------------------------------
  function fermerFlux() {
    if (etat.flux) { etat.flux.close(); etat.flux = null; }
  }
  function ajouterConsole(texte, classe) {
    const sortie = $('#sortie-console');
    const enBas = sortie.scrollHeight - sortie.scrollTop - sortie.clientHeight < 40;
    const ligne = el('div', { class: classe || classeLigne(texte), texte });
    sortie.append(ligne);
    while (sortie.childElementCount > 3000) sortie.firstChild.remove();
    if (enBas) sortie.scrollTop = sortie.scrollHeight;
  }
  const classeLigne = (t) => (/\b(ERROR|SEVERE|Exception)\b/.test(t) ? 'l-erreur' : /\bWARN/.test(t) ? 'l-avert' : '');

  async function ouvrirConsole() {
    await serveurs().catch(echec);
    const choix = $('#serveur-console');
    remplirChoix(choix, true);
    if (choix.dataset.voulu) { choix.value = choix.dataset.voulu; delete choix.dataset.voulu; }
    brancherConsole();
  }
  function brancherConsole() {
    fermerFlux();
    const nom = $('#serveur-console').value;
    if (!nom) return;
    $('#sortie-console').replaceChildren();
    const s = etat.serveurs.find((x) => x.nom === nom);
    $('#actions-console').replaceChildren(...(s ? [boutonsServeur(s, true)] : []));
    etat.flux = new EventSource('/api/console/' + encodeURIComponent(nom) + '/flux?lignes=400');
    etat.flux.onmessage = (e) => ajouterConsole(JSON.parse(e.data));
    etat.flux.onerror = () => { /* EventSource se reconnecte tout seul */ };
  }
  $('#serveur-console').addEventListener('change', brancherConsole);
  const historiqueCommandes = [];
  let curseur = 0;
  $('#form-console').addEventListener('submit', async (e) => {
    e.preventDefault();
    const champ = e.target.commande;
    const commande = champ.value.trim();
    if (!commande) return;
    historiqueCommandes.push(commande);
    curseur = historiqueCommandes.length;
    champ.value = '';
    ajouterConsole('> ' + commande, 'l-commande');
    try {
      const d = await api('console/' + encodeURIComponent($('#serveur-console').value), { methode: 'POST', json: { commande } });
      if (d.sortie) ajouterConsole(d.sortie, 'l-reponse');
    } catch (x) { ajouterConsole(x.message, 'l-erreur'); }
  });
  $('#form-console [name=commande]').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' && curseur > 0) { e.preventDefault(); e.target.value = historiqueCommandes[--curseur]; }
    if (e.key === 'ArrowDown') { e.preventDefault(); curseur = Math.min(historiqueCommandes.length, curseur + 1); e.target.value = historiqueCommandes[curseur] || ''; }
  });

  // --- Journaux -------------------------------------------------------------------------
  let journalBrut = '';
  async function chargerJournaux() {
    await serveurs().catch(echec);
    remplirChoix($('#serveur-journaux'), true);
    const nom = $('#serveur-journaux').value;
    if (!nom) return;
    try {
      const d = await api('journaux/' + encodeURIComponent(nom));
      $('#liste-journaux').replaceChildren(...(d.journaux.length ? d.journaux.map((f) => el('button', {
        class: 'element-fichier', onclick: (e) => {
          $$('#liste-journaux .actif').forEach((b) => b.classList.remove('actif'));
          e.currentTarget.classList.add('actif');
          lireJournal(nom, f.nom);
        },
      }, el('strong', { texte: f.nom }), el('span', { class: 'discret', texte: date(f.date) + ' · ' + octets(f.taille) }))) : [el('p', { class: 'discret', texte: 'Aucun journal.' })]));
    } catch (e) { echec(e); }
  }
  async function lireJournal(serveur, nom) {
    $('#texte-journal').textContent = 'Chargement…';
    try {
      journalBrut = await api('journaux/' + encodeURIComponent(serveur) + '/' + encodeURIComponent(nom));
      const lien = $('#telecharger-journal');
      lien.href = '/api/journaux/' + encodeURIComponent(serveur) + '/' + encodeURIComponent(nom) + '?telecharger=1';
      lien.hidden = false;
      filtrerJournal();
      const t = $('#texte-journal');
      t.scrollTop = t.scrollHeight;
    } catch (e) { echec(e); }
  }
  function filtrerJournal() {
    const q = $('#filtre-journal').value.trim().toLowerCase();
    const lignes = q ? journalBrut.split('\n').filter((l) => l.toLowerCase().includes(q)) : journalBrut.split('\n');
    $('#texte-journal').textContent = lignes.join('\n') || 'Aucune ligne.';
  }
  $('#filtre-journal').addEventListener('input', filtrerJournal);
  $('#serveur-journaux').addEventListener('change', () => { journalBrut = ''; $('#texte-journal').textContent = 'Choisis un journal à gauche.'; $('#telecharger-journal').hidden = true; chargerJournaux(); });

  // --- Plugins et datapacks -------------------------------------------------------------
  async function chargerFichiers() {
    await serveurs().catch(echec);
    remplirChoix($('#serveur-fichiers'), true);
    const nom = $('#serveur-fichiers').value;
    const genre = $('#genre-fichiers').value;
    $('#genre-fichiers option[value=datapacks]').disabled = nom === 'proxy';
    if (nom === 'proxy' && genre === 'datapacks') { $('#genre-fichiers').value = 'plugins'; return chargerFichiers(); }
    $('#aide-depot').textContent = genre === 'plugins'
      ? ' Fichiers .jar, pour ' + nomServeur(nom) + (nom === 'proxy' ? ' (plugins Velocity)' : ' (plugins Paper)') + '.'
      : ' Fichiers .zip, pour le monde de ' + nomServeur(nom) + '.';
    $('#envoi-fichiers').accept = genre === 'plugins' ? '.jar' : '.zip';
    if (!nom) return;
    try {
      const d = await api('fichiers/' + encodeURIComponent(nom) + '/' + genre);
      $('#liste-fichiers').replaceChildren(...(d.fichiers.length ? d.fichiers.map((f) => {
        const base = 'fichiers/' + encodeURIComponent(nom) + '/' + genre + '/' + encodeURIComponent(f.nom);
        const agir = async (action, methode = 'POST', question) => {
          if (question && !confirm(question)) return;
          try {
            await api(action ? base + '/' + action : base, { methode });
            $('#avis-redemarrage').hidden = false;
            chargerFichiers();
          } catch (e) { echec(e); }
        };
        return el('div', { class: 'carte element' + (f.actif ? '' : ' eteint') },
          el('span', {}, el('strong', { texte: f.nom.replace(/\.desactive$/, '') }), f.actif ? null : el('span', { class: 'badge', texte: 'désactivé' })),
          el('span', { class: 'discret', texte: octets(f.taille) + ' · ' + date(f.date) }),
          el('span', { class: 'actions-serveur' },
            f.actif
              ? el('button', { class: 'bouton', texte: 'Désactiver', onclick: () => agir('desactiver') })
              : el('button', { class: 'bouton', texte: 'Activer', onclick: () => agir('activer') }),
            el('button', { class: 'bouton danger', texte: 'Supprimer', onclick: () => agir('', 'DELETE', 'Supprimer ' + f.nom + ' ?') })));
      }) : [el('p', { class: 'discret', texte: 'Aucun fichier.' })]));
    } catch (e) { echec(e); }
  }
  ['#serveur-fichiers', '#genre-fichiers'].forEach((s) => $(s).addEventListener('change', () => { $('#avis-redemarrage').hidden = true; chargerFichiers(); }));

  // --- Mondes (Nether et End) -------------------------------------------------------------
  async function chargerMondes(enFond) {
    await serveurs().catch(echec);
    remplirChoix($('#serveur-mondes'), false);
    const nom = $('#serveur-mondes').value;
    if (!nom) return;
    if (enFond && etat.mondesOccupe) return;            // une action est en cours
    if (!enFond) $('#liste-mondes').replaceChildren(el('p', { class: 'discret', texte: 'Calcul des tailles…' }));
    try {
      const d = await api('mondes/' + encodeURIComponent(nom));
      const base = 'mondes/' + encodeURIComponent(nom) + '/';
      const agir = async (dim, action, corps) => {
        etat.mondesOccupe = true;
        note(action === 'reinitialiser' ? 'Réinitialisation en cours (environ une minute)…' : 'Redémarrage de ' + nomServeur(nom) + '…');
        try {
          await api(base + dim + '/' + action, { methode: 'POST', json: corps || {} });
          note('Fait');
        } catch (e) { echec(e); }
        etat.mondesOccupe = false;
        chargerMondes();
      };
      $('#liste-mondes').replaceChildren(...d.dimensions.map((m) => el('div', { class: 'carte element' + (m.active ? '' : ' eteint') },
        el('span', {}, el('strong', { texte: m.nom }), m.active ? el('span', { class: 'badge', texte: 'ouvert' }) : el('span', { class: 'badge', texte: 'bloqué' })),
        el('span', { class: 'discret', texte: m.existe ? octets(m.taille) : 'pas encore généré' }),
        m.garder_inventaire === null || m.garder_inventaire === undefined ? null
          : el('label', { class: 'discret', title: 'keepInventory : on garde son stuff et son XP en mourant dans ce monde' },
            el('input', { type: 'checkbox', checked: m.garder_inventaire, onchange: async (ev) => {
              const oui = ev.target.checked;
              try {
                await api(base + m.id + '/' + (oui ? 'garder-inventaire' : 'perdre-inventaire'), { methode: 'POST', json: {} });
                note('keepInventory ' + (oui ? 'activé' : 'désactivé') + ' : ' + m.nom + ' de ' + nomServeur(nom) + ' (tout de suite, sans redémarrage)');
              } catch (e) { ev.target.checked = !oui; echec(e); }
            } }), ' Garder l\'inventaire à la mort'),
        m.gerable ? el('span', { class: 'actions-serveur' },
          m.active
            ? el('button', { class: 'bouton', texte: 'Bloquer', onclick: () => confirm('Bloquer le ' + m.nom + ' de ' + nomServeur(nom) + ' ? Le serveur redémarre.') && agir(m.id, 'desactiver') })
            : el('button', { class: 'bouton principal', texte: 'Débloquer', onclick: () => confirm('Débloquer le ' + m.nom + ' de ' + nomServeur(nom) + ' ? Le serveur redémarre.') && agir(m.id, 'activer') }),
          el('button', { class: 'bouton danger', texte: 'Réinitialiser', onclick: () => {
            const c = prompt('Réinitialiser le ' + m.nom + ' de ' + nomServeur(nom) + ' : le serveur s\'arrête environ une minute et l\'ancien monde est mis de côté.' + (m.id === 'the_end' ? '\nLes homes situés dans le End sont supprimés.' : '') + '\nTape « ' + nom + ' » pour confirmer.');
            if (c === nom) agir(m.id, 'reinitialiser', { confirmation: c });
            else if (c !== null) note('Confirmation incorrecte : rien n\'a été fait', 'erreur');
          } })) : null)));
      $('#liste-retires').replaceChildren(...(d.retires.length ? d.retires.map((r) => el('div', { class: 'carte element' },
        el('strong', { texte: r.nom }),
        el('span', { class: 'discret', texte: octets(r.taille) + ' · ' + date(r.date) }),
        el('span', { class: 'actions-serveur' },
          el('button', { class: 'bouton danger', texte: 'Supprimer', onclick: async () => {
            if (!confirm('Supprimer définitivement ' + r.nom + ' ?')) return;
            try { await api(base + 'retires/' + encodeURIComponent(r.nom), { methode: 'DELETE' }); chargerMondes(); } catch (e) { echec(e); }
          } })))) : [el('p', { class: 'discret', texte: 'Aucun.' })]));
    } catch (e) { echec(e); }
  }
  $('#serveur-mondes').addEventListener('change', () => chargerMondes());

  async function envoyerFichiers(fichiers) {
    const nom = $('#serveur-fichiers').value;
    const genre = $('#genre-fichiers').value;
    for (const f of fichiers) {
      note('Envoi de ' + f.name + ' (' + octets(f.size) + ')…');
      try {
        await api('fichiers/' + encodeURIComponent(nom) + '/' + genre + '/' + encodeURIComponent(f.name), { methode: 'PUT', corps: f });
        note(f.name + ' ajouté');
        $('#avis-redemarrage').hidden = false;
      } catch (e) { echec(e); }
    }
    chargerFichiers();
  }
  const depot = $('#depot');
  $('#envoi-fichiers').addEventListener('change', (e) => { envoyerFichiers([...e.target.files]); e.target.value = ''; });
  ['dragenter', 'dragover'].forEach((t) => depot.addEventListener(t, (e) => { e.preventDefault(); depot.classList.add('survol'); }));
  ['dragleave', 'drop'].forEach((t) => depot.addEventListener(t, () => depot.classList.remove('survol')));
  depot.addEventListener('drop', (e) => { e.preventDefault(); envoyerFichiers([...e.dataTransfer.files]); });
  $('#redemarrer-fichiers').addEventListener('click', async () => {
    await actionServeur($('#serveur-fichiers').value, 'redemarrer');
    $('#avis-redemarrage').hidden = true;
  });

  // --- Économie -------------------------------------------------------------------------
  const eco = { d: null, lu: 0 };
  const dollars = (n) => Math.round(n).toLocaleString('fr-CA') + ' $';
  const prix = (n) => n.toLocaleString('fr-CA', { maximumFractionDigits: 2 }) + ' $';
  const court = (n) => (Math.abs(n) >= 1e6 ? (n / 1e6).toLocaleString('fr-CA', { maximumFractionDigits: 1 }) + ' M'
    : Math.abs(n) >= 1e4 ? (n / 1e3).toLocaleString('fr-CA', { maximumFractionDigits: 1 }) + ' k' : n.toLocaleString('fr-CA')) + ' $';
  const ITEMS = {
    DIAMOND: 'Diamant', EMERALD: 'Émeraude', GOLD_INGOT: "Lingot d'or", IRON_INGOT: 'Lingot de fer', COPPER_INGOT: 'Lingot de cuivre',
    COAL: 'Charbon', LAPIS_LAZULI: 'Lapis-lazuli', REDSTONE: 'Redstone', QUARTZ: 'Quartz', NETHERITE_SCRAP: 'Fragment de netherite',
    DIAMOND_BLOCK: 'Bloc de diamant', EMERALD_BLOCK: "Bloc d'émeraude", GOLD_BLOCK: "Bloc d'or", IRON_BLOCK: 'Bloc de fer',
    COPPER_BLOCK: 'Bloc de cuivre', COAL_BLOCK: 'Bloc de charbon', LAPIS_BLOCK: 'Bloc de lapis', REDSTONE_BLOCK: 'Bloc de redstone',
    SPONGE: 'Éponge', MOJANG_BANNER_PATTERN: 'Motif de bannière Mojang', PIGLIN_BANNER_PATTERN: 'Motif de bannière Piglin',
    CREEPER_BANNER_PATTERN: 'Motif de bannière Creeper', FLOW_BANNER_PATTERN: 'Motif de bannière Flux',
    GUSTER_BANNER_PATTERN: 'Motif de bannière Bourrasque', GLOBE_BANNER_PATTERN: 'Motif de bannière Globe',
  };
  const nomItem = (m) => ITEMS[m] || m.toLowerCase().replaceAll('_', ' ');
  // Dans les alertes du serveur, les items sont écrits avec leur nom technique (GOLD_INGOT).
  const avecNoms = (t) => t.replace(/\b[A-Z]{3,}(?:_[A-Z]+)*\b/g, nomItem);

  function svg(tag, attrs = {}, ...enfants) {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    e.append(...enfants);
    return e;
  }
  // Graduations rondes (1, 2 ou 5 × 10^n) qui couvrent [min, max], zéro compris.
  function graduations(min, max) {
    min = Math.min(0, min); max = Math.max(0, max);
    if (min === max) max = 100;
    const brut = (max - min) / 4, p = 10 ** Math.floor(Math.log10(brut));
    const pas = Math.max(1, [1, 2, 5, 10].map((k) => k * p).find((k) => k >= brut));
    const g = [];
    for (let v = Math.floor(min / pas); v <= Math.ceil(max / pas); v++) g.push(v * pas);
    return g;
  }
  // Cadre commun : axes, grille, infobulle. dessiner(x, y, s) trace les données ; trouver(px) donne le point survolé.
  function graphe(zone, { valeurs, titre, dessiner, abscisses, trouver }) {
    const L = Math.max(300, zone.clientWidth), H = 230, g = 68, d = 14, h = 12, b = 28;
    const grad = graduations(Math.min(...valeurs), Math.max(...valeurs));
    const bas = grad[0], haut = grad[grad.length - 1];
    const x = (f) => g + f * (L - g - d);
    const y = (v) => h + (haut - v) / (haut - bas) * (H - h - b);
    const s = svg('svg', { viewBox: `0 0 ${L} ${H}`, width: L, height: H, role: 'img', 'aria-label': titre, tabindex: 0 });
    for (const v of grad) {
      s.append(svg('line', { x1: g, x2: L - d, y1: y(v), y2: y(v), class: v === 0 ? 'axe' : 'grille' }));
      s.append(svg('text', { x: g - 8, y: y(v) + 4, 'text-anchor': 'end' }, court(v)));
    }
    for (const [f, texte, ancre] of abscisses(L)) s.append(svg('text', { x: x(f), y: H - 8, 'text-anchor': ancre || 'middle' }, texte));
    dessiner(s, x, y);
    const repere = svg('line', { y1: h, y2: H - b, class: 'repere', visibility: 'hidden' });
    const point = svg('circle', { r: 5, class: 'point', visibility: 'hidden' });
    s.append(repere, point);
    const bulle = el('div', { class: 'bulle', hidden: true });
    let courant = null;
    const montrer = (t) => {
      if (!t) return;
      courant = t.i;
      repere.setAttribute('x1', x(t.f)); repere.setAttribute('x2', x(t.f)); repere.setAttribute('visibility', 'visible');
      if (t.v !== undefined) { point.setAttribute('cx', x(t.f)); point.setAttribute('cy', y(t.v)); point.setAttribute('visibility', 'visible'); }
      bulle.replaceChildren(el('strong', { texte: t.valeur }), el('span', { class: 'discret', texte: t.quand }));
      bulle.hidden = false;
      bulle.style.left = Math.min(Math.max(0, x(t.f) - bulle.offsetWidth / 2), L - bulle.offsetWidth) + 'px';
    };
    const cacher = () => { bulle.hidden = true; courant = null; repere.setAttribute('visibility', 'hidden'); point.setAttribute('visibility', 'hidden'); };
    s.addEventListener('pointermove', (e) => montrer(trouver({ f: (e.clientX - s.getBoundingClientRect().left - g) / (L - g - d) })));
    s.addEventListener('pointerleave', cacher);
    s.addEventListener('blur', cacher);
    s.addEventListener('focus', () => montrer(trouver({ f: 1 })));
    s.addEventListener('keydown', (e) => {
      const pas = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (pas) { e.preventDefault(); montrer(trouver({ i: (courant ?? 0) + pas })); }
    });
    zone.replaceChildren(s, bulle);
  }

  function grapheTotal() {
    const tout = eco.d.argent.courbe, zone = $('#graphe-total');
    if (tout.length < 2) { zone.replaceChildren(el('p', { class: 'discret', texte: 'Personne n’a encore gagné d’argent.' })); return; }
    const fin = tout[tout.length - 1][0], jours = Number($('#periode-economie').value);
    const debut = jours ? Math.max(tout[0][0], fin - jours * 86400) : tout[0][0];
    const avant = tout.filter((p) => p[0] < debut).pop();
    const pts = [...(avant ? [[debut, avant[1]]] : []), ...tout.filter((p) => p[0] >= debut)];
    const etendue = Math.max(1, fin - debut);
    const f = (t) => (t - debut) / etendue;
    const jour = (t) => new Date(t * 1000).toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' });
    const heure = (t) => new Date(t * 1000).toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' });
    graphe(zone, {
      valeurs: pts.map((p) => p[1]), titre: 'Argent total des joueurs au fil du temps',
      abscisses: (L) => {
        const n = L < 500 ? 2 : 4;
        return Array.from({ length: n + 1 }, (_, i) => {
          const t = debut + etendue * i / n;
          return [i / n, etendue > 3 * 86400 ? jour(t) : jour(t) + ' ' + heure(t), i === 0 ? 'start' : i === n ? 'end' : 'middle'];
        });
      },
      dessiner: (s, x, y) => {
        const trace = pts.map((p, i) => (i ? 'L' : 'M') + x(f(p[0])).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join('');
        s.append(svg('path', { d: trace + `L${x(1)} ${y(0)}L${x(0)} ${y(0)}Z`, class: 'aire' }), svg('path', { d: trace, class: 'courbe' }));
      },
      trouver: (q) => {
        const i = q.i !== undefined ? Math.min(pts.length - 1, Math.max(0, q.i))
          : pts.reduce((m, p, k) => (Math.abs(f(p[0]) - q.f) < Math.abs(f(pts[m][0]) - q.f) ? k : m), 0);
        return { i, f: f(pts[i][0]), v: pts[i][1], valeur: dollars(pts[i][1]), quand: date(pts[i][0]) };
      },
    });
  }

  function grapheJours() {
    const zone = $('#graphe-jours');
    const j = eco.d.argent.jours.slice(zone.clientWidth < 500 ? -14 : -30), n = j.length;
    const jour = (t) => new Date(t + 'T12:00').toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' });
    graphe(zone, {
      valeurs: j.map((p) => p[1]), titre: 'Argent créé ou détruit chaque jour',
      abscisses: () => [0, Math.floor(n / 2), n - 1].map((i) => [(i + 0.5) / n, jour(j[i][0])]),
      dessiner: (s, x, y) => {
        const large = Math.min(24, x(1 / n) - x(0) - 2);
        j.forEach(([, v], i) => {
          if (!v) return;
          const g = x((i + 0.5) / n) - large / 2, d = g + large, z = y(0), b = y(v), sens = v > 0 ? 1 : -1;
          const r = Math.min(4, Math.abs(z - b), large / 2);
          s.append(svg('path', { class: v > 0 ? 'cree' : 'detruit',
            d: `M${g} ${z}V${b + sens * r}Q${g} ${b} ${g + r} ${b}H${d - r}Q${d} ${b} ${d} ${b + sens * r}V${z}Z` }));
        });
      },
      trouver: (q) => {
        const i = Math.min(n - 1, Math.max(0, q.i !== undefined ? q.i : Math.floor(q.f * n)));
        return { i, f: (i + 0.5) / n, valeur: (j[i][1] > 0 ? '+' : '') + dollars(j[i][1]), quand: jour(j[i][0]) };
      },
    });
  }

  function dessinerEconomie() {
    if (!eco.d || !eco.d.argent || $('#economie').hidden) return;
    grapheTotal();
    grapheJours();
  }

  async function chargerEconomie() {
    try {
      const d = eco.d = await api('economie');
      eco.lu = Date.now();
      const a = d.argent;
      $('#economie-absente').hidden = !!(a && d.prix);
      $('#economie-absente').textContent = !a && !d.prix
        ? 'Les claims, l’argent et la boutique ne sont pas encore installés sur le SMP. Cet onglet se remplit tout seul après leur déploiement.'
        : !a ? 'L’argent (OpenEco) n’est pas installé sur le SMP.' : 'La boutique (EconomyShopGUI) n’est pas installée sur le SMP.';
      $('#economie-argent').hidden = !a;
      $('#economie-prix').hidden = !d.prix && !d.alertes.length;
      $('#periode-economie').hidden = !a;
      const vide = (n) => [el('tr', {}, el('td', { colspan: n, class: 'discret', texte: 'Personne pour l’instant.' }))];
      if (a) {
        const auj = a.jours[a.jours.length - 1][1], sem = a.jours.slice(-7).reduce((n, j) => n + j[1], 0);
        const signe = (n) => (n > 0 ? '+' : '') + dollars(n);
        $('#tuiles-economie').replaceChildren(
          tuile('Argent total', dollars(a.total), 'dans les poches des joueurs'),
          tuile('Joueurs avec de l’argent', String(a.comptes), a.comptes ? 'en moyenne ' + dollars(a.total / a.comptes) : null),
          tuile('Aujourd’hui', signe(auj), 'créé moins dépensé'), tuile('7 derniers jours', signe(sem), 'créé moins dépensé'));
        $('#liste-riches').replaceChildren(...(a.riches.length ? a.riches.map(([n, s]) => el('tr', {}, el('td', { texte: n }),
          el('td', { class: 'nombre', texte: dollars(s) }), el('td', { class: 'nombre', texte: Math.round(100 * s / a.total) + ' %' }))) : vide(3)));
        $('#liste-gains').replaceChildren(...(a.gains_semaine.length ? a.gains_semaine.map(([n, s]) => el('tr', {}, el('td', { texte: n }),
          el('td', { class: 'nombre', texte: dollars(s) }))) : vide(2)));
      }
      $('#alertes-economie').replaceChildren(...(d.alertes.length ? d.alertes.map((x) => el('div', { class: 'carte alerte' },
        el('span', { class: 'badge ' + (x.niveau === 'grave' ? 'rouge' : 'or'), texte: x.niveau === 'grave' ? '✖ À corriger' : '⚠ Attention' }),
        el('div', {}, el('strong', { texte: avecNoms(x.titre) }), el('p', { class: 'discret', texte: avecNoms(x.detail) })))) : [el('p', { class: 'discret', texte: 'Rien à signaler.' })]));
      if (d.prix) {
        const ligne = ([m, p]) => el('tr', {}, el('td', { texte: nomItem(m) }), el('td', { class: 'nombre', texte: prix(p) }));
        $('#liste-ventes').replaceChildren(...d.prix.ventes.map(ligne));
        $('#liste-chers').replaceChildren(...d.prix.chers.map(ligne));
      }
      dessinerEconomie();
    } catch (e) { echec(e); }
  }
  $('#periode-economie').addEventListener('change', dessinerEconomie);
  let attenteTaille;
  window.addEventListener('resize', () => { clearTimeout(attenteTaille); attenteTaille = setTimeout(dessinerEconomie, 150); });

  // --- Historique -----------------------------------------------------------------------
  async function chargerHistorique() {
    try {
      const d = await api('historique');
      $('#liste-historique').replaceChildren(...(d.historique.length ? d.historique.map((h) => el('tr', {},
        el('td', { texte: date(h.date) }), el('td', {}, el('strong', { texte: h.compte })),
        el('td', { texte: h.action }), el('td', { class: 'code', texte: h.details }))) : [el('tr', {}, el('td', { colspan: 4, class: 'discret', texte: 'Rien pour l’instant.' }))]));
    } catch (e) { echec(e); }
  }

  // Le tableau de bord se rafraîchit tout seul.
  setInterval(() => {
    if (document.hidden || $('#app').hidden) return;
    if (etat.onglet === 'tableau') chargerTableau();
    if (etat.onglet === 'economie' && Date.now() - eco.lu > 60000) chargerEconomie();
    if (etat.onglet === 'mondes') chargerMondes(true);   // état réel : ouvert/bloqué, keepInventory
  }, 10000);

  // --- Démarrage ------------------------------------------------------------------------
  api('session').then((d) => demarrer(d.compte)).catch(() => afficherConnexion());
})();
