# PROMPT POUR AI STUDIO — Source 4 : double lecteur (flux direct + lecteur intégré) sans publicité + sous-titres arabes forcés

> **Objectif :** remplacer l'ancienne Source 4 (Reelix) par une nouvelle **Source 4** construite sur **deux lecteurs** (Lecteur 1 / Lecteur 2), **sans publicité ni pop-up**, avec **sous-titres arabes forcés** superposés par l'application. Aucun nom de fournisseur ne doit apparaître dans l'interface (labels génériques uniquement : `Lecteur 1`, `Lecteur 2`).
>
> **Note :** le projet est un fichier HTML monolithique (`TV-BADR mobile.html`) ; appliquer les modifications directement dedans.
>
> **Nom de fichier :** ce document remplace l'ancien prompt Reelix (le nom du fichier est conservé pour l'historique).

---

## 1) Architecture retenue

### 1.1 Lecteur 1 — flux direct dans `<video>` + `hls.js` (optionnel)
- Résolveur : `https://cdn.hls.lol/content/movie/{tmdb}` ou `https://cdn.hls.lol/content/tv/{tmdb}/{s}/{e}` → JSON `{found, url, type:"hls", source:"manual", ...}` (CORS `*`).
- Le flux renvoyé pointe vers un CDN HLS (`totallyacdn.app`) qui **exige** une origine autorisée :
  - `Origin: http://localhost` (tout port) ✅
  - `Origin: https://*.vidora.ac` ✅
  - tout le reste (dont `file://`, `Origin: null`, `127.0.0.1`) ❌ → redirection YouTube / échec.
- Conséquence : **Lecteur 1 n'est disponible que si l'application est servie depuis `http://localhost`** (`s4DirectAllowed()`).
- **Lecteur 2 est le lecteur par défaut** (contenu complet). Le bouton `Lecteur 1` reste visible mais, en `file://`, affiche un message d'information (`Lecteur 1 indisponible en local — Lecteur 2 activé`) sans recharger ni casser la lecture en cours.
- Si le flux direct échoue (résolveur, HLS, délai), bascule automatique vers Lecteur 2 avec le message `Lecteur 1 indisponible — Lecteur 2 activé`.
- **Limite connue du résolveur public** : sans la signature `X-Az` du lecteur d'origine (challenge non porté), l'appel direct renvoie la source `manual` qui est un extrait de **64 s** (8 segments) pour tous les titres testés. Le flux complet existe côté lecteur d'origine (signé) mais n'est pas accessible via l'appel non signé. Lecteur 1 est donc conservé comme voie directe optionnelle (utile si le résolveur renvoie un flux complet), pas comme lecteur principal.
- `hls.js` est déjà embarqué dans l'application (utilisé par la Source 1).

### 1.2 Lecteur 2 — lecteur intégré sandboxé
- URL :
  - Film : `https://cinesrc.st/embed/movie/{tmdb}?autoplay=true&autonext=false&continueprompt=false&color=%23FFD700`
  - Série : `https://cinesrc.st/embed/tv/{tmdb}?s={s}&e={e}&autoplay=true&autonext=false&continueprompt=false&color=%23FFD700`
- `iframe` avec `sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"` (bloque pop-ups / redirections), `referrerpolicy="origin"`, `allowfullscreen`, `allow="… autoplay … fullscreen"`.
- Aucun script publicitaire chargé par l'application ; aucune fenêtre pop-up ouverte.

### 1.3 Sous-titres arabes forcés (les deux lecteurs)
- Source des sous-titres : OpenSubtitles via Stremio
  - Film : `https://opensubtitles-v3.strem.io/subtitles/movie/{imdb}.json`
  - Série : `https://opensubtitles-v3.strem.io/subtitles/series/{imdb}:{s}:{e}.json`
  - Filtrer `lang === "ara"` (ou `lang` commençant par `ar`), télécharger le SRT, décoder (UTF-8 / windows-1256 / ISO-8859-6 selon les octets), convertir en cues `{start, end, text}`, parser.
