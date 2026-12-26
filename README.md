# Chrysasynth Free Tools V5.1

53 pages statiques : un hub et 52 outils. Aucun framework, aucune étape de compilation.

## Test local
1. Décompresser le ZIP dans un nouveau dossier (garder la V5 en sauvegarde).
2. Ouvrir le dossier `chrysasynth-free-tools-v5.1` dans VS Code.
3. Clic droit sur index.html, Open with Live Server. Alternative : `python -m http.server 8000` dans ce dossier puis http://localhost:8000.
Ne pas ouvrir via file:// : les modules JavaScript et le microphone nécessitent un serveur local. Les liens internes sont relatifs. Pour les deux outils microphone, utiliser localhost / 127.0.0.1 ou HTTPS, accepter la permission du navigateur.

## Changements V5.1
- Home Deep Petrol conservée : header glass sticky, illustration Blender, vert uniforme, recherche et filtres, cartes à quadrillage. Deux nouvelles cartes ajoutées (Voice Recorder, Guitar Tuner). 52 outils accessibles.
- Audio Joiner : sélection successive ou multiple, mini-waveforms, suppression, ordre, aperçu continu de l'audio assemblé, seek et export WAV explicite.
- Audio Crossfade : imports A et B indépendants, remplacement individuel, durée de chevauchement, choix linéaire / equal power, zone de chevauchement et poignée verte sur la waveform, lecture du mix complet et export WAV.
- Bass Booster : low shelf 0–24 dB, fréquence 40–400 Hz, gain de sortie, headroom automatique optionnel, courbe de réponse et A/B en direct.
- Audio Distortion : soft clip, hard clip, saturation, drive en dB, mix, output, courbe de transfert et A/B en direct.
- Reverb et autres outils V5 conservés, sans doublons ajoutés de Forge. Les 46 autres outils utilisent le moteur précédent.
- Voice Recorder : micro local, waveform en direct, chronomètre, pause/reprise, préécoute, export WAV et format natif, MP3 via FFmpeg à la demande. Le format natif dépend du navigateur. Le WAV est décodé depuis l'enregistrement natif, pas une capture PCM sans perte garantie.
- Guitar Tuner : YIN local, fréquence, cents, accordages Standard / Drop D / DADGAD / Open G, choix automatique ou manuel de la corde, A4 430–450 Hz.
- Canonical, descriptions, OG et favicon par page, 53 URL sitemap, quelques synonymes de recherche dans le hub, recommandations internes compactes. Toutes les URL techniques gardent `https://tools.chrysasynth.com/` comme domaine prévu. Modifier sitemap.xml, robots.txt et les balises canonical / og:url / og:image si le domaine final diffère.

## Analytics et Search Console
Par défaut, aucun suivi Google Analytics n'est activé, aucun ID n'a été fourni. Le dialogue de confidentialité est commun à toutes les pages. Pour activer GA4 ultérieurement, renseigner l'ID G-... dans `assets/analytics-config.js`, vérifier le consentement et adapter la politique de confidentialité à la configuration réelle avant publication. Le script Google ne se charge qu'après acceptation; le refus reste disponible. Tester le consentement et son retrait sur le domaine final. Search Console est à configurer séparément (validation de la propriété / sitemap); aucun code analytics n'est requis pour indexer les pages.

## Tests automatisés
Avec Node.js 22+ :
```
node tests/audio-core.test.mjs
node tests/arrangement-ui.test.mjs
node tests/legacy-engine.test.cjs
```
Tests des échantillons WAV, jointure mono/stéréo, ordre, crossfade, courbes de distortion, 16 fréquences/rates d'accordeur et silence, environnement DOM/audio simulé pour import successif, remplacement, lecture du buffer complet et export, ainsi que régressions des moteurs V5.
Validation statique des pages, liens, métas, identifiants, scripts et sitemap.

## Tests manuels indispensables
- Joiner : importer 3 fichiers séparément puis en sélection multiple, tester Play clip, Play timeline, seek, suppression, réordre et export.
- Crossfade : importer A puis B, remplacer B, régler une durée et la courbe, déplacer la poignée, écouter la transition et relire le WAV.
- Bass / Distortion : écouter pendant le réglage, basculer Original/Effect et comparer à l'export.
- Recorder : autoriser/refuser le micro, enregistrer, mettre en pause, reprendre, exporter WAV / MP3 / format natif, tester Safari et mobile.
- Tuner : jouer une seule corde à la fois, tester différents accordages, calibration et permission.
- Vérifier les convertisseurs FFmpeg, les formats, les pages mobiles, le consentement, les liens et les téléchargements sur l'hébergement final.
Aucun test end-to-end sur un navigateur réel ni sur un vrai microphone n'a pu être exécuté dans l'environnement de fabrication.

## Limites techniques
Les outils utilisent Web Audio/Canvas et exportent généralement WAV PCM ou PNG. Cinq outils V5 et le recorder MP3 chargent FFmpeg WASM depuis jsDelivr à la demande. Le premier chargement nécessite internet, peut être long et dépend de la compatibilité des workers/codecs. L'audio lui-même n'est pas envoyé. Les fichiers sources volumineux peuvent dépasser la mémoire du navigateur : Joiner limite à 50 clips, 100 Mo par fichier et environ 60 millions d'échantillons décodés cumulés; les autres outils ont des limites variables. Les taux de décodage peuvent différer des taux source. Les effets ont une sortie bornée à +/-1; pour éviter l'écrêtage, ajuster le gain. L'accordeur estime une note monophonique (pas de détection d'accords). Les algorithmes BPM et Key Finder restent approximatifs. Noise Gate ne sépare pas les sources. V5.1 ne contient pas de modèle IA de séparation ou transcription. Les droits et licences des dépendances restent à vérifier avant hébergement local de leurs fichiers. 
