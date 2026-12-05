# Al-Mushaf

Lecteur du Coran page par page (Mushaf de Médine), sans récitation, qui fonctionne entièrement hors ligne une fois installé.

- Mise en page fidèle au Mushaf de Médine (polices QCF V1 du Complexe du Roi Fahd, édition de 1405 H), 604 pages, glisser vers la droite pour la page suivante.
- Thèmes clair, sépia, sombre et automatique ; double page sur tablette en paysage et ordinateur.
- Toucher un verset : mot à mot en français, traduction du sens, tafsir.
- Tafsirs : Al-Mukhtasar (français), As-Saʿdî, Al-Muyassar (inclus) ; Ibn Kathîr, Al-Baghawî, At-Tabarî, Adwâ' al-Bayân (téléchargeables un par un).
- Recherche (2:255, page, sourate, texte arabe, traduction), marque-pages en couleur, versets favoris, khatma.

## Mise en ligne

Copier tout le dossier dans un dépôt GitHub et activer GitHub Pages (branche `main`, dossier racine). Ouvrir le site une fois connecté : l'appli propose d'enregistrer le Coran sur l'appareil (environ 70 Mo). Ensuite, tout se lit sans réseau.

Pour publier une nouvelle version de l'appli, augmenter le numéro `qa-shell-vN` dans `sw.js`. Si des fichiers de `data/` (traductions, tafsirs) changent, augmenter aussi le nombre dans `data/version.json` : les appareils les remplaceront tout seuls en arrière-plan.

## Sources

- Texte : polices du Complexe du Roi Fahd pour l'impression du Noble Coran (KFGQPC, QCF V1) ; mise en page d'après le jeu de données ouvert zonetecde/mushaf-layout.
- Mot à mot : Dr Usama Nonnenmacher, « La première traduction mot à mot du Saint Coran en langue française » (github.com/DrUsamaN/CoranMot) — utilisation autorisée dans tout projet islamique, sans modification, en citant la source.
- Traductions : Rachid Maach ; Muhammad Hamidullah révisée par le Centre Rowwad — QuranEnc.com (conditions : aucune modification, citer la source).
- Al-Mukhtasar fî Tafsîr al-Qur'ân al-Karîm, traduction française — QuranEnc.com.
- Tafsirs arabes : Quran.com / QUL, via github.com/spa5k/tafsir_api.
- Métadonnées (juz', hizb) : quran-meta (licence MIT).