- Superposition : `.s4-caps` / `#s4Caps` / `#s4CapsText` ajoutée par-dessus `#frameWrap`, texte arabe `dir="rtl"`, fond sombre.
- Synchronisation :
  - Lecteur 1 : événement `timeupdate` de `#s4Video`.
  - Lecteur 2 : écoute `message` de `window` (origine `https://cinesrc.st` uniquement), événements `cinesrc:timeupdate` avec `{currentTime}`.
- Statut `#cjSubStatus` :
  - chargement : `Sous-titres : AR forcé (chargement…)`
  - prêt : `Sous-titres : AR forcé ✓`
  - aucun arabe : `Sous-titres : AR indisponibles`
  - message temporaire (4,5 s) : `Lecteur 1 indisponible en local — Lecteur 2 activé` / `Lecteur 1 indisponible — Lecteur 2 activé`, puis retour au statut réel.
- Le sélecteur de langue est masqué sur Source 4 ; changer sa valeur ne recharge pas Source 4 (arabe toujours forcé).
- Lien externe de sous-titres (`#arSubsLink`) masqué sur Source 4.

### 1.4 Pourquoi pas l'iframe de la page du fournisseur
- La page du fournisseur refuse tout `sandbox` (erreur « Sandboxed embeds are not supported ») et, sans sandbox, charge des scripts publicitaires / pop-under (`tn.margotenmity.com`, `justice.hls.lol`), affiche sa marque et ouvre des pop-ups (y compris via un clic à l'intérieur).
- Elle n'est donc pas utilisable pour une Source 4 sans publicité ; le Lecteur 1 contourne cela en lisant le flux HLS directement dans le `<video>` local.
- Aucun proxy CORS public fiable n'a été trouvé pour contourner la restriction d'origine du CDN depuis `file://`.

---

## 2) Modifications dans le fichier

### 2.1 HTML
- Source 4 button inchangé :
```html
<button type="button" class="source-btn" data-provider="p4" title="Source 4">Source 4</button>
```
- Choix des lecteurs (groupe séparé de `#serverBtns`, masqué pour les autres sources) :
```html
<div class="control-group" id="s4ServerBtns" style="display:none;">
  <span class="control-label">Lecteur</span>
  <button type="button" class="s4-btn" data-s4="v" title="Source 4 — Lecteur 1">Lecteur 1</button>
  <button type="button" class="s4-btn active" data-s4="c" title="Source 4 — Lecteur 2">Lecteur 2</button>
</div>
```
- Aucun nom de fournisseur dans le HTML visible ni dans les titres/labels.

### 2.2 CSS
```css
.s4-caps { /* overlay sous-titres arabes au-dessus du lecteur */ }
.s4-caps.on { display: flex; }
.s4-caps span { /* texte arabe RTL, fond sombre, lisible sur mobile */ }
.server-btn.active, .s4-btn.active { background: #2c2c38 !important; border-color: #464656 !important; }
```

### 2.3 JavaScript
- Constantes / état :
  - `S4_CONTENT_BASE = "https://cdn.hls.lol/content"`
  - `S4_EMBED_BASE = "https://cinesrc.st/embed"`
  - `S4_SUBS_BASE = "https://opensubtitles-v3.strem.io/subtitles"`
  - `s4Server` (par défaut `"c"` ; `"v"` seulement si l'utilisateur choisit Lecteur 1 et que `s4DirectAllowed()` est vrai), `s4SubState`, `s4NoticeText`, `s4NoticeTimer`, `s4Cues`, `s4Hls`, `s4Video`, `s4MsgHandler`, etc.
- Fonctions :
  - `s4DirectAllowed()` : `http(s):` + hôte `localhost` uniquement.
  - `buildSource4ContentUrl(opts)` : résolveur film/série.
  - `buildSource4EmbedUrl(opts)` : lecteur intégré (voir 1.2).
  - `setSource4Status`, `s4RenderSubsStatus`, `setSource4Notice` : statut et messages temporaires.
  - `ensureSource4Caps`, `showSource4Caps`, `updateSource4CapsAt`, `parseSource4Cues`, `pickSource4ArabicCandidates`, `fetchSource4ArabicCues` : charger/parser/synchroniser les sous-titres arabes.
  - `destroySource4Player()` : nettoie `hls.js`, `<video>`, listeners, timer, notices, overlay.
  - `mountSource4Direct(opts, token)` : résout le flux, crée `#s4Video`, lance `hls.js`, fallback auto vers lecteur 2 avec notice.
  - `mountSource4Embed(opts, token)` : crée l'iframe sandboxée + écoute `cinesrc:timeupdate`.
  - `mountSource4Player(opts, server)` : point d'entrée unique (choisit le lecteur, lance le chargement des sous-titres, applique le statut).
- `buildUrl` : branche `p4` → URL lecteur intégré si `s4Server === "c"` sinon URL résolveur.
- `syncPlayerButtons` : branche `p4` → `#serverBtns` masqué, `#s4ServerBtns` visible, `#subLangSelect` masqué avec `title`, `#cjSubStatus` visible (statut arabe), `#arSubsLink` masqué, anti-popup forcé actif, boutons `.s4-btn` reflétant `s4Server`.
- `openPlayer` : branche `p4` → `destroyCinejoyPlayer()` + `mountSource4Player(opts, s4Server)`.
- `closePlayer` : `destroySource4Player()`.
- Clic `.s4-btn` : si `v` et `!s4DirectAllowed()` → reste sur `c`, met à jour les boutons et affiche la notice (sans recharger) ; sinon change `s4Server` et relance `openPlayer` (avec `keepFs`).
- `subLangSelect.onchange` : ne recharge pas Source 4 ; `antiPopupBtn.onclick` : ne recharge pas Source 4 (déjà protégée).
- `syncFullscreenBtn` : rien de spécial pour Source 4 (pas de recadrage).

---

## 3) Contraintes à préserver

- Labels des sources : `Source 1`..`Source 4` ; aucun nom de fournisseur visible (UI, meta, status, titles).
- Source 1 : lecteur `<video>` + `hls.js` intégré, sous-titres AR/FR/EN/Off.
- Source 2 : frameXTV + `#serverBtns` visibles.
- Source 3 : CineSrc/Cobalt, URL `https://cinesrc.st/embed/movie/{id}?color=%23FFD700` / `…/tv/{id}?s={s}&e={e}&color=%23FFD700`, sandbox, statut `Sous-titres : menu CC du lecteur`.
- Catalogue Top 1000 films + Top 1000 séries, intro/landing, plein écran au clic, design sombre/ doré, interface française, overlay de téléchargement (MyCima arabe en premier + Magnet uniquement).
- 0 pop-up, 0 erreur console, 0 exception non interceptée.
- 0 référence à `1flow`, `Afterlight`, `Reelix`, `vidcore`, `nxsha` dans le fichier.
- Ne pas modifier `buildCineshineUrl` / `CINESHINE_PROVIDERS` (Source 3).

---

## 4) Critères d'acceptation

### Statique
1. `data-provider="p4"` avec libellé `Source 4` présent.
2. `#s4ServerBtns` avec deux boutons `Lecteur 1` (`data-s4="v"`) et `Lecteur 2` (`data-s4="c"`, actif par défaut).
3. Présence de `https://cdn.hls.lol/content`, `https://cinesrc.st/embed`, `https://opensubtitles-v3.strem.io/subtitles`.
4. Aucun `Afterlight`/`Reelix`/`vidcore`/`nxsha`/`1flow`, aucun `vidora` dans le code.
5. Sandbox lecteur intégré = `allow-scripts allow-same-origin allow-forms allow-presentation`, `referrerpolicy="origin"`.
6. `DL_PACK` = `{ar, imdb}` uniquement ; `CINESHINE_PROVIDERS` = une seule entrée CineSrc.

### Dynamique (Chrome, fichier local `file://`)
7. Ouvrir un film → Source 4 :
   - meta `Film · Source 4`, sources `Source 1..4`.
   - `#s4ServerBtns` visible (`flex`), labels `["Lecteur 1","Lecteur 2"]`, actif = `c`.
   - `#serverBtns` masqué, `#subLangSelect` masqué, `#arSubsLink` masqué, statut arabe visible.
   - iframe unique = URL lecteur intégré film, sandboxée, `referrerpolicy="origin"`, `allow` contient `autoplay` et `fullscreen`.
   - Aucun nom de fournisseur visible.
8. La vidéo démarre dans l'iframe sandboxée (`readyState >= 2`, `videoWidth > 0`, `currentTime` avance) ; 0 pop-up publicitaire.
9. Les cues arabes sont chargés (`s4Cues.length > 10`) et l'overlay `.s4-caps.on` affiche un texte arabe synchronisé (`cinesrc:timeupdate`).
10. Clic sur `Lecteur 1` en local : reste sur `c`, même iframe (pas de rechargement), `#s4Video` absent, notice `Lecteur 1 indisponible en local — Lecteur 2 activé` affichée puis statut `Sous-titres : AR forcé ✓` rétabli après ~4,5 s.
11. Changer la langue en `Off`/`fr` : pas de rechargement, Source 4 reste en arabe forcé.
12. Fermeture du lecteur : plus d'iframe, plus de vidéo, plus d'overlay Source 4.
13. Série S1E1 : URL lecteur intégré `…/tv/{id}?s=1&e=1&autoplay=true&autonext=false&continueprompt=false&color=%23FFD700`, cues arabes chargés, overlay synchronisé ; changement saison 2 → URL `s=2&e=1` + nouveaux cues.
14. Aucune requête publicitaire / marque depuis l'application (`vidora.ac`, `justice.hls.lol`, `galaksion`, `margotenmity`, `1flow`, etc.) ; aucune requête au résolveur en `file://` ; requêtes OpenSubtitles film + séries effectuées.
15. 0 exception non interceptée, 0 erreur console.

### Servi depuis `http://localhost`
16. `s4DirectAllowed()` vrai ; Lecteur 2 reste actif par défaut. Après clic sur `Lecteur 1` : le résolveur renvoie un flux HLS, `#s4Video` le lit via `hls.js`, les sous-titres arabes se synchronisent sur `timeupdate`.
17. En cas d'échec du flux direct : bascule automatique vers Lecteur 2 + notice `Lecteur 1 indisponible — Lecteur 2 activé`.

---

## 5) Limite connue (honnête)

- Depuis un fichier ouvert en `file://`, le CDN du flux direct refuse l'origine (`Origin: null`), donc **Lecteur 1 ne peut pas lire en local** ; l'application l'indique clairement et utilise **Lecteur 2** (lecteur intégré sandboxé + sous-titres arabes superposés, contenu complet). Lecteur 1 n'est accessible que si la page est servie depuis `http://localhost` (ex. `python -m http.server`).
- Même servi depuis `http://localhost`, l'appel non signé au résolveur renvoie actuellement un extrait de 64 s (`source:"manual"`). Le flux complet nécessite la signature `X-Az` du lecteur d'origine (protocole de challenge obfusqué non porté dans ce fichier). C'est pourquoi **Lecteur 2 reste le lecteur par défaut**.
- L'iframe non sandboxée de la page du fournisseur n'est pas utilisée (publicités, pop-ups, marque visible) et aucun proxy CORS public fiable n'a été retenu.
