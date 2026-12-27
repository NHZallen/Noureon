// Centre d'aide, Conditions d'utilisation et Politique de confidentialité (français). Même structure que zh-TW.js : mêmes ids de sections, dans le même ordre, avec le même nombre de blocs.

export default {
  help: {
    title: 'Centre d’aide',
    updated: 'Dernière mise à jour : 27 décembre 2026 (à partir de Noureon 20.4.0)',
    intro: [
      'Noureon est une application web qui réunit les modèles d’IA de nombreux fournisseurs dans un seul espace de travail : discussion multi-modèles, Conseil des modèles, recherche approfondie, fichiers et présentations, génération d’images, extensions (compétences, outils en ligne de commande et connecteurs), mémoire et synchronisation cloud, le tout dans le navigateur, avec une installation possible comme application. Cette page explique comment fonctionne chaque fonction, où vont vos données et que faire en cas de problème.',
      'Si vous ne trouvez pas de réponse, écrivez à support@noureon.com (ce qu’il faut joindre est indiqué dans « Nous contacter et signaler un problème », à la fin). Les Conditions d’utilisation et la Politique de confidentialité sont des documents séparés ; lisez-les avant d’utiliser les fonctions cloud.'
    ],
    sections: [
      {
        id: 'start',
        h: '1. Premiers pas',
        blocks: [
          'Noureon ne fournit pas de crédit de modèle et ne revend pas l’usage des modèles : vous apportez une clé API de chaque fournisseur que vous voulez utiliser, et vous réglez directement le coût auprès du fournisseur. Le chemin le plus court :',
          [
            'Sur la page de connexion, saisissez un nom et un mot de passe pour créer un « compte local » : ses données restent dans ce navigateur. Vous pouvez aussi lier un e-mail ou un compte Google dans Réglages → Utilisateur pour utiliser un compte cloud et la synchronisation.',
            'Allez dans Réglages → Gestion des modèles, trouvez la gestion des clés API et saisissez une clé d’au moins un fournisseur : Google Gemini, OpenRouter (une clé ouvre tous les modèles qu’il relaie), NVIDIA (modèles gratuits) ou OpenCode Go (un abonnement dont la clé ouvre ses modèles). Ne configurez que ceux que vous utiliserez.',
            'De retour dans la discussion, choisissez un modèle à côté de la zone de message, écrivez un message et envoyez-le. Sans clé, la zone de message vous invite d’abord à en ajouter une dans les réglages.'
          ],
          'Par défaut, les clés restent dans votre navigateur et ne sont pas envoyées. Elles ne sont transmises, chiffrées et temporairement, au serveur de Noureon que si vous choisissez que les réponses soient produites par le serveur (voir « Exécution sur le serveur » et la Politique de confidentialité). N’envoyez jamais une clé, un mot de passe de synchronisation ou des données de récupération à personne, support compris.'
        ]
      },
      {
        id: 'accounts',
        h: '2. Comptes, connexion et récupération',
        blocks: [
          [
            'Compte local : créé sur la page de connexion avec un nom et un mot de passe ; ses données restent uniquement dans ce navigateur. Si vous effacez les données du navigateur ou changez de navigateur ou d’appareil, vous ne les verrez plus : exportez régulièrement une sauvegarde.',
            'Compte cloud : liez un e-mail (mot de passe d’au moins 8 caractères, à vérifier depuis votre boîte de réception) ou un compte Google ; vous pouvez lier les deux. Il faut un compte cloud pour la synchronisation, l’exécution sur le serveur, le stockage cloud des compétences et les identifiants sécurisés.',
            'L’inscription, la connexion et la récupération du mot de passe affichent un contrôle anti-robot Cloudflare Turnstile, qui écarte les abus automatisés.',
            'Sécurité et connexion (Réglages → Sécurité et connexion) : le mot de passe de connexion, le mot de passe de synchronisation, les clés d’accès, une application d’authentification, « Protéger les clés sur cet appareil » et les appareils connectés sont réunis sur cette page. Une clé d’accès permet de récupérer un mot de passe de synchronisation oublié et de déverrouiller vos clés au quotidien ; une application d’authentification demande six chiffres avant un changement important ; la liste des appareils connectés montre où vous êtes connecté et déconnecte un appareil, ou tous. Un changement important du mot de passe de synchronisation ou des clés d’accès vous demande de confirmer une fois (par les six chiffres quand une application d’authentification est en place, sinon par votre clé d’accès), puis plus rien pendant 10 minutes ; déconnecter un appareil ne demande pas de confirmation de plus, mais chaque déconnexion vous est signalée par courrier.'
          ],
          'Mot de passe de connexion oublié : choisissez « mot de passe oublié » sur l’écran de connexion ; un code à 8 chiffres est envoyé dans votre boîte, que vous saisissez pour définir un nouveau mot de passe. Mot de passe de synchronisation oublié : choisissez « mot de passe de synchronisation oublié » dans Réglages → Sécurité et connexion, puis récupérez avec une clé d’accès. Rien n’est envoyé par e-mail. Sans clé d’accès, il ne reste que repartir de zéro : les clés API enregistrées dans le cloud sont effacées et vous les saisissez de nouveau. Vous recevez aussi un e-mail quand un nouveau mode de connexion est ajouté (par exemple Google) ou que le mot de passe est changé ; si ce n’est pas vous, changez le mot de passe aussitôt et prévenez-nous.',
          'Pour supprimer un compte cloud et tout ce qu’il contient, écrivez à support@noureon.com depuis l’e-mail d’inscription ; nous traitons la demande selon les règles de conservation et de suppression de la Politique de confidentialité.'
        ]
      },
      {
        id: 'chat',
        h: '3. Discussion et organisation',
        blocks: [
          [
            'Choisir un modèle : le sélecteur à côté de la zone de message liste tous les modèles disponibles (actuellement 75 options de 18 fournisseurs), avec recherche et regroupement par fournisseur ; les modèles qui acceptent un niveau de réflexion affichent un curseur de réflexion. Sur téléphone, le modèle et son niveau forment un seul bouton : il fait monter un grand curseur, et le nom au-dessus du curseur ouvre la liste des modèles. Maintenez le bouton d’envoi pour envoyer avec un autre niveau de réflexion : glissez jusqu’à lui et relâchez (la conversation garde ce niveau) ; à côté de la colonne rien n’est choisi, fermez-la avec ✕ ou touchez un niveau pour envoyer.',
            'La zone de message : collez du texte, joignez des fichiers, prenez une photo, choisissez une compétence avec / et, avec @, une fonction (recherche, recherche approfondie…), un connecteur auquel vous êtes connecté ou un outil en ligne de commande. La zone peut s’agrandir en grande fenêtre. Appuyez sur le micro pour parler : ■ place vos paroles en texte dans la zone, ↑ les envoie, ✕ annule.',
            'Envoyer pendant qu’une réponse est en cours : avec du texte dans la zone de message, Envoyer fait ce que vous avez choisi dans Réglages → Accessibilité (guider par défaut). Guider confie votre message à la réponse en cours : il apparaît d’abord dans une bulle estompée, et le modèle le voit dès qu’il a fini d’utiliser un outil. La réponse est alors coupée à cet endroit : ce qu’elle a fait jusque-là (recherches, réflexion, étapes) devient un message de réponse à part, votre message le suit comme un message ordinaire (vous pouvez le modifier), et le modèle continue dans un nouveau message de réponse. Le message peut être accompagné d’images, de vidéos, d’autres fichiers ou d’une citation, autant que vous voulez ; le modèle les reçoit comme avec tout message. Pour une réponse qui n’utilise aucun outil ou qui est produite sur cet appareil, ou si les fichiers sont trop lourds au total, le message est envoyé immédiatement : la réponse est arrêtée (ce qui était écrit reste). La file d’attente envoie à la fin de la réponse, et envoyer maintenant arrête la réponse et envoie aussitôt. Avec une zone vide, le bouton est « Arrêter ». Un message guidé que le modèle n’a jamais eu l’occasion de voir est envoyé comme message suivant à la fin de la réponse.',
            'Graphiques et panneaux interactifs : en plus du texte, une réponse peut contenir des graphiques, des fiches et des panneaux que vous pouvez manipuler, par exemple pour partager une addition, comparer, préparer un voyage, faire un quiz ou essayer une simulation. Le modèle décide d’après votre question s’il en faut un et à quoi il ressemble ; vous pouvez aussi demander « un panneau que je peux régler ». Les nombres et options que vous réglez restent avec la conversation, y compris sur vos autres appareils, et quand vous poursuivez, le modèle sait ce que le panneau affiche. Si un panneau ne fonctionne pas, le modèle est prié une fois de le corriger ; si cela ne suffit pas, appuyez sur « Réessayer ». Si vous préférez surtout du texte, choisissez « Concis » dans Réglages → Personnalisation → Réponses visuelles.',
            'Photos dans les panneaux interactifs : avec une clé Tavily ou TinyFish, un panneau peut afficher des photos du web. Touchez une photo pour l’agrandir et passer à la suivante, y compris là où vous choisissez : la photo s’agrandit, le texte à côté sélectionne ; le nom du site, en haut, ouvre la page d’où elle vient, le bouton en haut à droite la télécharge, et le champ du bas permet de poser une question sur la photo dans la conversation en cours. Les photos sont examinées avant d’être affichées : par le modèle de jugement si sa clé est définie, sinon par le modèle de la réponse s’il voit les images ; si aucune ne convient, aucune n’est affichée. Les photos trouvées restent avec la conversation et ne sont pas recherchées de nouveau. Avec Tavily, chaque photo utilise une recherche de votre quota, 6 au plus par réponse ; avec TinyFish, 12 au plus. Sans clé, ou si rien n’est trouvé, il n’y a simplement pas de photo.',
            'Nouras : des assistants IA réutilisables, avec leur nom, leur description, leurs instructions et leur avatar. Choisissez des Nouras officiels dans la boutique, créez les vôtres, proposez un nouveau Noura ou partagez-en un par transfert d’appareil à appareil.',
            'Projets, archives et corbeille : les discussions peuvent aller dans des projets (couleur et icône personnalisables, et instructions que suit chaque discussion du projet, et sources : textes et fichiers (un fichier est conservé tel quel, dans votre navigateur et, si la synchronisation est activée, dans votre stockage cloud ; un fichier texte est conservé comme texte ; et les fichiers Google Drive que vous choisissez avec le sélecteur officiel de Google, que la page ne peut lire que pour les fichiers choisis), que chaque discussion du projet peut utiliser), être archivées ou déplacées dans la corbeille ; sélection et déplacement par lots ; la corbeille permet de restaurer ou de supprimer définitivement.',
            'Discussion temporaire : on l’utilise et on part ; aucune trace n’est gardée, et la réponse est produite sur votre appareil, jamais sur le serveur.',
            'Recherche dans l’historique : par mot-clé du titre, mot-clé du contenu ou en langage naturel ; une chronologie permet de sauter à un message dans une longue discussion.',
            'Tableau de bord personnel : nombre de discussions, de projets, modèle le plus utilisé, répartition de l’usage par modèle et répartition des messages dans le temps, calculés sur votre appareil.',
            'Fonctions intelligentes : dans les réglages, vous pouvez activer ou désactiver le « nom automatique des discussions » et la « recherche intelligente ».',
            'Partager une conversation : dans le menu d’une conversation, choisissez « Partager la conversation », puis « Lecture seule » ou « Peut continuer » (les personnes connectées avec un compte cloud peuvent la poursuivre avec leurs propres clés ; la conversation devient la leur à l’envoi du premier message), cochez « Afficher mon nom » si vous le souhaitez, et copiez le lien. Une personne non connectée la lit sur une page à part ; une personne connectée la voit dans sa propre application ; ouvrir votre propre lien vous ramène à la conversation. Le lien montre la conversation telle qu’elle était quand vous avez appuyé sur le bouton ; « Mettre le lien à jour » la refait à partir du contenu actuel et « Arrêter le partage » rend le lien inutilisable aussitôt. La mémoire, les instructions d’une Noura et vos clés ne sont jamais partagées. Au plus 30 partages peuvent être actifs en même temps, et ils demandent un compte cloud. Les conversations que vous partagez ne sont pas marquées dans la barre latérale ; une conversation poursuivie à partir du partage de quelqu’un d’autre porte une petite icône de lien avant son titre, pour toujours. Un partage signalé par plusieurs lecteurs est suspendu : « Éléments partagés » l’indique comme suspendu jusqu’à son examen, puis il est rétabli ou retiré. Les panneaux interactifs apparaissent tels que vous les avez réglés ; les lecteurs peuvent les manipuler pour eux-mêmes sans modifier votre conversation.',
            'Projets partagés : dans le menu d’un projet, choisissez « Partager le projet » pour inviter jusqu’à 100 personnes, par un lien (choisissez d’abord leur rôle : éditeur ou membre de discussion) ou par e-mail (une invitation envoyée depuis l’adresse officielle de Noureon, 20 par personne et par heure au plus, avec le nombre restant affiché). Chaque membre peut lire toutes les conversations du projet et en dériver une branche dans une conversation à lui (une branche copie la conversation jusqu’au message choisi et ne modifie jamais l’original) ; chaque conversation n’a qu’un seul auteur. Le propriétaire et les éditeurs écrivent les instructions et les sources du projet ; les membres de discussion les lisent. Partager un projet active la mémoire du projet, une seule liste pour tous les membres : les notes du projet sont conservées dans le compte du propriétaire ; le propriétaire et les éditeurs les écrivent (à la main et par l’apprentissage automatique de leurs réponses), les membres de discussion ne font que les lire ; dans un projet partagé, une réponse peut aussi consulter les conversations passées de tous ses membres. Le propriétaire peut renouveler le lien (les anciens cessent de fonctionner), retirer des membres ou supprimer le projet ; un membre peut partir et peut faire un projet à lui des conversations qu’il y a écrites. Dans un projet partagé, « Partager la conversation » copie un lien que seuls les membres peuvent ouvrir. Le propriétaire et les éditeurs peuvent aussi changer le nom, l’icône et la couleur du projet ; seul le propriétaire supprime le projet. Chaque conversation reste dans le compte de son auteur : le propriétaire peut sortir du projet la conversation d’un autre membre (elle retourne dans l’historique de son auteur) mais ne peut pas la supprimer. Quand un membre part, il choisit si le projet garde une copie de ce qu’il y a écrit (une copie pour le propriétaire, qui peut la supprimer) ; quand le propriétaire retire un membre, c’est lui qui choisit. Dans les deux cas, ce que la personne a écrit reste dans son propre historique, et les sources qu’elle a ajoutées restent dans le projet (en retirant un membre, le propriétaire peut aussi choisir de supprimer les fichiers que ce membre a ajoutés).',
            'Épingler : les Nouras, projets, discussions et espaces peuvent être épinglés (appui long sur téléphone, « ⋯ » sur ordinateur). Ce qui est épinglé est réuni en haut du menu de gauche, par catégorie. Faites glisser pour ordonner les catégories ou les éléments d’une même catégorie ; ce que vous désépinglez retrouve sa place d’origine.'
          ]
        ]
      },
      {
        id: 'council',
        h: '4. Conseil des modèles',
        blocks: [
          'Le Conseil des modèles fait donner à 2 à 5 modèles chacun son avis sur la même question, puis un synthétiseur de votre choix rédige une seule réponse.',
          [
            'Mode consensus : chaque membre répond indépendamment et le synthétiseur rassemble. Mode discussion : les membres répondent d’abord seuls, puis révisent après avoir lu les autres, et le synthétiseur écrit la conclusion.',
            'La réponse comporte un tableau « consensus et différences » : qui était d’accord, qui hésitait, et comment la question a été tranchée.',
            'Avec la recherche web, chaque membre cherche sur le web et ouvre des pages lui-même (Gemini avec la recherche de Google), avec les mêmes limites qu’une réponse ; il peut aussi charger vos compétences et, quand le conseil se tient sur le serveur, lire vos connecteurs avec les outils de lecture que vous avez mis sur « Autoriser ». Les membres ne font que lire : ils ne modifient rien. Les pages qu’ils trouvent partagent une seule numérotation, donc le [1] de la réponse est la même page pour tous. Les pièces jointes qu’un membre ne peut pas lire sont d’abord converties en paquet de texte par le modèle de « traduction de documents du conseil » choisi dans les réglages.',
            'Le synthétiseur rédige la réponse comme une réponse ordinaire : il peut créer des fichiers et exécuter Python (en mode Avancé), utiliser les outils en ligne de commande et les connecteurs qui modifient des choses, chacun demandé selon vos réglages. Il ne cherche pas à nouveau : il part de ce que les membres ont trouvé. Une présentation qu’il crée reçoit la vérification visuelle, faite avec le synthétiseur, comme pour une réponse.',
            'Pendant le conseil, une chronologie montre les étapes (réponses, discussion, réponse finale) avec leur durée, et ce que fait chaque membre ; touchez un membre pour voir ce qu’il a cherché et lu. Une fois fini, la réponse garde une ligne, « 3 membres ont débattu · 1m 20s », qui ouvre la chronologie.',
            'Un ensemble de membres peut être enregistré en groupe et réappliqué plus tard.',
            'Par défaut, le conseil se tient sur le serveur de Noureon et se termine même si vous fermez la page ; si vous choisissez de n’exécuter que sur votre appareil, il se tient dans le navigateur. Chaque appel à un modèle attend au plus 30 minutes ; un membre qui dépasse le délai est compté comme échoué et les autres continuent.'
          ]
        ]
      },
      {
        id: 'research',
        h: '5. Recherche approfondie',
        blocks: [
          'La recherche approfondie convient aux questions qui demandent beaucoup de recherches et un rapport avec ses sources. On la lance depuis le menu de la zone de message.',
          [
            'D’abord un plan : le modèle rédige un plan de recherche (jusqu’à 8 points) et un compte à rebours de 60 secondes démarre, pendant lequel vous pouvez modifier les points ; pendant que vous modifiez, il attend au plus 10 minutes. À la fin du compte à rebours, il démarre seul.',
            'Point par point : il cherche, lit des pages, recoupe et prend des notes pour chaque point. Une recherche utilise au plus environ 300 appels (recherches, pages ouvertes, consultations dans une page) et au plus 60 minutes de temps de recherche.',
            'Avancement visible : la carte montre en direct les points terminés, le pourcentage, le nombre de recherches et le temps écoulé, et vous pouvez ouvrir les sources et l’activité.',
            'Vous pouvez mettre en pause, arrêter, ou envoyer un message avec des consignes supplémentaires ; une pause dure au plus 2 heures ; la recherche entière au plus environ 2,5 heures.',
            'La recherche s’exécute sur le serveur de Noureon : fermez l’onglet ou verrouillez le téléphone, et le résultat est dans la discussion à votre retour. Après un redémarrage du serveur, elle reprend à son dernier point de contrôle.',
            'Le résultat est un rapport avec citations et graphiques : aperçu dans la discussion ou ouverture en plein écran (table des matières, cartes de citation, panneaux des sources et de l’activité), et export en PDF, Word ou Markdown ; le fichier est créé au moment de l’export.'
          ],
          'La recherche a besoin d’un service de recherche web : les modèles Gemini peuvent utiliser leur recherche intégrée ; pour les autres modèles, saisissez une clé Tavily ou TinyFish sous « Recherche web » dans les réglages. Un rapport peut contenir des informations fausses ou périmées ; vérifiez les faits importants dans les sources citées.'
        ]
      },
      {
        id: 'search',
        h: '6. Recherche web',
        blocks: [
          [
            'Les modèles Gemini peuvent utiliser leur recherche intégrée. Les modèles OpenRouter, NVIDIA et OpenCode Go utilisent le service Tavily ou TinyFish que vous choisissez : dans Réglages → Gestion des modèles → Recherche web, choisissez la source et saisissez la clé ; Tavily propose une profondeur de base ou avancée, et TinyFish sert aussi à lire les adresses que vous collez. La même clé sert à trouver les photos des panneaux interactifs.',
            'Avec la « recherche intelligente » activée, Noureon décide si un message doit d’abord chercher sur le web ; avec une clé OpenRouter ou Gemini, un petit modèle de jugement aide à décider (ce qu’il reçoit est dans la Politique de confidentialité), et s’il échoue ou tarde, l’application utilise ses propres listes de mots.',
            'Quand un modèle n’a pas de capacité d’outils, la recherche est d’abord faite par le serveur, qui donne les pages trouvées au modèle comme « paquet de recherche » ; vous pouvez aussi, dans les réglages, ne faire les recherches que sur votre appareil.',
            'Les sources citées dans une réponse sont numérotées, avec le nom du site et sa petite icône à côté.'
          ]
        ]
      },
      {
        id: 'attachments',
        h: '7. Pièces jointes et appareil photo',
        blocks: [
          [
            'Pièces jointes : images, documents, audio et vidéo. La lecture directe dépend du modèle et du fournisseur ; un document que le modèle ne peut pas lire peut d’abord être converti en texte détaillé par le « modèle de traduction de documents pour un seul modèle » des réglages, pour cette seule requête. Dans une réponse faite par le serveur, cette étape est réalisée sur le serveur : la clé de votre modèle de traduction est envoyée au serveur pour cette seule réponse et n’est pas conservée, et les pages dont l’adresse figure dans votre message y sont lues pour vous.',
            'Fichiers Word, PowerPoint et Excel : pour un modèle qui ne peut pas les lire, l’application lit le fichier (son texte, ses tableaux, ses graphiques et ses images) dans votre navigateur, ou sur le serveur lorsque c’est lui qui fait la réponse, de sorte que la lecture se termine même si vous fermez la page et l’envoie au modèle choisi, avec 10 images au plus par fichier ; le modèle de traduction ne sert que pour ce que cela ne peut pas faire. Dans une réponse faite par le serveur, un fichier Word ou PowerPoint peut aussi être converti en PDF dans le bac à sable du serveur (sans réseau) pour les modèles qui lisent mieux un PDF (pour l’instant, Claude Haiku 5.5, MiniMax M3, MiniMax M3.1 Flash, MiniMax M4, Qwen3.8 Max, Qwen3.8 Flash, Qwen4 Max, GLM-5.4, Muse Ember 1.1 et Hy4 Flash d’OpenCode Go). C’est le cas dès le message que vous envoyez, et les questions suivantes voient le même PDF. Ce PDF est conservé comme cache pour vos questions suivantes, ne fait pas partie de votre conversation et ne compte pas dans vos 500 Mo ; il est supprimé automatiquement avec l’original une fois la conversation supprimée définitivement (en deux jours environ), et dans tous les cas après 30 jours. Une discussion temporaire n’est jamais envoyée au serveur : rien n’en est conservé.',
            'Numéros et noms des pièces jointes : le modèle reçoit le numéro et le nom de fichier de chaque pièce jointe, par exemple « Image 2 of 3 in this message: beach.png » (numérotées dans le message, par type : images, vidéos, autres fichiers), pour que vous puissiez demander « qu’est-ce que la deuxième image ? » ou « que dit le contrat ? ». Le nom du fichier est envoyé au modèle avec la pièce jointe.',
            'Vidéos : un modèle qui regarde les vidéos reçoit la vidéo elle-même. Un modèle qui voit les images mais pas les vidéos en extrait lui-même des images : il décide du passage et du nombre, et vous pouvez aussi le préciser, par exemple « regarde de plus près » ou « regarde de 0:30 à 0:40 ». Avec un modèle qui ne voit ni les unes ni les autres, une vidéo ne peut pas être jointe. Un GIF est montré à tout modèle qui voit les images sous forme de ses images côte à côte : il sait ainsi comment il bouge et peut en regarder une partie de plus près. Quand un détail est trop petit, le modèle peut aussi agrandir une partie d’une image à partir de l’original ; pour une réponse produite par le serveur, cela se fait sur le serveur à partir du fichier de votre stockage cloud, et rien d’autre n’est conservé.',
            'Appareil photo : prenez une photo et joignez-la directement, aussi avec la caméra d’un ordinateur.',
            'Agrandir : touchez une image, un GIF ou une vidéo d’un message, ou une image créée par le modèle, pour l’agrandir, et passez d’une à l’autre dans le même message. En haut à droite, vous pouvez la partager et la télécharger ; dans le champ du bas, vous pouvez poser une question à son sujet ou, avec un modèle qui crée des images, dire ce qu’il faut changer.'
          ],
          'Une requête a une taille limite (le serveur accepte des requêtes jusqu’à 25 Mo) ; envoyez les très grosses pièces jointes en plusieurs fois.'
        ]
      },
      {
        id: 'files',
        h: '8. Fichiers et présentations',
        blocks: [
          'Demandez au modèle, dans la discussion, de créer des fichiers : présentations (PPTX), Word (DOCX), Excel (XLSX), PDF, et une dizaine d’autres formats comme CSV, calendriers et sous-titres.',
          [
            'Les fichiers apparaissent sous forme de cartes ; chacun peut être prévisualisé et téléchargé, et plusieurs peuvent être regroupés dans un ZIP.',
            'Il y a 20 designs de présentation et 9 styles de document au choix ; le modèle peut aussi suivre un style que vous décrivez.',
            'Contrôle visuel : une fois la présentation faite, chaque diapositive peut être dessinée en image pour qu’un modèle de votre choix revérifie la mise en page et la corrige si besoin ; activez ou désactivez le contrôle visuel automatique dans les réglages. Les images ne sont pas conservées. Quand un contrôle n’aboutit pas ou est arrêté, sa note dans la conversation a un bouton Réessayer pour contrôler à nouveau.',
            'Pages HTML : un fichier HTML créé par le modèle peut être prévisualisé en direct. Il s’exécute dans un cadre isolé (ses scripts et animations fonctionnent), mais ne peut atteindre ni vos discussions, ni vos clés, ni votre stockage ; comme toute page web, il peut charger des images ou des scripts d’autres sites, donc ne prévisualisez que des fichiers d’une source de confiance.',
            'Les fichiers sont créés dans votre navigateur (ou dans le bac à sable du serveur) ; avec un compte cloud, les fichiers créés sont enregistrés dans votre propre stockage cloud.'
          ]
        ]
      },
      {
        id: 'images',
        h: '9. Génération d’images',
        blocks: [
          [
            'Les modèles qui gèrent la génération d’images (actuellement 10 modèles d’image, dont GPT Image, FLUX et Nano Banana) peuvent dessiner dans la discussion, acceptent des images de référence, un format et une qualité, et permettent de continuer à retoucher ensuite.',
            'GPT Image 2.6 peut aussi faire un GIF animé (vous choisissez le nombre d’images et la durée d’une image, ou vous les écrivez simplement dans votre message ; à partir de mots seulement, pas d’une image) et un dessin SVG (dites « en SVG », avec ou sans image). Dans une conversation ordinaire, demander une image vectorielle à un modèle lui fait écrire le SVG et l’afficher comme une image.',
            'Les images peuvent être prévisualisées, téléchargées, réutilisées ou ouvertes dans le flux d’édition d’image.',
            'Par défaut, les images sont produites par le serveur et se terminent même si vous fermez la page ; si le serveur redémarre pendant un dessin, la requête peut être renvoyée au fournisseur, qui peut alors facturer deux fois. Si vous choisissez de n’exécuter que sur votre appareil, ou utilisez une discussion temporaire, ou n’êtes pas connecté, les images sont produites dans le navigateur.',
            'Un modèle de texte peut aussi dessiner de lui-même. Choisissez un modèle d’images dans « Modèles appelables » des réglages ; un modèle de texte qui lit les images et appelle des outils (marqué « Appelle des modèles » dans le menu des modèles) dessine alors à votre demande, à partir d’une requête qu’il écrit, et les images apparaissent dans sa propre réponse. Chaque image porte un petit numéro dans son coin, compté à partir de 1 dans chaque message, pour que vous puissiez dire « la deuxième image » ou « l’image 3 de tout à l’heure » ; le modèle retrouve lui-même les images précédentes, et quand il n’est pas sûr de celle que vous voulez, il vous le demande avec une petite carte (touchez la bonne, ou « Autres » si aucune ne convient). Il montre les images utilisées, avec « Pas ça » à côté de chacune. Dans Autorisations, « Génération d’images » décide si l’on vous demande avant chaque image ou si vous l’autorisez une fois pour toutes ; appuyer sur « Pas ça » pendant le dessin arrête cette image, mais le modèle d’images a peut-être déjà facturé. Cela ne fonctionne que dans les réponses faites par le serveur.'
          ]
        ]
      },
      {
        id: 'advanced',
        h: '10. Mode avancé (bac à sable Python)',
        blocks: [
          'Le mode avancé laisse le modèle écrire du Python pour traiter des données, tracer des graphiques et créer des fichiers. Il est utilisé automatiquement quand le modèle et l’appareil le permettent ; sinon (modèle sans appels d’outils, conseil, mode apprentissage) la réponse est faite en mode standard, sans rien à choisir. Le code s’exécute dans un bac à sable isolé :',
          [
            'Exécuté par le serveur : le code et les fichiers joints vont au serveur de bac à sable de Noureon et s’exécutent dans un conteneur à mémoire et CPU limités, sans réseau propre (il n’atteint un site qu’à travers le proxy de filtrage, qui vous demande l’accord pour chaque site non autorisé), supprimé à la fin de la réponse ; les fichiers créés sont enregistrés dans votre stockage cloud et listés dans la réponse.',
            'Exécuté dans le navigateur : le code s’exécute dans une page isolée (run.noureon.com) avec Pyodide, chargé depuis jsDelivr.',
            'Quand le bac à sable échoue, la connexion est retentée et, au besoin, le travail est rendu au navigateur.'
          ],
          'Le stockage cloud est limité à 500 Mo par utilisateur (pièces jointes et fichiers créés ensemble ; les réglages montrent l’usage) ; les fichiers que plus aucune discussion n’utilise (par exemple après la suppression d’une discussion) sont supprimés automatiquement après environ un jour.'
        ]
      },
      {
        id: 'extensions',
        h: '11. Extensions : compétences, outils en ligne de commande et connecteurs',
        blocks: [
          'La page Extensions (l’icône Extensions de la colonne d’icônes de gauche sur ordinateur, ou l’entrée Extensions du menu de gauche sur téléphone) comporte trois parties.',
          [
            'Compétences : une méthode de travail écrite (SKILL.md : nom, description, texte). Il y a 11 compétences officielles (dont la compétence officielle pour créer des compétences). Tapez / dans la zone de message et choisissez une compétence, et cette réponse la suivra ; le modèle peut aussi décider seul : il ne voit que le nom et une ligne de chaque compétence autorisée, et charge le texte complet quand il en a besoin (au plus 5 par réponse ; chaque compétence a un interrupteur « autoriser le modèle à l’utiliser seul »).',
            'Vos propres compétences : collez du texte ou importez un zip (SKILL.md avec notes, scripts et ressources ; 5 Mo et 60 fichiers au maximum ; vérifié dans le navigateur puis de nouveau sur le serveur, qui refusent programmes et installateurs, liens et chemins dangereux). Jusqu’à 50 compétences. Vous pouvez aussi demander au modèle de vous aider à en créer une ; le brouillon s’affiche sous forme de carte et n’est enregistré qu’après votre confirmation.',
            'Compétences avec scripts : un script ne s’exécute que si le modèle l’exécute explicitement, dans un conteneur de bac à sable isolé sur le serveur (le dossier de la compétence est en lecture seule et non exécutable, il n’atteint un site qu’à travers le proxy de filtrage, qui vous demande l’accord pour chaque site non autorisé) ; les discussions temporaires n’offrent pas de compétences avec scripts.',
            'Outils en ligne de commande : 8 outils officiels (par exemple Pandoc, FFmpeg, yt-dlp, csvkit), exécutés dans un conteneur isolé sur le serveur. Activez-les dans la page Extensions, puis choisissez-en un avec @, ou autorisez le modèle à les utiliser seul. Le programme d’un outil est téléchargé par l’hôte du bac à sable depuis sa publication officielle (GitHub) et vérifié par rapport à une empreinte fixe.',
            'Connexions aux sites et consentement : chaque fois qu’un outil ou le Python écrit par le modèle a besoin d’un site, la connexion passe par un proxy de filtrage du serveur, qui n’ouvre que les ports 80 et 443 et n’atteint jamais le serveur lui-même ni son réseau interne. Chaque site est traité selon vos règles dans Réglages → Autorisations : autoriser, demander ou refuser ; un site sans règle est demandé dans la discussion, et l’absence de réponse en 10 minutes vaut refus.',
            'Identifiants sécurisés : quand un outil a besoin d’une connexion (par exemple le cookie de connexion d’un compte), une fenêtre vous le demande et il est conservé chiffré sur le serveur ; vous pouvez le consulter, le remplacer ou le supprimer à tout moment dans Réglages → Autorisations. Le modèle ne voit jamais la valeur, et un identifiant dans la sortie d’une commande est masqué.',
            'Connecteurs : connectez-vous à votre propre compte sur un service et le modèle pourra lire ce qui vous y appartient et, si vous l’autorisez, le modifier (pour l’instant Google, Notion, Linear, Miro, Canva, Context7, Upstash, Vercel, GitHub, Supabase, Hugging Face, Pally et ether.fi). La connexion se fait sur la page du service lui-même ; Noureon ne voit jamais votre mot de passe, et la connexion est conservée chiffrée sur le serveur. Dans Extensions → Connecteurs, vous réglez chaque outil sur autoriser, demander à chaque fois ou refuser : les outils de lecture sont autorisés au départ, les outils d’écriture demandent. Un outil qui demande affiche dans la discussion une carte avec ses paramètres exacts et trois réponses (autoriser une fois, toujours autoriser, refuser) ; sans réponse en 10 minutes, c’est un refus. Quand le service le permet (Linear), vous pouvez choisir une connexion en lecture seule ; la page de connexion d’Upstash a son propre interrupteur de lecture seule, que vous décidez d’activer ou non ; Context7 ne fait que consulter de la documentation et n’a aucun outil qui modifie quoi que ce soit. Une réponse fait au plus 30 appels à des services. Les connecteurs ne servent que dans les réponses faites par le serveur, pas dans les discussions temporaires ; ce que le modèle lit sur un service va au fournisseur de modèle que vous avez choisi.',
            'Agent navigateur (sur invitation pour l’instant) : le modèle peut utiliser pour vous un vrai navigateur sur le serveur : ouvrir des pages, les lire, cliquer, saisir et télécharger. Une carte dans la conversation montre l’écran en direct, et vous pouvez reprendre la main puis la rendre à tout moment ; pendant que vous l’avez, le modèle attend et ne voit pas l’écran ; le navigateur se ferme après 30 minutes sans activité, avec un avertissement à 20 puis 10 minutes restantes. Si vous l’utilisez dans une autre conversation, le même navigateur y continue, ses anciens onglets fermés ; s’il sert encore dans la première, la question vous est posée. Utilisez un code d’invitation dans Paramètres → Agent navigateur. Un mot de passe que vous choisissez de garder est scellé dans un coffre que le modèle ne voit jamais (il peut seulement demander de remplir une connexion sur les sites pour lesquels elle a été enregistrée) ; un code ou un numéro de carte que vous saisissez n’est pas donné au modèle, et les données de carte vont directement au navigateur sans être conservées ; avant de payer, de supprimer ou de modifier quelque chose, le modèle vous demande. L’état de connexion du navigateur est conservé pour que vous restiez connecté ; au même endroit, vous pouvez choisir d’être déconnecté de ce que vous n’utilisez plus (après 1 mois, 3 mois, 6 mois ou 1 an), vous déconnecter d’un site ou tout supprimer. Un fichier que vous joignez n’est mis dans une page qu’après votre confirmation à chaque fois, et un fichier téléchargé par le navigateur est conservé dans vos fichiers.'
          ],
          'Quand un outil récupère du contenu de sites web, respectez les conditions et les règles de droit d’auteur de ces sites ; voir les Conditions d’utilisation.'
        ]
      },
      {
        id: 'server',
        h: '12. Exécution sur le serveur et fermeture de l’onglet',
        blocks: [
          'Une fois connecté à un compte cloud, les réponses sont produites par défaut sur le serveur de Noureon : fermer l’onglet ou verrouiller le téléphone ne les arrête pas, et le résultat est dans la discussion à votre retour. Cela couvre les réponses ordinaires, le Conseil des modèles, la recherche approfondie, la génération d’images, la recherche web, le mode avancé et le contrôle visuel.',
          [
            'Pour ne produire les réponses que sur votre appareil : Réglages → Confidentialité, choisissez « Cet appareil ».',
            'Les discussions temporaires, les utilisateurs non connectés et les réponses qui ont besoin du navigateur (appareil photo) sont toujours produits sur votre appareil.',
            'Une réponse peut durer 2 heures au plus ; 5 au plus en même temps ; 10 nouvelles au plus par minute.',
            'Pour la réponse, votre clé API est conservée chiffrée un court moment et supprimée à la fin de la réponse (au plus 2 h 15 pour une réponse ordinaire, 30 minutes pour une image, 3 heures pour une recherche approfondie) ; elle n’est jamais gardée longtemps ni écrite dans des journaux. Seules exceptions : les tâches programmées et les programmes d’arrière-plan des espaces (voir « Tâches programmées » et « Espaces » ci-dessous).',
            'Avec plusieurs onglets ouverts, la réponse s’affiche en direct dans tous ; une connexion perdue se rétablit seule.',
            'Tâches programmées : dites dans une discussion « Chaque matin à huit heures, cherche la météo et résume-la-moi » ou « Rappelle-moi de prendre mon médicament demain à dix-neuf heures », ou appuyez sur « + » dans Programmées, dans le menu de gauche. L’heure venue, le serveur s’en charge tout seul, même page fermée, et place le résultat dans la discussion où vous l’avez demandé (une nouvelle est créée si elle a été supprimée). Dans Programmées, vous pouvez changer le nom, le contenu, la fréquence, l’heure, le modèle et la réflexion, ou ouvrir une nouvelle discussion à chaque exécution ; vous pouvez aussi exécuter une tâche tout de suite, la mettre en pause, la partager ou la supprimer. Une tâche créée dans une discussion commence avec le modèle de celle-ci et le garde si la discussion est supprimée ; une tâche unique passe ensuite dans Terminées. Il faut un compte cloud et des réponses faites sur le serveur ; 200 tâches au plus par personne. Personne n’est là pendant l’exécution : les actions de connecteurs réglées sur « demander à chaque fois » sont donc faites sans demander, et celles réglées sur « refuser » ne le sont pas. Un e-mail ou une page lus peuvent contenir un texte destiné à tromper le modèle : précisez bien les limites d’une tâche qui envoie des e-mails ou modifie ou supprime des données. Les paiements et connexions de l’agent navigateur demandent toujours votre accord. Après 5 échecs de suite, la tâche est mise en pause ; la discussion indique ce qui n’a pas fonctionné.',
            'Espaces : donnez un sujet et le modèle crée une page entière qui fonctionne, par exemple « Fais un espace qui note chaque heure ma consommation OpenCode Go et la dessine en barres » ou « Classe les fichiers que j’ai envoyés en photos et documents, et laisse-moi en retrouver un avec une phrase ». Appuyez sur « Créer un espace » dans le menu de gauche, ou dites-le dans une discussion ; vous pouvez aussi joindre une image et demander au modèle de s’en inspirer. Une fois l’espace prêt, une carte apparaît dans la discussion : appuyez dessus pour l’ouvrir, continuez à parler pour le modifier, et dites-le si vous voulez revenir à une version précédente. Un espace peut lire des sites publics et utiliser ce qui est à vous dans Noureon : fichiers envoyés, espace cloud restant, discussions, projets, mémoire, tâches programmées, Nouras, compétences, réglages, liens partagés, modèle de chaque réponse, consommation et crédit chez vos fournisseurs, connecteurs ; il peut aussi chercher et interroger un modèle, avec vos propres clés. Vous dites à quelle fréquence le mettre à jour et le serveur s’en charge, même page fermée, au plus toutes les 5 minutes ; après 5 échecs de suite il s’arrête, et le modèle le répare si vous le dites dans la discussion. Sous « ⋯ » dans l’espace, vous pouvez partager, renommer, changer l’icône et supprimer. Si l’espace contient quelque chose à vous, cela n’accompagne le lien que si vous cochez votre accord ; les autres reçoivent une copie de cet instant et peuvent l’ajouter à leurs espaces. Il faut un compte cloud, des réponses exécutées sur le serveur et un modèle capable d’utiliser des outils ; chacun peut avoir 100 espaces, chaque espace retient jusqu’à 4 Mo, et les fichiers qui y sont placés comptent dans votre stockage.'
          ]
        ]
      },
      {
        id: 'memory',
        h: '13. Mémoire',
        blocks: [
          [
            'Notes : Noureon garde ce qui vaut la peine d’être retenu sur vous sous forme de courtes notes, un fait chacune (par exemple : L’utilisateur préfère les réponses courtes). Dans Réglages → Mémoire, vous pouvez les voir, les modifier, les mettre sur la première page, les marquer « ne pas évoquer », les supprimer, les exporter ou tout effacer. Une note supprimée n’est pas apprise de nouveau.',
            'Utilisation : les quelques notes que vous avez épinglées accompagnent chaque message ; les autres ne sont cherchées que si elles concernent votre demande, et vos discussions passées peuvent être cherchées de la même façon sur cet appareil. Sous une réponse, vous voyez « N notes de la mémoire utilisées » et pouvez indiquer qu’une note n’est pas pertinente ici.',
            'Apprentissage : pendant la discussion, le modèle peut enregistrer lui-même une note (la réponse affiche alors « Mémoire mise à jour » avec Annuler) ; pour un modèle qui ne le peut pas, un petit modèle lit ce que vous avez dit une fois la réponse écrite. Chaque note doit citer vos propres mots, et les secrets ne sont jamais gardés. Vous pouvez désactiver l’apprentissage, l’utilisation ou mettre en pause dans les réglages. Le rangement automatique (et le bouton Ranger maintenant) archive, fusionne et remplace des notes ; ses changements peuvent être annulés pendant 30 jours.',
            'Discussions passées : un index par mots-clés est construit dans votre navigateur à partir de vos discussions (aucun modèle, rien n’est envoyé). Le bouton « Construire la mémoire à partir des discussions passées » lit vos 30 discussions les plus récentes avec un petit modèle, seulement quand vous l’appuyez (la première fois que vous ouvrez la mémoire, il démarre aussi tout seul). La recherche par le sens est désactivée tant que vous n’avez pas accepté : activée, le texte de vos discussions passées et les images, vidéos, sons et documents que vous avez joints sont envoyés par groupes à Gemini Embedding 2 (directement, ou via OpenRouter), avec votre propre clé, pour créer des vecteurs. Les vecteurs restent dans ce navigateur ; avec un compte cloud, vous pouvez aussi activer « Synchroniser avec le compte cloud » : ils sont alors conservés là aussi, pour qu’un autre appareil et le serveur puissent les utiliser. Désactiver l’un ou l’autre supprime ce qu’il a conservé.',
            'Fichiers d\'un projet : le modèle d\'une réponse consulte lui-même les fichiers du projet (il les cherche, en lit un passage et, s\'il voit les images, regarde une image, des images d\'une vidéo (le modèle choisit où et combien ; elles sont réunies en une seule) ou une page d\'un PDF numérisé) ; les fichiers eux-mêmes ne partent pas avec votre message. Un enregistrement sonore ne peut qu\'être localisé : aucun modèle ne l\'écoute et aucune parole n\'est transcrite. Dans un Conseil de modèles, chaque membre fait de même, en lecture seule. Quand la recherche par le sens est activée, le texte des fichiers, leurs images, de courts extraits de leurs vidéos et enregistrements et les pages des PDF numérisés deviennent aussi des vecteurs ; la première fois qu\'une vidéo ou un enregistrement est découpé, votre navigateur télécharge le programme de découpe (ffmpeg, environ 30 Mo) depuis le site de Noureon.',
            'Parole en texte (désactivée par défaut) : dans Réglages → Gestion des Modèles, vous pouvez activer l’écriture de ce qui est dit dans les enregistrements et les vidéos que vous joignez, pour qu’un modèle qui ne peut pas écouter puisse le lire. Une fois activée, le son est transformé en texte par morceaux d’une minute (au plus les 60 premières minutes d’un fichier) et, quand c’est la page qui le fait, le texte, avec le temps de chaque morceau, est conservé avec le message et synchronisé avec votre conversation comme le reste. Dans un projet, c’est pareil : les enregistrements et les vidéos que vous y ajoutez sont écrits en texte en arrière-plan une fois l’option activée, et le texte est conservé avec la source et synchronisé avec le projet, pour que le modèle puisse le chercher et le lire et sache à quelle seconde d’une vidéo regarder. Vous choisissez comment : avec votre propre clé OpenRouter ou Gemini (Whisper large v3 ou un modèle Gemini), ou avec Whisper, qui n’a pas besoin de clé (dans ce navigateur, et sur le serveur de Noureon quand il fait la réponse). Avec Whisper, vous choisissez small (environ 250 Mo, plus précis) ou base (environ 80 Mo, plus rapide) ; les modèles téléchargés sont listés au même endroit et peuvent être supprimés. Avec Gemini, vous choisissez Gemini Transcribe 1 (par défaut, fait pour la transcription) ou Gemini Helium.',
            'Mémoire du projet : en créant un projet, vous pouvez choisir « Ce projet uniquement » (impossible à modifier ensuite). Un tel projet n’utilise que ses propres notes : il ne lit ni n’écrit votre mémoire générale, aucune autre conversation ne voit ses notes, et supprimer le projet les supprime. Dans Paramètres → Mémoire, ces notes portent le nom du projet.'
          ]
        ]
      },
      {
        id: 'data',
        h: '14. Données, synchronisation, export et suppression',
        blocks: [
          [
            'Local d’abord : discussions, projets, archives, réglages, Nouras, clés API, préférences d’apparence et index des discussions passées sont conservés par défaut dans votre navigateur. Effacer les données du navigateur peut les supprimer.',
            'Synchronisation cloud : dès que vous avez lié un e-mail ou un compte Google dans Réglages → Utilisateur, votre espace de travail se synchronise avec votre compte cloud, et la zone du mot de passe de synchronisation de Réglages → Sécurité et connexion propose « Synchroniser maintenant » et l’état de la synchronisation. Elle comprend les discussions et messages, projets, Nouras, notes de mémoire, métadonnées de synchronisation, marqueurs de suppression et les fichiers que vous importez ou créez. Pour synchroniser les clés API, vous devez d’abord créer un mot de passe de synchronisation (au moins 10 caractères) ; les clés et autres données sensibles sont chiffrées avec lui avant l’envoi.',
            'Gardez vous-même le mot de passe de synchronisation : une fois effacé, les données chiffrées existantes ne peuvent plus être déchiffrées. La récupération se fait par clé d’accès (Réglages → Sécurité et connexion) : la clé qui protège vos clés API est scellée sur votre appareil avec votre clé d’accès, donc seule la clé d’accès peut l’ouvrir. Noureon ne garde aucune copie du mot de passe de synchronisation que le service pourrait ouvrir.',
            'Export et import (Réglages → Gestion des données) : exportez en .json ou .zip (historique des discussions avec archives et projets, Nouras, réglages de l’application, notes de mémoire ; les clés API demandent un mot de passe de synchronisation pour être exportées en sécurité). La fenêtre liste les éléments du fichier, chacun avec une case à cocher : l’import ne remplace que ce que vous cochez, le reste demeure tel quel, vérifiez donc d’abord. Relisez un fichier exporté avant de le partager, surtout si vous avez choisi d’y inclure des données sensibles.',
            'Transfert d’appareil à appareil : dans les réglages, « Synchronisation entre appareils (P2P) », choisissez « Je veux envoyer » ou « Je veux recevoir », connectez-vous avec un code à 8 caractères ou en scannant un QR code, et les éléments choisis vont directement entre les deux appareils ; les Nouras peuvent aussi être partagés ainsi.',
            'Stockage : les pièces jointes cloud et fichiers créés ensemble sont limités à 500 Mo par utilisateur ; les images générées ne sont pas arrêtées par cette limite.',
            'Zone de danger : « Effacer tous les enregistrements et données » supprime définitivement tout dans ce navigateur et est irréversible. Quand vous êtes connecté et synchronisé, suppressions et restaurations sont aussi synchronisées vers le cloud.',
            'Éléments partagés (Paramètres → Gestion des données) : chaque lien que vous avez partagé, avec sa conversation, son autorisation et sa date, que vous pouvez révoquer ; pour une conversation supprimée, la trace reste (« Cette conversation a été supprimée ») et vous pouvez la retirer avec « Retirer la trace ». Mettre à la corbeille ou supprimer une conversation partagée rend tous ses liens inutilisables pour tout le monde (les conversations que d’autres ont déjà copiées ne sont pas touchées), et vous êtes prévenu avant.',
            'Partagés avec vous (page Projets) : les projets dont vous êtes membre, avec votre rôle dans chacun ; vous pouvez les ouvrir et les quitter depuis cette liste.'
          ]
        ]
      },
      {
        id: 'appearance',
        h: '15. Apparence, langue et installation',
        blocks: [
          [
            'Apparence : clair, sombre ou selon le système, avec une couleur d’accent ; la page d’accueil avant la connexion a aussi un bouton clair/sombre en haut à droite.',
            'Langue : l’interface existe en chinois traditionnel, anglais, français, russe et espagnol, à changer dans Réglages → Personnalisation ; la « langue de réponse par défaut de l’IA » fixe la langue de ses réponses sauf demande contraire dans une discussion.',
            'Accessibilité : Réglages → Accessibilité propose « Réduire les animations » (activé, presque aucune transition ni animation n’est jouée ; désactivé, le réglage de l’appareil pour réduire les animations est suivi) et le choix de ce que fait Envoyer pendant qu’une réponse est en cours.',
            'Installer comme application : Noureon est une application web progressive (PWA) ; utilisez « Ajouter à l’écran d’accueil » ou « Installer » dans votre navigateur. Hors ligne, seule l’application mise en cache fonctionne ; tout ce qui a besoin d’un modèle ou du cloud demande un réseau.',
            'Avis de mise à jour : à chaque nouvelle version, un avis peut s’afficher (désactivable dans les réglages) ; l’historique complet est sur noureon.com/updates.',
            'Raccourcis clavier (ordinateur) : Paramètres → Raccourcis clavier liste tous les raccourcis en trois groupes (Zone de message, Conversation, Navigation) et, à part, les touches qui ne peuvent pas être modifiées (Entrée envoie, Maj+Entrée fait un saut de ligne, Échap ferme). Chacun peut être désactivé ou modifié : cliquez sur ses touches à droite, puis appuyez sur la nouvelle combinaison ; Retour arrière l’efface et Échap annule ; si les touches sont déjà prises par un autre raccourci ou réservées par le navigateur (comme Ctrl+T), on vous dit pourquoi. Vos choix suivent votre compte sur vos autres appareils ; un téléphone ou un écran tactile n’a pas cet onglet.'
          ]
        ]
      },
      {
        id: 'troubleshooting',
        h: '16. Dépannage',
        blocks: [
          [
            'Pas de réponse après l’envoi : vérifiez que la clé du fournisseur de ce modèle est correcte et créditée, puis essayez un autre modèle. Gemini, OpenRouter, NVIDIA et OpenCode Go ont chacun leurs messages d’erreur et leurs règles de quota. Pour OpenCode Go, une erreur qui parle des réglages de confidentialité (région Global, ou points d’accès payants qui s’entraînent sur les données de requête) se corrige dans les réglages de confidentialité de votre espace de travail OpenCode ; l’utilisation suit les limites affichées dans la console OpenCode Go.',
            'Une réponse est lente ou s’arrête : les longues réponses, la recherche approfondie et le conseil demandent du temps ; quand le serveur s’en charge, vous pouvez partir et revenir. Le serveur autorise 5 réponses en même temps et 10 nouvelles par minute par personne.',
            'La synchronisation ne se met pas à jour : vérifiez que vous êtes connecté, que le mot de passe de synchronisation est déverrouillé (saisissez-le au besoin dans la zone de synchronisation cloud des réglages) et que le réseau fonctionne, puis appuyez sur « Synchroniser maintenant ». Les changements hors ligne se synchronisent au retour de la connexion.',
            'Mot de passe de synchronisation oublié : choisissez « mot de passe de synchronisation oublié » puis récupérez avec une clé d’accès (voir « Comptes, connexion et récupération ») ; sans clé d’accès, il ne reste que repartir de zéro. S’il a été effacé, les anciennes données chiffrées ne peuvent pas être déchiffrées.',
            'Des données ont disparu : vérifiez si vous avez changé de navigateur ou d’appareil ou effacé les données du navigateur ; les données d’un compte local n’existent que dans le navigateur où elles ont été créées. Cherchez dans la corbeille les discussions supprimées, ou importez une sauvegarde exportée plus tôt.',
            'Le mode avancé ou un outil en ligne de commande échoue : le bac à sable échoue parfois à cause de la connexion ou de limites de ressources, et Noureon réessaie seul ; s’il échoue encore, reformulez ou réduisez la taille des fichiers.',
            'Un panneau interactif n’a pas de photos : vérifiez qu’une clé est saisie dans Réglages → Gestion des modèles → Recherche web. Une photo introuvable, ou que son site a retirée depuis, n’est pas affichée.',
            'Un fichier ou une présentation semble incorrect : vérifiez-le dans l’aperçu ; demandez au modèle d’ajuster la mise en page, ou activez le contrôle visuel pour qu’un modèle le vérifie.',
            'La page se comporte bizarrement : rechargez-la et, au besoin, videz le cache de ce site avant de la recharger ; si cela persiste, signalez-le.'
          ]
        ]
      },
      {
        id: 'contact',
        h: '17. Nous contacter et signaler un problème',
        blocks: [
          [
            'E-mail : support@noureon.com, pour les questions de compte, connexion, synchronisation, courrier, données et usage.',
            'Merci d’indiquer : votre navigateur et votre appareil (par exemple iPhone Safari 18), le modèle ou le fournisseur utilisé, le moment, ce que vous avez fait, et une capture d’écran ou l’erreur de la console.',
            'N’envoyez jamais de clés API, de mots de passe de synchronisation, de données de récupération ni d’identifiants de connexion.',
            'Retours : le formulaire de retour des réglages n’est envoyé que si l’exploitant a configuré un point de réception ; les propositions de Noura vont aux développeurs de la même façon.',
            'Compte X officiel : @NoureonAi (https://x.com/NoureonAi).',
            'Code source et tickets : https://github.com/NHZallen/Noureon ; vous pouvez y signaler des problèmes ou faire des suggestions.'
          ]
        ]
      },
      {
        id: 'opensource',
        h: '18. Open source et logiciels tiers',
        blocks: [
          'Le code source de Noureon est public sur GitHub sous licence MIT ; vous pouvez le lire ligne à ligne ou l’héberger vous-même. Si vous l’hébergez, ne versez jamais de vraies clés de fournisseur, identifiants SMTP, clés de service Supabase ou autres secrets dans le dépôt ; utilisez des variables d’environnement.',
          'Noureon utilise beaucoup de logiciels tiers (par exemple Python et ses bibliothèques dans le bac à sable, les outils en ligne de commande et les bibliothèques de l’application), chacun sous sa propre licence ; la liste complète est accessible par le lien « Logiciels tiers et licences » de la page Extensions.'
        ]
      }
    ]
  },

  terms: {
    title: 'Conditions d’utilisation',
    updated: 'Dernière mise à jour : 27 décembre 2026 (à partir de Noureon 20.4.0)',
    intro: [
      'Bienvenue sur Noureon. Ces conditions fixent les droits et devoirs des deux parties quand vous utilisez le service Noureon sur noureon.com (« le service »). En utilisant le service, vous confirmez avoir lu et accepté ces conditions et la Politique de confidentialité ; si vous n’êtes pas d’accord, n’utilisez pas le service.',
      'Ces conditions sont proposées par l’équipe qui exploite Noureon (« nous »). Le code source de Noureon est publié séparément sous licence MIT ; ces conditions régissent le service que nous exploitons et ne changent pas les droits que cette licence open source vous donne.'
    ],
    sections: [
      {
        id: 'service',
        h: '1. Ce qu’est le service',
        blocks: [
          'Noureon est un espace de travail IA : avec vos propres clés API, vous utilisez les modèles de plusieurs fournisseurs dans une seule interface, et il offre le Conseil des modèles, la recherche approfondie, la recherche web, l’analyse de pièces jointes, la création de fichiers et de présentations, la génération d’images, le mode avancé (un bac à sable Python), des extensions (compétences, outils en ligne de commande et connecteurs), des Nouras, des projets et une recherche, la mémoire, l’import et l’export, le transfert d’appareil à appareil, l’installation en PWA, ainsi que la synchronisation cloud et l’exécution sur le serveur, facultatives.',
          'Un fait important : Noureon ne fournit ni ne revend l’accès à un modèle ni son usage. Les modèles sont fournis par les fournisseurs tiers d’IA et de recherche que vous choisissez, et vous réglez le coût directement avec eux.'
        ]
      },
      {
        id: 'accounts',
        h: '2. Comptes et responsabilité des données',
        blocks: [
          [
            'Vous pouvez n’utiliser qu’un compte local (ses données restent dans ce navigateur) ou lier un e-mail ou un compte Google pour utiliser un compte cloud. Fournissez des informations exactes et assumez ce qui se passe sous votre compte.',
            'Gardez vous-même en sécurité votre mot de passe de connexion, votre mot de passe de synchronisation, vos données de récupération et vos clés API. Une fois un mot de passe de synchronisation effacé ou perdu, les données chiffrées existantes peuvent ne plus être déchiffrables et nous ne pouvons pas les restaurer pour vous.',
            'Local d’abord signifie que votre appareil contrôle les données, et aussi que les sauvegardes sont votre responsabilité : effacer les données du navigateur ou changer d’appareil ou de navigateur peut faire disparaître les données locales ; exportez régulièrement une sauvegarde.',
            'Vous ne pouvez pas transférer votre compte à une autre personne ni créer des comptes en masse par automatisation.',
            'Un compte est destiné à une personne ; si vous l’utilisez pour une organisation, assurez-vous d’y être autorisé.'
          ]
        ]
      },
      {
        id: 'content',
        h: '3. Votre contenu et vos droits',
        blocks: [
          [
            'Les requêtes que vous saisissez, les fichiers que vous importez, les Nouras, compétences et souvenirs que vous créez et les résultats que vous obtenez vous appartiennent, ou appartiennent à leurs titulaires d’origine ; nous ne prétendons pas en être propriétaires.',
            'Vous nous autorisez à traiter ce contenu dans la mesure nécessaire pour fournir les fonctions que vous utilisez, par exemple l’enregistrer dans votre espace cloud, l’envoyer au fournisseur choisi, l’exécuter dans le bac à sable, créer des fichiers ou des résumés. Nous n’utilisons pas votre contenu à d’autres fins et ne vendons pas de données personnelles (voir la Politique de confidentialité).',
            'Vous devez vous assurer d’avoir le droit d’utiliser ce que vous importez ou nous demandez de traiter (y compris les œuvres d’autrui, les données personnelles et les informations confidentielles) et vous en assumez les conséquences.',
            'Les résultats de l’IA peuvent ressembler à ce que d’autres reçoivent ; nous ne promettons pas qu’un résultat soit original ni qu’il ne porte pas atteinte aux droits de tiers.',
            'Les photos des panneaux interactifs viennent de sites publics et appartiennent à leurs titulaires. Chaque photo renvoie à sa source ; avant d’utiliser une photo ailleurs, vérifiez les conditions de ce site.',
            'Lorsque vous partagez une conversation par un lien, vous décidez à qui le donner et vous êtes responsable de ce qu’il montre ; toute personne qui a le lien peut la lire, et Noureon ne vérifie pas ce qui est partagé. Ne partagez que ce que vous avez le droit de partager et que vous acceptez de rendre public.',
            'Lorsque vous partagez un projet, vous décidez qui le rejoint et avec quel rôle, et vous êtes responsable des instructions, sources, notes de mémoire et conversations que ses membres peuvent lire. Chaque membre d’un projet partagé peut lire toutes ses conversations, ses fichiers et ses notes de mémoire : ne partagez que ce que vous acceptez de leur montrer ; ce qu’une personne a déjà copié (par exemple une branche) reste chez elle après son départ ou son retrait. Retirez un membre ou renouvelez le lien lorsque quelqu’un ne doit plus avoir accès. Si vous retirez un membre, vous pouvez garder une copie des conversations qu’il a écrites dans le projet ; vous en êtes responsable comme du reste du contenu du projet. Un membre retiré ne peut pas refuser cette copie, mais il garde ses propres conversations.'
          ]
        ]
      },
      {
        id: 'ai',
        h: '4. Limites des réponses de l’IA',
        blocks: [
          [
            'Les réponses de l’IA, rapports de recherche approfondie, conclusions du conseil, panneaux interactifs (y compris leurs calculs), fichiers, images et codes générés peuvent être faux, incomplets, périmés, biaisés ou inadaptés à un usage. Les sources citées peuvent aussi être mal comprises ou ne plus exister.',
            'Ne les prenez pas pour seule base de décisions médicales, juridiques, financières, de sécurité, de santé mentale ou d’autres décisions à haut risque ; faites confirmer les points importants par un professionnel qualifié. Les Nouras liés à la santé mentale de Noureon ne sont pas des professionnels humains et ne font pas de diagnostic ; en cas d’urgence, contactez les services d’urgence locaux.',
            'L’accord de plusieurs modèles ne rend rien correct, et les contrôles automatiques comme le contrôle visuel ne garantissent pas l’absence d’erreurs. Vérifiez vous-même chaque résultat, surtout avant de le publier, le remettre ou l’exécuter.',
            'Vous décidez d’utiliser ou non un résultat de l’IA et vous êtes responsable de ce qui en découle.'
          ]
        ]
      },
      {
        id: 'providers',
        h: '5. Fournisseurs, clés et coûts',
        blocks: [
          [
            'Utiliser le service suppose que vous obteniez des clés API auprès de fournisseurs tiers (par exemple Google Gemini, OpenRouter, NVIDIA, OpenCode Go, Tavily, TinyFish) et respectiez les conditions d’utilisation, politiques d’usage et politiques de confidentialité de chacun. Ce que vous envoyez est traité selon leurs règles, que nous ne contrôlons pas ; nous ne sommes pas responsables de la qualité, de la disponibilité, des politiques de contenu ni des changements de prix de leurs services.',
            'Tous les coûts de modèles et de recherche vous sont facturés par les fournisseurs. Surveillez vous-même votre crédit et votre facturation, et nous vous conseillons de fixer une limite d’usage chez le fournisseur.',
            'Quand le serveur produit une réponse, votre clé est conservée chiffrée un court moment et utilisée pour appeler le fournisseur en votre nom afin de terminer cette réponse (voir la Politique de confidentialité pour la durée). Si le serveur redémarre pendant une image ou la synthèse d’un conseil, une requête peut être renvoyée et le fournisseur peut facturer deux fois ; nous ne remboursons pas ces coûts.',
            'Les images qu’un modèle de texte dessine pour vous sont facturées à votre clé par le fournisseur du modèle d’images, et une réponse peut en demander plusieurs. Arrêter une image avec « Pas ça » ne rembourse pas ce qui a déjà été dépensé, et si vous autorisez « Génération d’images » une fois pour toutes, le modèle dessine sans demander d’abord.',
            'Le service peut aussi utiliser d’autres infrastructures tierces, par exemple Supabase (comptes et stockage de base de données), Cloudflare (contrôles anti-robot), GitHub (programmes et icônes des outils en ligne de commande) et Vercel (hébergement web).'
          ]
        ]
      },
      {
        id: 'server',
        h: '6. Exécution sur le serveur et bac à sable',
        blocks: [
          [
            'Les réponses sont produites par le serveur par défaut afin de continuer après la fermeture de la page. Vous pouvez à tout moment passer à une production sur votre seul appareil dans Réglages → Confidentialité.',
            'Le serveur et le bac à sable ont des limites, pour garder le service stable : une réponse dure 2 heures au plus, 5 à la fois par personne, 10 nouvelles par minute, des requêtes jusqu’à 25 Mo, une recherche approfondie jusqu’à environ 2,5 heures, un appel de modèle jusqu’à 30 minutes, et un stockage cloud jusqu’à 500 Mo par personne. Les limites peuvent changer selon l’état du service.',
            'Nous ne promettons pas que chaque exécution réussira ni se terminera dans un délai donné. Le serveur peut redémarrer et un fournisseur peut échouer ; le système essaie de réessayer ou de reprendre à un point de contrôle, mais l’échec reste possible.',
            'Le code du bac à sable s’exécute dans un conteneur isolé sans réseau propre, qui n’atteint un site qu’à travers le proxy de filtrage du serveur, avec votre autorisation, et qui est supprimé à la fin de la réponse. Vous ne devez pas tenter de sortir du bac à sable, d’atteindre d’autres utilisateurs ou le réseau interne, ni l’utiliser pour consommer des ressources de calcul excessives.'
          ]
        ]
      },
      {
        id: 'extensions',
        h: '7. Compétences, outils en ligne de commande, connecteurs et code',
        blocks: [
          [
            'Les compétences que vous ajoutez vous-même (y compris les notes et scripts d’un zip) relèvent de votre responsabilité. Assurez-vous d’avoir le droit d’en utiliser le contenu et qu’elles ne contiennent aucun code malveillant. Un script ne s’exécute que si le modèle l’exécute explicitement, dans le bac à sable.',
            'Les outils en ligne de commande utilisent les connexions et identifiants que vous fournissez. Vous êtes responsable du respect des conditions d’utilisation, des règles robots et des règles de droit d’auteur des sites auxquels ils se connectent, et de ne télécharger, lire ou publier que ce que vous avez le droit d’utiliser.',
            'Les connexions aux sites sont traitées selon les règles que vous fixez (autoriser, demander, refuser). Vous êtes responsable des connexions que vous autorisez ou confirmez.',
            'N’utilisez pas les outils ou compétences pour des actes illégaux, pour contourner des accès payants ou des contrôles d’accès, pour porter atteinte à la vie privée d’autrui, envoyer du spam, attaquer d’autres systèmes ou collecter en masse contre les règles d’un site.',
            'Les outils en ligne de commande et les logiciels du bac à sable sont des logiciels tiers, chacun avec sa licence et son exclusion de garantie ; nous les obtenons depuis la publication officielle et vérifions l’empreinte, mais nous ne promettons pas qu’ils soient exempts de défauts ou de failles.',
            'N’utilisez que vos propres comptes pour les identifiants sécurisés que vous enregistrez (par exemple des cookies de connexion) ; vous pouvez les consulter, les remplacer ou les supprimer à tout moment.',
            'Les connecteurs agissent sur vos propres comptes dans d’autres services (pour l’instant Google, Notion, Linear, Miro, Canva, Context7, Upstash, Vercel, GitHub, Supabase, Hugging Face, Pally et ether.fi). Ce qu’ils peuvent faire dépend de ce que vous autorisez dans les réglages des outils et de ce que la connexion au service permet ; vous êtes responsable de ce que vous autorisez ou confirmez, y compris les modifications et suppressions faites dans ces services, et du respect de leurs conditions d’utilisation. Ce qu’un service renvoie échappe à notre contrôle et le modèle peut se tromper ou être induit en erreur par ce contenu : examinez un outil qui modifie ou supprime des données avant de l’autoriser.',
            'L’agent navigateur agit sur des sites web avec les comptes et connexions que vous lui donnez. Vous êtes responsable de ce qu’il y fait pour vous : ne l’utilisez que là où vous y êtes autorisé, respectez les conditions de ces sites et vérifiez ce qu’il vous demande de confirmer. Il est proposé sur invitation, et une invitation utilisée à mauvais escient peut être retirée.',
            'Les tâches programmées s’exécutent seules aux heures que vous fixez, avec vos clés, vos comptes et vos connecteurs, sans vous redemander. Vous êtes responsable de ce qu’elles font (y compris l’envoi d’e-mails et la modification ou la suppression de données) et des frais de fournisseur qu’elles entraînent ; rédigez-les clairement, et mettez en pause ou supprimez celles dont vous n’avez plus besoin. Une exécution peut être retardée, échouer ou être sautée si un service est indisponible : ne comptez pas dessus pour la sécurité, la santé ou ce qui doit arriver à l’heure.',
            'Une page web peut tenter de diriger le modèle (injection de prompt). Nous réduisons le risque (le modèle ne peut pas lire vos mots de passe ni exécuter ses propres scripts, il vous demande avant de payer, de supprimer ou de modifier un compte, et une connexion n’est remplie que sur le site pour lequel elle a été enregistrée), mais nous ne pouvons pas promettre qu’il ne suivra jamais les instructions d’une page. Ne lui donnez pas de connexions dont l’abus aurait de graves conséquences, et surveillez l’écran quand c’est important.'
          ]
        ]
      },
      {
        id: 'acceptable',
        h: '8. Comportements interdits',
        blocks: [
          'En utilisant le service, vous ne devez pas :',
          [
            'enfreindre la loi, ou demander des résultats qui aident à l’enfreindre.',
            'porter atteinte à la propriété intellectuelle, à la vie privée, à la réputation ou à d’autres droits de quiconque, ni traiter sans consentement les données personnelles d’autrui.',
            'créer ou diffuser des logiciels malveillants, des fraudes, de l’hameçonnage, du harcèlement, de la haine, des menaces de violence, ou des contenus sexuels impliquant des enfants.',
            'utiliser le service pour nuire à autrui ou pour créer de fausses identités ou informations qui trompent.',
            'attaquer, sonder ou perturber le service, ses serveurs, son système de comptes ou le bac à sable, ni tenter de contourner les limites de débit, la vérification et les mesures de sécurité.',
            'accéder au service par automatisation au-delà d’un usage normal, ni consommer des ressources au détriment des autres utilisateurs.',
            'enfreindre les conditions et politiques d’usage des fournisseurs tiers que vous utilisez.',
            'utiliser le partage pour diffuser des contenus illégaux, des contenus qui portent atteinte aux droits d’autrui, des données personnelles d’autres personnes, ou des contenus des types ci-dessus. Quand nous recevons un signalement ou en avons connaissance, nous pouvons désactiver et supprimer le lien ; un lien signalé par trois lecteurs différents est suspendu jusqu’à notre examen.',
            'utiliser l’agent navigateur comme tremplin anonyme pour scanner, attaquer ou inonder d’autres sites, envoyer du spam ou collecter des données en masse.'
          ],
          'Si vous le faites, nous pouvons limiter ou suspendre votre accès, retirer les contenus concernés et, si nécessaire, coopérer aux enquêtes comme la loi l’exige.'
        ]
      },
      {
        id: 'ip',
        h: '9. Propriété intellectuelle et open source',
        blocks: [
          [
            'Le code source de Noureon est publié sous licence MIT ; voir LICENSE sur GitHub. Vous pouvez utiliser, modifier et distribuer le code selon cette licence.',
            'Les logiciels tiers utilisés par Noureon relèvent de leurs propres licences ; la liste est sur la page Extensions.',
            'N’utilisez pas le nom et le logo de Noureon pour laisser entendre que votre produit ou service est fourni, approuvé ou validé par nous.'
          ]
        ]
      },
      {
        id: 'privacy',
        h: '10. Confidentialité',
        blocks: [
          'La façon dont nous traitons vos données est décrite dans la Politique de confidentialité, qui fait partie de ces conditions. En bref : local d’abord par défaut ; ce que vous envoyez va aux fournisseurs que vous choisissez ; si vous choisissez la synchronisation cloud ou l’exécution sur le serveur, les données nécessaires sont stockées sur nos serveurs ou y transitent ; nous ne vendons pas de données personnelles et n’avons ni publicité intégrée ni suivi inter-sites.'
        ]
      },
      {
        id: 'changes',
        h: '11. Modification, interruption et fin du service',
        blocks: [
          [
            'Le service est en développement continu : les fonctions, les limites, les fournisseurs et les modèles pris en charge peuvent être ajoutés, modifiés ou retirés, et le service peut être interrompu un temps ou définitivement. Les changements importants figurent dans l’historique des mises à jour (noureon.com/updates).',
            'Vous pouvez cesser de l’utiliser à tout moment et exporter ou supprimer vos données ; pour supprimer un compte cloud, écrivez-nous comme l’explique le Centre d’aide.',
            'Si vous enfreignez ces conditions, mettez en danger le service ou d’autres utilisateurs, ou si la loi l’exige, nous pouvons suspendre ou mettre fin à votre accès.'
          ]
        ]
      },
      {
        id: 'disclaimer',
        h: '12. Exclusion de garantie',
        blocks: [
          'Le service est fourni « en l’état » et « selon disponibilité ». Dans toute la mesure permise par la loi, nous ne donnons aucune garantie, expresse ou implicite, que le service soit adapté à un usage, ininterrompu, sans erreur, sûr, exact, complet ou non contrefaisant. Cela vaut tout particulièrement pour les résultats de l’IA et les services des fournisseurs tiers.'
        ]
      },
      {
        id: 'liability',
        h: '13. Limitation de responsabilité',
        blocks: [
          [
            'Dans toute la mesure permise par la loi, nous ne sommes pas responsables des dommages indirects, accessoires, spéciaux, consécutifs ou punitifs résultant de l’utilisation ou de l’impossibilité d’utiliser le service, y compris la perte de données, la perte de profit, les frais des fournisseurs et les pertes dues à la confiance accordée à un résultat de l’IA.',
            'Dans toute la mesure permise par la loi, notre responsabilité totale envers vous est limitée au montant que vous nous avez payé pour le service ; comme le service ne vous facture rien actuellement, ce montant est nul.',
            'La responsabilité que la loi ne permet pas d’exclure ou de limiter (par exemple pour faute intentionnelle ou lourde, ou les droits issus du droit local de la consommation) n’est pas affectée par cet article.'
          ]
        ]
      },
      {
        id: 'update',
        h: '14. Modification de ces conditions',
        blocks: [
          'Nous pouvons modifier ces conditions. La nouvelle version est publiée sur cette page avec la date en tête mise à jour, et les changements importants figurent aussi dans l’historique des mises à jour. Si vous continuez à utiliser le service après l’entrée en vigueur d’un changement, vous acceptez les conditions modifiées ; sinon, cessez de l’utiliser.'
        ]
      },
      {
        id: 'general',
        h: '15. Divers',
        blocks: [
          [
            'Si une partie de ces conditions est jugée invalide ou inapplicable, le reste demeure en vigueur.',
            'La version en chinois traditionnel de ces conditions prévaut ; les versions dans d’autres langues sont là pour faciliter la lecture et, en cas de différence, la version en chinois traditionnel s’applique.',
            'Ces conditions ne remplacent aucun accord entre vous et un fournisseur tiers.',
            'Là où la loi locale impose autre chose, cette loi s’applique.'
          ]
        ]
      },
      {
        id: 'contact',
        h: '16. Nous contacter',
        blocks: [
          'Pour toute question sur ces conditions, écrivez à support@noureon.com (sans clés API ni mots de passe). Le compte X officiel est @NoureonAi.'
        ]
      }
    ]
  },

  privacy: {
    title: 'Politique de confidentialité',
    updated: 'Dernière mise à jour : 27 décembre 2026 (à partir de Noureon 20.4.0)',
    intro: [
      'Cette politique explique quelles données Noureon traite, où elles sont conservées, qui les reçoit, combien de temps, et quels choix vous avez. Elle couvre les flux de données par défaut et ceux qui s’ajoutent quand vous activez la synchronisation cloud, l’exécution sur le serveur, la mémoire et d’autres fonctions.',
      'En une phrase : Noureon est « local d’abord » par défaut, donc discussions, réglages et clés sont conservés dans votre navigateur ; ce que vous envoyez va aux fournisseurs d’IA et de recherche que vous choisissez ; ce n’est que si vous vous connectez à un compte cloud, activez la synchronisation ou faites produire les réponses par le serveur que les données nécessaires sont stockées sur les serveurs de Noureon ou y transitent. Nous ne vendons pas de données personnelles et n’avons ni publicité intégrée ni suivi inter-sites.',
      '« Local d’abord » ne signifie pas que chaque requête d’IA s’exécute hors ligne : pour obtenir une réponse de l’IA, votre contenu doit être envoyé au fournisseur du modèle.'
    ],
    sections: [
      {
        id: 'summary',
        h: '1. Les données en un coup d’œil',
        blocks: [
          [
            'Dans votre navigateur : discussions, projets et archives, réglages, Nouras, notes de mémoire (compte local, et copie des notes d’un compte cloud pour quand le serveur est injoignable), index local des discussions passées et, si vous l’activez, leurs vecteurs, clés API, préférences d’apparence, données du compte local.',
            'Envoyé aux fournisseurs d’IA et de recherche : vos requêtes, le contexte de la discussion, les pièces jointes, les instructions système et les options de modèle choisies (section 6).',
            'Dans le cloud de Noureon (quand vous vous connectez et synchronisez) : données de l’espace de travail (discussions, messages, projets, Nouras, notes de mémoire), fichiers importés et générés, données de récupération de vos clés d’accès (que seule votre clé d’accès peut ouvrir), compétences et paquets de compétences, connexions et réglages d’outils des connecteurs, identifiants sécurisés (sections 4 et 8).',
            'Transitant un temps par le serveur de Noureon (quand vous choisissez l’exécution sur le serveur) : l’historique, les instructions système et votre clé dont cette seule réponse a besoin, supprimés à la fin de la réponse (section 7).',
            'Infrastructures tierces : Supabase, Cloudflare Turnstile, GitHub, Vercel, PeerJS et d’autres (section 17).'
          ]
        ]
      },
      {
        id: 'controller',
        h: '2. Qui est responsable et comment nous contacter',
        blocks: [
          'Noureon est exploité par son équipe de développement. Pour les questions de confidentialité, de compte, de synchronisation, de courrier ou de données, écrivez à support@noureon.com, sans clés API, mots de passe de synchronisation ni données de récupération. Le compte X officiel est @NoureonAi. Quiconque héberge lui-même Noureon est le responsable du traitement de ce déploiement et doit décrire ses propres pratiques.'
        ]
      },
      {
        id: 'local',
        h: '3. Les données conservées dans votre navigateur',
        blocks: [
          [
            'Par défaut, Noureon conserve dans le stockage du navigateur (IndexedDB et localStorage) les discussions et messages, projets et archives, réglages de l’application, Nouras, notes de mémoire (compte local, et copie des notes d’un compte cloud pour quand le serveur est injoignable), l’index local des discussions passées et, si vous activez la recherche par le sens, ses vecteurs, les clés API des fournisseurs, les préférences d’apparence, les informations des images générées et le profil local.',
            'Les clés API gardées dans le navigateur sont scellées au repos avec une clé que le navigateur fabrique lui-même pour cet appareil (elle ne peut pas être exportée et aucun script de la page ne peut la lire). Cela protège contre une copie du dossier du navigateur, une sauvegarde ou un vidage du stockage, pas contre une page prise en main par un script. Quand un compte cloud déverrouille le mot de passe de synchronisation, cet appareil retient le déverrouillage (lui aussi scellé) jusqu’à ce que vous verrouilliez ou vous déconnectiez.',
            'L’option « Protéger les clés de cet appareil » (Réglages → Sécurité et connexion, seulement pour un compte cloud avec mot de passe de synchronisation et clé d’accès) scelle à la place les clés API de cet appareil avec la clé de données du coffre de synchronisation : elles ne se lisent qu’après déverrouillage, dont vous choisissez la durée (à chaque visite, 1, 3, 7, 14 ou 30 jours). Verrouillé, les modèles restent affichés et le déverrouillage est demandé la première fois qu’une clé est nécessaire ; rien n’est synchronisé vers le cloud et rien de ce qui est enregistré n’est écrasé. L’interrupteur et le nombre de jours sont synchronisés avec les réglages de votre compte : vos autres appareils les appliquent une fois le coffre de synchronisation déverrouillé ; les clés elles-mêmes restent scellées sur chaque appareil et ne sont pas envoyées pour autant.',
            'localStorage garde aussi une copie de votre choix clair/sombre, pour que la page ait le bon thème à l’ouverture.',
            'Les pages publiques (Centre d’aide, Conditions d’utilisation, Politique de confidentialité, historique des mises à jour) mémorisent aussi dans localStorage la langue que vous y choisissez ; elle n’est envoyée à personne.',
            'En tant que PWA, le service worker ne met en cache que les fichiers de l’application elle-même (programmes, styles, icônes), pas vos discussions ni vos données personnelles.',
            'Les informations de connexion d’une session cloud sont conservées dans le navigateur par la bibliothèque Auth de Supabase.',
            'Effacer les données du navigateur peut supprimer l’espace de travail local ; les fichiers exportés sont conservés par vous.'
          ],
          'Noureon n’utilise ni cookies publicitaires ni cookies de suivi et n’a aucun script d’analyse tiers.'
        ]
      },
      {
        id: 'cloud',
        h: '4. Comptes et synchronisation cloud',
        blocks: [
          [
            'Modes de connexion : e-mail avec mot de passe, ou compte Google. La vérification et le courrier sont gérés par Supabase Auth ; pour la connexion par e-mail, nous traitons votre e-mail et une empreinte du mot de passe, et pour la connexion Google, nous recevons les informations de base fournies par Google (par exemple l’e-mail et le nom affiché). Nous ne voyons jamais votre mot de passe Google.',
            'Sélecteur Google Drive : lorsque vous choisissez « Ajouter depuis Google Drive » dans un projet, la page charge les scripts du sélecteur et de la connexion de Google (depuis apis.google.com et accounts.google.com, donc Google voit cette requête) et demande à Google un jeton qui ne peut lire que les fichiers que vous choisissez ; les fichiers choisis vont de Google à votre navigateur, et le jeton n’est gardé dans la page qu’une heure.',
            'Adresses web comme sources de projet : un projet peut avoir des adresses web pour sources ; seule l’adresse est conservée avec le projet (et synchronisée avec lui). Quand le modèle a besoin de la page, il la lit par le service de lecture de pages web que vous avez choisi dans les réglages (Tavily ou TinyFish, avec votre propre clé ; quand le serveur fait la réponse, avec la clé de cette seule réponse, qui n’est pas conservée) : l’adresse est envoyée à ce service, le texte de la page revient au modèle, et rien de la page n’est enregistré. La petite image d’un site dans la liste est obtenue par votre navigateur directement auprès du site (/favicon.ico), si bien que le site voit cette requête ; un globe s’affiche si elle est introuvable.',
            'Consultation des fichiers du projet : lorsque le modèle peut utiliser des outils, les fichiers d’un projet ne sont pas tous envoyés au départ ; le modèle reçoit les noms des fichiers et, au besoin, les cherche et en lit des parties lui-même, et seules les parties lues vont au fournisseur du modèle que vous avez choisi. Quand la page fait la réponse, le texte est tiré des fichiers de cet appareil ; quand c’est le serveur, il lit ces fichiers (PDF, Word, PowerPoint, Excel, texte) dans votre propre dossier de votre stockage cloud et en tire le texte, qu’il ne garde qu’un court moment dans sa mémoire (rien n’est écrit ailleurs, et quelques dizaines de fichiers au plus sont conservés), sans le garder après la réponse. Les images et les scans sans texte ne peuvent pas être consultés ainsi et sont toujours envoyés tels quels avec le message à un modèle qui peut les voir.',
            'Votre photo : lorsque vous vous connectez avec Google, la page affiche la photo de votre compte Google (son adresse accompagne la connexion ; l’image est chargée depuis les serveurs de Google) jusqu’à ce que vous en choisissiez une autre. Si vous choisissez la vôtre, une petite image ronde (256 × 256, webp) est conservée dans votre compte cloud, dans Supabase Storage (un bucket privé que vous seul pouvez lire), avec une ligne dans votre profil indiquant qu’elle existe ; vous pouvez la changer ou la supprimer dans Réglages → Utilisateur, et la supprimer efface le fichier. Elle n’est montrée qu’à vous (dans le menu de gauche et l’onglet Utilisateur), jamais à d’autres personnes, et elle est aussi gardée dans ce navigateur pour se charger vite.',
            'L’inscription, la connexion, la récupération du mot de passe et le formulaire de retour utilisent Cloudflare Turnstile comme contrôle anti-robot ; Cloudflare voit donc des informations sur le navigateur et la connexion.',
            'Appareils connectés et application d’authentification : Supabase Auth garde une trace de chaque appareil connecté à votre compte (le texte du navigateur qu’il a envoyé, l’adresse IP d’où il est venu, et le moment de sa création et de sa dernière utilisation) ; la page les liste dans Réglages → Sécurité et connexion pour que vous puissiez déconnecter un appareil, ou tous. La page lit cette liste par une fonction de la base de données qui ne répond qu’à la personne qui la demande, et déconnecter un appareil supprime sa trace ; chaque déconnexion vous est aussi signalée par courrier. Si vous mettez en place une application d’authentification, Supabase Auth garde son secret pour vérifier les six chiffres, et la retirer le supprime. Une clé d’accès est gardée sous forme de données de récupération que seule cette clé peut ouvrir, avec son nom (par défaut celui de l’appareil).',
            'Le courrier de compte que nous envoyons ne sert qu’à l’accès et à la récupération du compte : confirmation d’inscription, réinitialisation du mot de passe (un code), et avis d’ajout ou de retrait d’un mode de connexion, d’une clé d’accès ou d’une application d’authentification, de changement, d’effacement ou de réinitialisation d’un mot de passe, ou de déconnexion d’un appareil (ou de tous). Ces avis disent de quel appareil et navigateur, de quelle adresse IP et à peu près d’où vient le changement (la ville et le pays, quand notre hébergeur les fournit). C’est lu dans la requête qui a signalé le changement, mis dans le courrier et nulle part ailleurs, et nous ne le conservons pas.',
            'Avec la synchronisation cloud activée, Supabase conserve ce qui est nécessaire à la synchronisation entre appareils : projets, discussions, messages (avec leurs métadonnées), Nouras, notes de mémoire et le journal de leurs changements, les vecteurs de vos discussions passées (seulement si vous activez leur synchronisation), métadonnées de synchronisation, marqueurs de suppression (pierres tombales), et les fichiers que vous importez ou créez (dans Supabase Storage).',
            'Le mot de passe de synchronisation : les clés et autres contenus sensibles sont d’abord chiffrés dans le navigateur avec votre mot de passe de synchronisation avant d’entrer dans le coffre cloud ; sans mot de passe de synchronisation, les clés API des fournisseurs ne sont pas envoyées. La récupération se fait par clé d’accès : la clé qui protège vos clés API est scellée dans votre navigateur avec votre clé d’accès (Face ID, empreinte ou verrouillage d’écran de l’appareil), et le cloud ne garde que le texte scellé, que le service ne peut pas ouvrir. Noureon ne garde aucune copie du mot de passe de synchronisation que le service pourrait ouvrir : l’ancienne récupération par e-mail, qui en gardait une copie chiffrée par une clé du serveur, a été retirée en novembre 2026 et toutes les copies ont été supprimées.',
            'Vous pouvez choisir de ne pas vous connecter à un compte cloud ; alors aucune de ces données ne quitte votre appareil (hormis les requêtes que vous envoyez aux fournisseurs).'
          ]
        ]
      },
      {
        id: 'providers',
        h: '5. Les fournisseurs tiers que vous configurez',
        blocks: [
          [
            'Les fournisseurs utilisables comprennent Google Gemini, OpenRouter (qui transmet les requêtes aux éditeurs de modèles), NVIDIA API Catalog, OpenCode Go (un service par abonnement qui fait tourner des modèles de plusieurs éditeurs), et les services de recherche Tavily et TinyFish. Ne configurez que ceux que vous utilisez.',
            'Ces fournisseurs traitent vos données selon leurs propres conditions et politiques de confidentialité, y compris la journalisation, la conservation ou l’usage pour l’entraînement ; nous ne le contrôlons pas et vous conseillons de consulter les réglages de chacun.',
            'Par défaut, vos clés sont conservées dans le navigateur et le navigateur appelle directement le fournisseur, donc les requêtes ne passent pas par le serveur de Noureon ; les exceptions sont l’exécution sur le serveur que vous choisissez, et les points de proxy de ce site (voir plus bas).',
            'OpenCode Go et NVIDIA n’acceptent pas les requêtes envoyées directement par un navigateur. Quand c’est votre navigateur qui produit la réponse (avec un compte conservé uniquement sur votre appareil, par exemple), la requête passe donc par notre serveur, ou par les fonctions de ce site (/api/opencode-chat, /api/nvidia-chat) si le serveur est injoignable. Une requête vers OpenCode reçoit les en-têtes qu’il demande à un client (un User-Agent et l’identifiant de la conversation, pour qu’OpenCode puisse router et réutiliser son cache). Votre clé et ce que vous envoyez ne font que passer : nous ne les stockons pas et ne les écrivons dans aucun journal, et votre adresse IP ne sert qu’un instant, en mémoire, à limiter le nombre de requêtes. Les règles propres à OpenCode Go sur la conservation des données s’appliquent et varient selon le modèle : par exemple Grok, GPT Luna et Claude Haiku 5.5 conservent les données 30 jours, et Gemini 4 Argon utilise vos messages et réponses pour entraîner les modèles de Google (le sélecteur l’indique).',
            'Si vous avez saisi une clé OpenCode Go, la page demande à OpenCode (opencode.ai) ce qu’il reste des limites de votre forfait sur 5 heures, par semaine et par mois, afin de dessiner les anneaux d’utilisation au-dessus de votre photo au pied de la colonne d’icônes de gauche (sur téléphone, au-dessus de Extensions dans le menu de gauche). Cette requête part de votre navigateur directement vers OpenCode (sans passer par notre serveur), avec votre clé dans l’en-tête Authorization et rien d’autre ; la réponse (pourcentages et heures de réinitialisation) n’est affichée qu’à l’écran et gardée en mémoire une minute, sans être stockée.',
            'Si vous avez saisi une clé OpenRouter, la page demande à OpenRouter (openrouter.ai) la limite de dépense de cette clé et ce qui a été dépensé avec elle ; un anneau au-dessus de votre photo au pied de la colonne d’icônes de gauche (sur téléphone, au-dessus de Extensions dans le menu de gauche) n’est dessiné que si vous avez fixé une limite de dépense pour la clé dans OpenRouter. Cette requête part de votre navigateur directement vers OpenRouter (sans passer par notre serveur), avec votre clé dans l’en-tête Authorization et rien d’autre ; les montants ne sont affichés qu’à l’écran et gardés en mémoire une minute, sans être stockés.'
          ]
        ]
      },
      {
        id: 'sent',
        h: '6. Ce qui est envoyé aux fournisseurs',
        blocks: [
          [
            'Quand vous envoyez un message, le contenu nécessaire de la requête, le contexte de la discussion, les pièces jointes choisies et les entrées de médias générés, les instructions système (y compris vos souvenirs, le Noura utilisé, les instructions et les sources (les textes, et les fichiers, envoyés comme pièces jointes au modèle que vous avez choisi et, lorsqu’il ne sait pas lire un type de fichier, d’abord transformés en texte ou en PDF) du projet où se trouve la discussion et le texte complet des compétences choisies avec / ou chargées par le modèle) et les options de modèle vont au fournisseur de modèle choisi ; quand une recherche est nécessaire, les termes de recherche et les adresses collées vont au fournisseur de recherche.',
            'Panneaux interactifs : quand vous avez modifié quelque chose dans un panneau, les mots et les nombres qu’il affiche alors sont envoyés au modèle avec votre message suivant. Quand un panneau doit montrer des photos, les mots de recherche écrits par le modèle sont envoyés au fournisseur de recherche que vous avez configuré. Quand vous posez une question sous une photo agrandie, le nom de la photo et le site d’où elle vient sont envoyés au modèle avec votre question ; un modèle qui voit les images reçoit aussi la photo.',
            'Le Conseil des modèles, la recherche approfondie et le contrôle visuel envoient des requêtes de même nature à chacun des modèles choisis.',
            'Les pièces jointes que certains modèles ne peuvent pas lire sont d’abord converties en paquet de texte par le modèle de traduction que vous avez réglé, puis transmises aux modèles qui en ont besoin.',
            'Le nom de fichier de chaque pièce jointe, avec son numéro dans le message, est envoyé au modèle avec la pièce jointe (par exemple « File 1 of 2 in this message: contract.pdf »), afin qu’il sache laquelle vous voulez dire ; un nom de fichier peut contenir des informations personnelles, nommez vos fichiers en en tenant compte.',
            'Vous pouvez relire le message et les pièces jointes avant l’envoi ; une fois envoyés, ils relèvent des règles du fournisseur.'
          ]
        ]
      },
      {
        id: 'server',
        h: '7. Réponses produites par le serveur de Noureon',
        blocks: [
          'Pour les utilisateurs connectés à un compte cloud, les réponses sont produites par défaut sur le serveur de Noureon, afin qu’une réponse continue quand la page est fermée. Dans Réglages → Confidentialité, vous pouvez passer à une production sur votre seul appareil.',
          [
            'Ce qui est envoyé : le navigateur envoie au serveur l’historique de la discussion, les instructions système, le modèle choisi et la clé du fournisseur (et la clé de recherche quand une recherche est utilisée) dont cette seule réponse a besoin.',
            'Conservation des clés : les clés sont conservées chiffrées, uniquement pour cette réponse, et supprimées à sa fin ; au plus 2 h 15 pour une réponse ordinaire, 30 minutes pour la génération d’image, et 3 heures pour la recherche approfondie (qui peut être mise en pause jusqu’à 2 heures). Elles ne sont jamais gardées longtemps, jamais écrites dans des journaux ni des messages d’erreur, et les messages d’erreur renvoyés par les fournisseurs sont d’abord purgés des clés. Seules exceptions : les tâches programmées que vous créez et les programmes d’arrière-plan de vos espaces, voir « Tâches programmées » et « Espaces » ci-dessous.',
            'Nommer une conversation : la page nomme elle-même une nouvelle conversation. Quand la réponse est faite sur le serveur, la page demande aussi au serveur de la nommer si la page est fermée avant d’avoir pu le faire ; le serveur demande alors un titre au modèle de la réponse, avec la clé de cette réponse, à partir des premiers messages de la conversation (raccourcis), mais seulement si la conversation n’a toujours pas de titre un peu plus tard. Le titre est la seule chose qu’il écrit, et rien de nouveau n’est conservé.',
            'La réponse : le serveur écrit la réponse dans le même espace de travail cloud que l’application synchronise déjà.',
            'Messages ajoutés pendant une réponse : ce que vous ajoutez avec « guider » pendant qu’une réponse est en cours passe par la même connexion chiffrée jusqu’au serveur qui fait cette réponse et n’y reste que pour cette exécution ; les fichiers qui l’accompagnent sont d’abord gardés dans votre propre stockage cloud, comme toute pièce jointe, et le serveur les y lit ; quand le modèle le prend, le serveur l’écrit dans votre espace de travail cloud comme un message ordinaire de la conversation (comme un message que vous envoyez vous-même) et le transmet, avec le reste, au fournisseur de modèle que vous avez choisi. Un message que le modèle n’a jamais pu prendre est écrit dans l’enregistrement de la réponse pour que votre navigateur l’envoie comme message suivant à la fin de la réponse. Le tout est conservé comme le reste de la conversation, jusqu’à ce que vous la supprimiez.',
            'Les réponses qui doivent se terminer dans le navigateur (appareil photo), les utilisateurs non connectés et les discussions temporaires sont toujours produits sur votre appareil et ne sont pas envoyés au serveur.',
            'Journaux d’exécution : le serveur garde une trace de chaque exécution (sans clés), pour qu’elle puisse reprendre après un redémarrage du serveur et, une fois terminée, être conservée comme trace de la requête de cette réponse jusqu’à son retrait ; la requête et les images de référence d’une image sont supprimées de la trace à la fin de l’image. Les journaux du serveur ont une ligne par événement et ne contiennent ni contenu de requête, ni clés, ni jetons ; les champs dont le nom ressemble à un secret sont masqués.',
            'Limites : 5 réponses au plus en même temps par personne, 10 nouvelles par minute, requêtes jusqu’à 25 Mo.'
          ]
        ]
      },
      {
        id: 'features',
        h: '8. Flux de données de chaque fonction',
        blocks: [
          'Fonction par fonction, voici quelles données passent où.',
          [
            'Mode avancé (Python) : exécuté par le serveur, le code écrit par le modèle et les fichiers joints vont au serveur de bac à sable de Noureon et s’exécutent dans un conteneur isolé à ressources limitées, supprimé à la fin de la réponse ; le conteneur n’a pas de réseau propre et n’atteint un site qu’à travers le proxy de filtrage du serveur, qui vous demande l’accord pour chaque site non autorisé (désactivable dans Réglages → Confidentialité) ; les fichiers créés sont enregistrés dans votre stockage cloud et listés dans la réponse, jusqu’à 500 Mo par utilisateur, et les fichiers que plus aucune discussion n’utilise sont supprimés automatiquement après environ un jour. Exécuté dans le navigateur, le code s’exécute dans une page isolée (run.noureon.com) avec Pyodide, chargé depuis jsDelivr.',
            'Aperçu HTML : un fichier HTML créé par le modèle est affiché par une page de run.noureon.com, dans un cadre isolé (sans droit de même origine). Le fichier ne reçoit que sa propre source ; il ne peut lire ni le stockage, ni les cookies, ni les discussions, ni les clés de Noureon, ouvrir des fenêtres, envoyer des formulaires ou piloter l’application. Mais, comme toute page web, il peut charger des images, des scripts et des données d’autres sites, qui voient alors votre adresse de connexion et ce que le fichier leur envoie (sans référent). Ne prévisualisez que des fichiers d’une source de confiance.',
            'Recherche approfondie : le plan, les notes, les pages cherchées et lues, le rapport et l’avancement sont enregistrés dans votre espace cloud ; les pages sont lues par le serveur en votre nom ; les recherches utilisent la clé du fournisseur de recherche que vous avez réglée. Le fichier PDF, Word ou Markdown est créé au moment de l’export.',
            'Préparation des pièces jointes et des adresses : lorsque le serveur fait la réponse, la lecture du contenu des fichiers Word, PowerPoint et Excel, la rédaction en texte, par votre modèle de traduction, des documents que le modèle ne peut pas lire et la lecture des pages dont l’adresse figure dans votre message se font sur le serveur ; elles se terminent donc même si vous fermez la page. Vos pièces jointes d’origine et la clé du modèle de traduction (et la clé de recherche quand des adresses sont lues) sont envoyées au serveur pour cette seule réponse ; les clés sont conservées chiffrées, utilisées uniquement pour cette réponse et supprimées à sa fin. Le fournisseur du modèle de traduction est appelé avec votre propre clé. Si le serveur redémarre en cours de route, ces étapes sont refaites depuis le début : le fournisseur du modèle de traduction peut donc facturer deux fois.',
            'Recherche web : quand un modèle ne peut pas chercher seul, le serveur rédige la requête de recherche à partir de la discussion avec le modèle choisi (avec votre propre clé), l’envoie à votre fournisseur de recherche et place les pages trouvées avant la requête comme « paquet de recherche » ; la requête, les pages et la réponse sont écrites dans votre espace cloud. Si le serveur redémarre, la recherche peut être refaite.',
            'Génération d’images : produite par le serveur, la requête, les options (format, taille, réglages avancés), les images de référence jointes et la clé OpenRouter vont au serveur en HTTPS ; le serveur demande l’image au point d’images d’OpenRouter avec votre clé et garde l’image dans votre propre espace cloud. La requête et les images de référence sont gardées avec la trace de l’exécution (sans la clé) jusqu’à la fin de l’image. Aucun aperçu n’est créé. Si le serveur redémarre en route, la requête peut être renvoyée et votre compte OpenRouter peut être facturé deux fois.',
            'Images qu’un modèle de texte dessine de lui-même : quand un modèle de texte qui lit les images et appelle des outils est autorisé à dessiner (vous choisissez un modèle d’images dans « Modèles appelables »), le serveur utilise deux de vos clés pour cette réponse, celle du modèle de texte et celle du modèle d’images (OpenRouter), toutes deux conservées chiffrées seulement pour cette réponse. La requête que le modèle de texte a écrite et les images de référence qu’il désigne (lues dans votre espace cloud ou dans votre message) vont au modèle d’images avec votre clé. De petites copies (512 pixels au plus) des images que le modèle de texte regarde ou vient de dessiner vont au fournisseur du modèle de texte pour qu’il puisse les voir. De minuscules copies (environ 120 pixels, 40 au plus par réponse) sont conservées avec le relevé des étapes de cette réponse dans votre conversation, pour que les étapes se lisent pareil sur chaque appareil ; les images elles-mêmes restent dans votre espace cloud (les images dessinées ne comptent pas dans les 500 Mo). L’autorisation « Génération d’images » est conservée dans vos réglages et synchronisée avec eux.',
            'Conseil des modèles : tenu par le serveur, le navigateur envoie l’historique, votre message et vos pièces jointes, les membres et le modèle de synthèse, ce qu’il faut dire à chaque type d’appel (y compris instructions système, mémoire et Nouras) et les clés de fournisseurs utilisées (et les clés de recherche si le conseil cherche). Le serveur interroge chaque modèle avec votre clé ; ce que les membres terminés ont répondu est gardé avec l’exécution pour qu’un redémarrage ne les réinterroge pas, et supprimé à la fin du conseil ; la synthèse est refaite après un redémarrage, donc le fournisseur du modèle de synthèse peut facturer deux fois. Chaque appel de modèle dure au plus 30 minutes. Avec la recherche web, les mots recherchés par chaque membre vont à Tavily ou TinyFish (ou à Google, pour Gemini) et les pages qu’il ouvre sont lues par le lecteur de pages de Noureon, comme pour une réponse ; les membres ne lisent vos connecteurs qu’avec les outils de lecture mis sur « Autoriser ». La synthèse est faite comme une réponse : avec Python, des fichiers et des outils en ligne de commande quand une réponse les aurait, et les connecteurs selon vos réglages.',
            'Contrôle visuel : quand le contrôle automatique est activé et qu’une réponse produit une présentation, le serveur dessine les diapositives en images, les montre au modèle choisi avec votre propre clé et écrit dans la discussion toute réponse corrigée ; les images ne sont pas conservées. Quand vous appuyez sur Réessayer dans une note, le navigateur envoie au serveur le texte de la réponse, ses fichiers de présentation (leur emplacement dans votre espace cloud) et la conversation qui la précède, et le serveur les contrôle à nouveau de la même façon.',
            'Le modèle de jugement : avec une clé du fournisseur choisi (le fournisseur et le modèle se choisissent dans Réglages → Gestion des Modèles : OpenRouter, avec Typesafe Jev 1.16 ou Google Gemini Decision 2, ou Google Gemini, avec Gemini Decision 2 directement chez Google), le texte de chaque message (avec de brefs extraits de six messages précédents au plus, l’indication d’un fichier joint, et les noms et descriptions des outils en ligne de commande que vous laissez le modèle utiliser seul) est envoyé depuis le navigateur à l’API Decisions de ce fournisseur (celle d’OpenRouter, ou l’API Gemini de Google), où un petit modèle de jugement décide si le message nécessite une recherche web, un fichier téléchargeable, un graphique ou un outil en ligne de commande. Votre propre clé de ce fournisseur est utilisée et Noureon n’en garde rien ; dans une discussion d’images, seuls sont envoyés le texte de la demande d’image, les limites du modèle d’images (images par requête et images de référence) et le nombre d’images de référence jointes (pas les images elles-mêmes), pour décider combien d’images sont voulues, quel format, s’il s’agit d’un collage et si la demande dépasse ce que le modèle peut faire. Quand vous créez une tâche sur la page Programmées ou en changez le contenu, le texte de la tâche peut aussi être envoyé pour une question : faut-il le web pour la faire, ou vos propres données comme votre messagerie et votre agenda. Sans clé, avec un appel échoué ou trop lent, l’application décide avec ses propres listes de mots ; après deux échecs de suite, il n’est plus tenté pendant dix minutes. Il n’y a pas d’interrupteur séparé, et choisir « seulement sur mon appareil » ne le désactive pas, car l’appel est fait par le navigateur.',
            'Compétences : les compétences collées sont conservées dans votre propre compte cloud (vous seul pouvez les lire et les modifier ; le serveur les lit avec son rôle de service) ; un paquet zip de compétence est conservé dans un bucket privé, dans un dossier que vous seul pouvez lire et modifier, et sa liste de fichiers dans la ligne de la compétence. Quand vous choisissez une compétence avec /, ou que le modèle décide d’en charger une, le texte complet part avec le message vers le fournisseur choisi (et passe par le serveur quand c’est lui qui produit la réponse, qui ne lit que celle utilisée). Quand le modèle lit un fichier texte d’une compétence (20 000 caractères au plus, 10 fichiers au plus par réponse), le contenu va au fournisseur de la même façon. Une compétence ni demandée ni chargée n’est pas envoyée. Quand vous supprimez une compétence, elle est supprimée avec son zip ; un zip sur lequel plus aucune compétence ne pointe est retiré par le nettoyage quotidien du serveur.',
            'Outils en ligne de commande : la liste des outils ajoutés est conservée dans vos réglages (et synchronisée avec eux). Un outil ne s’exécute que dans un conteneur isolé du serveur de bac à sable ; la commande écrite par le modèle et les fichiers de la discussion sont traités comme ci-dessus ; le programme de l’outil est téléchargé par l’hôte du bac à sable depuis sa publication officielle (GitHub) et vérifié par empreinte. La page Extensions charge l’icône de chaque projet depuis GitHub, qui voit donc cette requête.',
            'Connexions aux sites : quand un outil ou le Python écrit par le modèle a besoin d’Internet (télécharger une vidéo, lire un réseau social, récupérer des données ou des images, installer un paquet Python), il ne peut l’atteindre que par le proxy de filtrage de l’hôte du bac à sable. Le proxy décide selon vos règles dans Réglages → Autorisations (autoriser, demander ou refuser ; pypi.org, files.pythonhosted.org, registry.npmjs.org, github.com et deux hôtes de fichiers GitHub sont d’abord autorisés) ; un site sans règle est demandé dans la discussion, et l’absence de réponse en 10 minutes vaut refus. Le proxy n’ouvre que les ports 80 et 443, résout lui-même le site et refuse toute adresse interne au serveur (la machine elle-même, réseaux privés et de pods, adresses lien-local et de métadonnées, et sa propre adresse publique), quelles que soient les règles. Il voit le nom du site et le port, jamais la page ni ce qui est envoyé, et journalise le nom du site et le port avec la décision (sans adresse de page ni contenu). Vos règles sont conservées dans vos réglages (et synchronisées avec eux).',
            'Identifiants sécurisés : un identifiant que vous ajoutez pour un outil (par exemple le cookie de connexion d’un compte) est conservé chiffré en AES-256-GCM sur le serveur, sous une clé maîtresse qui n’existe que dans l’environnement du serveur et liée à vous et au nom de l’identifiant, dans une table que seul le serveur peut lire. Il n’est mis dans l’environnement de l’outil (ou dans le fichier de connexion que l’outil enregistrerait lui-même, pour une seule commande) que pendant l’exécution de votre propre outil ; ce que la commande affiche est purgé de l’identifiant avant que le modèle ou la page ne le voie, et le modèle ne reçoit jamais la valeur. Vous pouvez le consulter, le remplacer ou le supprimer dans Réglages → Autorisations ; il est supprimé quand vous le supprimez ou supprimez le compte.',
            'Connecteurs : quand vous en connectez un (pour l’instant Google, Notion, Linear, Miro, Canva, Context7, Upstash, Vercel, GitHub, Supabase, Hugging Face, Pally et ether.fi), vous vous connectez sur la page du service lui-même (Noureon ne voit jamais votre mot de passe) ; le serveur conserve le jeton d’accès et le jeton de renouvellement chiffrés en AES-256-GCM, sous une clé maîtresse qui n’existe que dans l’environnement du serveur et liée à vous et au connecteur, dans une table que seul le serveur peut lire, et ne les donne jamais au navigateur ni au modèle. Le serveur conserve aussi la liste des outils du service et ce que vous autorisez pour chaque outil (autoriser, demander ou refuser). Les connecteurs ne servent que dans les réponses faites par le serveur, pas dans les discussions temporaires. Quand le modèle utilise un outil, le serveur appelle le service avec votre jeton et envoie ce que le service renvoie (par exemple le contenu d’une page ou d’un ticket) au fournisseur de modèle que vous avez choisi, comme partie de la discussion ; un outil réglé sur demander montre d’abord ses paramètres exacts dans une carte. Une réponse fait au plus 30 appels à des services, et un résultat est coupé à 30 000 caractères. La déconnexion révoque le jeton auprès du service quand il le permet et supprime tout ce qui est conservé ici ; GitHub ne permet pas la révocation : pour annuler l’autorisation chez GitHub, retirez Noureon dans Settings → Applications. La page Extensions, la carte de confirmation et les réglages chargent le logo de chaque connecteur depuis GitHub, qui voit donc cette requête.',
            'Icônes et noms des sources citées : à côté d’une source dans une réponse s’affichent la petite icône et le nom du site. Le serveur de Noureon les récupère (en lisant le balisage de la page du site, sites publics seulement, avec limite de taille et de temps et contrôle de chaque redirection), de sorte que les sites que vous avez consultés restent entre vous et le serveur de Noureon et qu’aucun service d’icônes tiers n’est sollicité.',
            'Panneaux interactifs : le programme que le modèle écrit pour un panneau s’exécute uniquement dans votre navigateur, dans un environnement fermé qui n’a accès ni à Internet, ni à la page, ni à vos autres données. Les nombres et options que vous réglez sont conservés avec ce message (et synchronisés si vous êtes connecté avec la synchronisation) et sont visibles quand vous partagez la conversation. Si un panneau ne fonctionne pas, la page renvoie une fois son programme, l’erreur et votre question au même modèle pour le corriger, avec votre propre clé.',
            'Photos dans les panneaux interactifs : les mots de recherche que le modèle écrit pour une photo sont envoyés au fournisseur de recherche que vous avez choisi, avec votre clé (Tavily ou TinyFish ; si rien n’est trouvé, l’autre si vous avez une clé pour lui). Les adresses des pages et des images trouvées sont ensuite envoyées au serveur de Noureon, qui lit les images de ces pages, les réduit et les transmet à votre navigateur ; il ne se connecte qu’à des sites publics, contrôle chaque redirection et ne reçoit jamais votre clé. Les pages que notre serveur ne peut pas lire sont lues par TinyFish (si vous utilisez TinyFish). Pour choisir une photo qui montre vraiment le sujet, de petites copies des candidates, les mots de recherche et les titres des pages d’origine sont envoyés par votre navigateur au modèle de jugement que vous avez choisi ; sans clé pour lui, ils sont envoyés, avec votre question, au modèle de cette réponse (seulement s’il voit les images), avec votre propre clé. Une image reste quelques minutes dans la mémoire du serveur, n’est pas enregistrée, et son adresse n’est pas écrite dans les journaux ; pour éviter les abus, les demandes sont comptées pendant un court moment par adresse IP. Le site où se trouve l’image voit notre serveur, pas vous ; vous ne vous connectez vous-même à ce site que si vous ouvrez la source, ou le nom du site au-dessus d’une photo agrandie. Le lien, la page source et le titre d’une photo sont conservés avec le message ; quand quelqu’un ouvre une conversation que vous avez partagée, ses photos passent aussi par notre serveur.',
            'Retours et propositions de Noura : ces formulaires sont facultatifs et n’envoient que les champs remplis, uniquement via le proxy de même origine de ce site (/api/google-form-submit, qui exige un contrôle Turnstile) ; si l’exploitant n’a pas défini de point de réception, le proxy ne transmet rien. Ce qui est envoyé va au Google Form configuré par l’exploitant.',
            'Partage d’une conversation : lorsque vous en partagez une, le serveur la lit dans votre espace de travail cloud et en garde le contenu tel qu’il est à cet instant (un instantané) dans un enregistrement du partage, avec son titre, l’autorisation choisie et un code de lien ; votre nom n’est ajouté que si vous cochez « Afficher mon nom ». Les fichiers utilisés par la conversation (pièces jointes, fichiers créés et images) sont copiés dans un dossier de stockage public. La mémoire (notes et souvenirs rappelés), les instructions d’une Noura, vos clés et les instructions système ne sont pas copiées. Toute personne qui a le lien peut lire l’instantané sans se connecter ; la page demande aux moteurs de recherche de ne pas l’indexer et n’envoie aucune adresse quand on suit un lien qu’elle contient, mais considérez le lien comme public. Quand une personne connectée avec un compte cloud ouvre le lien, l’instantané s’affiche dans sa propre application (dans son navigateur seulement, sans être enregistré) ; avec un partage « peut continuer », il est enregistré comme sa propre conversation à l’envoi de son premier message, sans modifier la vôtre. Noureon ne garde pas de liste des personnes qui ont lu un partage. Chacun peut signaler un partage depuis sa page ; le signalement (avec une note facultative de 500 caractères au plus) est conservé avec le partage, avec une empreinte à sens unique de l’adresse réseau du lecteur, utilisée seulement pour compter les lecteurs différents, et nous en sommes avertis par courriel. Un partage signalé par trois lecteurs différents est suspendu (son lien cesse de fonctionner et la personne qui l’ouvre voit qu’il est en cours d’examen) jusqu’à ce que nous l’ayons examiné ; lorsqu’un partage est retiré après examen, nous écrivons à l’adresse du compte de la personne qui l’a partagé et cette conversation ne peut plus être partagée ; tant qu’il est retiré, son contenu est conservé mais n’est montré à personne, et si nous annulons le retrait le lien fonctionne de nouveau (et nous écrivons de nouveau à la personne), tandis que supprimer la trace (ou la retirer vous-même) supprime aussi le contenu.',
            'Partage d’un projet : le serveur conserve la liste des membres d’un projet partagé (le compte, le rôle et la date d’arrivée), ses liens d’invitation et, pour les invitations par e-mail, l’adresse, le rôle et l’heure. Tant qu’une personne est membre, le serveur lit les conversations, messages, instructions, sources et notes de mémoire du projet dans l’espace cloud du propriétaire et les lui transmet (les traces de la mémoire utilisée dans une réponse avant le partage du projet sont retirées). Les e-mails d’invitation partent de l’adresse officielle de Noureon et sont comptés par expéditeur sur la dernière heure (20 au plus). Les fichiers d’un projet ne comptent que dans le stockage du propriétaire. Quand un membre part, ou que le propriétaire en retire un, ce que cette personne a écrit dans le projet retourne dans son propre historique, dans son propre compte, et ne fait plus partie du projet. Si une copie est gardée (choisie par la personne qui part, ou par le propriétaire pour un membre retiré, qui ne peut pas la refuser), le serveur copie ces conversations, et les fichiers qu’elles contiennent, dans le compte du propriétaire, où elles comptent dans son stockage (ce qui ne tient pas est laissé de côté et signalé dans le texte) et où le propriétaire peut les supprimer. Le propriétaire peut sortir du projet la conversation de n’importe quel membre mais ne peut pas la supprimer. Les sources ajoutées par une personne au projet sont conservées dans le compte du propriétaire. Les autres membres d’un projet voient le nom et l’image d’un membre (celle choisie dans Noureon, sinon la photo de son compte Google). Pour ouvrir un projet partagé tout de suite, votre navigateur garde, pour votre compte seulement, la dernière liste de ses conversations (titres, noms des personnes qui les ont écrites et premiers mots des derniers messages) et de ses fichiers (noms et tailles, et premiers mots d’une note) ; quitter le projet ou en être retiré l’efface.',
            'Agent navigateur (sur invitation) : quand le modèle utilise un navigateur, un navigateur distinct s’exécute sur le serveur de navigateur de Noureon (un par personne, fermé à la fin de la tâche ; au plus 2 heures par tâche et 30 minutes d’inactivité, avec un avertissement à 20 puis 10 minutes restantes). Le texte et les images des pages visitées, et ce qu’il fait, sont envoyés au fournisseur de modèle que vous avez choisi, comme tout autre résultat d’outil ; pendant que vous avez repris la main, le modèle ne voit pas l’écran. L’écran en direct va du serveur de navigateur directement à votre navigateur. Ce navigateur se connecte aux sites depuis notre serveur : les sites voient donc l’adresse de notre serveur, pas la vôtre. Les mots de passe que vous choisissez de garder sont scellés (chiffrés, liés à votre compte) et conservés dans le cloud de Noureon ; pour remplir une connexion, le serveur l’ouvre et la remet au serveur de navigateur, qui la remplit uniquement sur le site pour lequel elle a été enregistrée et ne la donne jamais au modèle, à un journal ou à un événement, de sorte que le serveur peut lire vos mots de passe enregistrés à ce moment-là (comme pour les connexions des connecteurs). Un code de vérification que vous saisissez est transmis de la même façon et n’est pas conservé. Les données de carte que vous saisissez vont de votre navigateur directement au serveur de navigateur via HTTPS, ne restent en mémoire que jusqu’au remplissage et ne sont jamais écrites dans un journal, stockées, ni envoyées au modèle ou au serveur principal de Noureon. L’état de connexion du navigateur (cookies et données de sites) est scellé et conservé dans votre stockage cloud pour que vous restiez connecté. Votre code d’invitation, ceux que vous donnez et qui les a utilisés sont conservés avec votre compte : la personne qui vous a donné un code voit votre e-mail en partie masqué, et les personnes qui gèrent Noureon peuvent voir qui a invité qui et retirer l’accès. Un fichier que vous joignez n’est envoyé à un site que si vous le confirmez à chaque fois (l’agent navigateur le met dans un champ de fichier de la page) ; un fichier que le navigateur télécharge pour vous est conservé dans vos propres fichiers du stockage cloud de Noureon. La dernière image de la page sur laquelle le navigateur s’est arrêté est conservée, en petit, avec le message du travail (dans votre conversation, comme le reste) afin que l’étiquette du travail puisse l’afficher ; elle fait partie d’un partage de la conversation et elle est supprimée avec la conversation.',
            'Tâches programmées : quand vous créez une tâche dans une discussion ou sur la page Programmées, le serveur conserve son nom, son contenu, ses horaires, le fuseau horaire et le modèle, ainsi que les réglages avec lesquels elle s’exécute (les instructions système, avec vos instructions personnalisées et les notes de mémoire fournies à ce moment). Votre navigateur pouvant être fermé à l’exécution, les clés utilisées par la tâche (celle du fournisseur du modèle et, si elle s’en sert, celles de la recherche, des images, de la transcription de documents ou de la recherche par le sens) restent sur le serveur tant que la tâche est active : chiffrées en AES-256-GCM sous une clé maîtresse qui n’existe que dans l’environnement du serveur, liées à vous et à cette tâche, dans une table que seul le serveur peut lire, jamais rendues au navigateur ni écrites dans les journaux. Elles sont effacées quand la tâche est mise en pause, terminée ou supprimée ; quand vous changez de clé, la page transmet la nouvelle aux tâches actives. À l’exécution, le contenu de la tâche et les derniers messages de sa discussion vont au fournisseur de modèle choisi, comme pour une réponse ordinaire ; les actions de connecteurs réglées sur « demander à chaque fois » sont faites sans demander. Quand vous partagez une tâche, le serveur garde son nom, son contenu et ses horaires tels qu’ils sont à ce moment, ainsi que le nom de votre compte, et toute personne qui a le lien peut les lire sans se connecter, jusqu’à ce que vous appuyiez sur « Arrêter le partage » sur la page de ce lien ou supprimiez la tâche ; vos instructions, votre mémoire et vos clés n’en font pas partie. Les suggestions de la page Programmées sont faites en envoyant les titres et les débuts de vos 24 dernières discussions au plus, avec votre propre clé, à un petit modèle de votre fournisseur ; le résultat reste sur cet appareil et est refait une fois par jour. Si vous créez une tâche sans nom, son contenu est envoyé de la même façon à ce petit modèle pour lui en donner un.',
            'Espaces : le serveur conserve le nom et l’icône de l’espace, le code de sa page et de son programme d’arrière-plan, ses 12 dernières versions, ce qu’il enregistre, les fichiers qui y sont placés (dans votre propre dossier cloud), celles de vos données et les sites qu’il déclare utiliser, ainsi que son modèle, dans des tables que seul le serveur peut lire. La page d’un espace s’exécute dans votre navigateur, dans un cadre fermé : elle ne peut lire ni la page de Noureon, ni votre connexion, ni vos clés, et ne peut pas accéder elle-même au réseau ; tout ce qu’elle demande est récupéré par le serveur de Noureon, et seulement ce qu’elle a déclaré. Un espace que vous avez créé peut utiliser directement ce que vous avez dans Noureon : vos fichiers et l’occupation de votre stockage, discussions, projets, mémoire, tâches programmées, nom et e-mail du compte, réglages, Nouras, compétences, liens partagés, historique des réponses, consommation chez vos fournisseurs et connecteurs (jamais les clés, mots de passe ni connexions) ; il peut ajouter à votre mémoire, lancer ou mettre en pause vos tâches programmées et utiliser les actions de connecteurs que vous avez autorisées ; un espace partagé par quelqu’un d’autre énumère d’abord ce qu’il veut utiliser et vous le demande. Quand un espace lit un site, le site voit notre serveur, pas vous ; quand il interroge un modèle ou fait une recherche, la question et ce qui l’accompagne sont envoyés au fournisseur de modèle ou de recherche que vous avez choisi, avec votre propre clé. Quand le modèle crée un espace, il exécute d’abord quelques lignes pour voir à quoi ressemblent les vraies données ; ce qu’il voit est envoyé au fournisseur de modèle que vous avez choisi et rien n’en est conservé. Une clé dont un espace ouvert a besoin accompagne cette seule requête et est oubliée ensuite. Comme un programme d’arrière-plan s’exécute aussi page fermée, les clés qu’il utilise restent sur le serveur, chiffrées avec AES-256-GCM et liées à vous et à cet espace ; elles sont effacées quand le programme s’arrête, quand vous supprimez l’espace ou quand vous retirez cette clé dans Noureon. Lorsqu’un espace est créé ou modifié, votre navigateur en prend une image, envoyée à votre fournisseur de modèle si le modèle voit les images, pour qu’il vérifie son travail ; elle n’est pas conservée. Quand vous partagez un espace, le serveur conserve la page, le programme d’arrière-plan, le nom et l’icône tels qu’ils sont à cet instant, ainsi que votre nom de compte, lisibles sans connexion par toute personne qui a le lien ; ce qu’il enregistre et ses fichiers ne sont ajoutés que si vous cochez votre accord, et les fichiers sont alors copiés dans un dossier de stockage public (son adresse ne peut pas être devinée, mais toute personne qui a le lien peut les lire). Les clés et les connexions des connecteurs ne sont jamais partagées.'
          ]
        ]
      },
      {
        id: 'memory',
        h: '9. Mémoire',
        blocks: [
          [
            'Notes : Noureon garde de courtes notes sur vous (un fait chacune, avec vos propres mots qui le montrent, et la date où elle a été vue et utilisée). Quand vous êtes connecté, elles sont conservées dans votre espace de travail dans le cloud (protégé : seuls vous, et le serveur de Noureon quand il fait une réponse pour vous, peuvent les lire) ; pour un compte local, elles restent dans ce navigateur. Vous pouvez les lire, modifier, supprimer, exporter ou tout effacer à tout moment. Une note supprimée ne laisse que ses mots-clés pour ne pas être apprise de nouveau. Le journal des changements faits sans que vous le demandiez est gardé 30 jours pour que vous puissiez les annuler.',
            'Ce qui part vers un modèle : une courte première page de vos notes épinglées est placée dans les instructions système, et les quelques notes (et extraits de discussions passées) qui concernent votre message viennent après, chez le fournisseur du modèle choisi pour cette réponse. Quand le serveur de Noureon fait une réponse, il lit vos notes dans le cloud pour cette réponse et peut enregistrer les notes que le modèle a demandé de garder ; il ne garde aucune clé une fois la réponse terminée.',
            'Apprentissage et rangement : un petit modèle (par défaut le modèle économique du même fournisseur que votre réponse, ou celui que vous choisissez dans les réglages ; quand le serveur fait une réponse, il ne peut utiliser que la clé de ce fournisseur) lit ce que vous avez dit au dernier tour et décide s’il faut garder une note. Chaque note doit citer vos propres mots, et le programme le vérifie. De temps en temps, des groupes de notes qui se ressemblent (leur texte, pas vos discussions) sont envoyés à ce modèle pour être fusionnés ou remplacés ; rien n’est supprimé et vous pouvez annuler pendant 30 jours. Désactiver l’apprentissage arrête les deux ; désactiver l’utilisation empêche de donner les notes à un modèle.',
            'Construction à partir des discussions passées : seulement quand vous appuyez sur le bouton, les derniers messages que vous avez écrits dans vos 30 discussions les plus récentes sont envoyés à ce modèle pour faire des notes.',
            'Discussions passées : un index par mots-clés est fait dans ce navigateur à partir de vos discussions (les discussions temporaires et supprimées en sont exclues) ; il n’appelle aucun modèle. Quand le serveur fait une réponse pour un compte cloud, il lit le texte (pas les fichiers) de vos discussions les plus récentes dans votre espace cloud pour les parcourir pour cette réponse, et ne garde rien ensuite. La recherche par le sens est désactivée par défaut et demande votre consentement explicite : une fois donné, le texte de vos discussions passées, les images, vidéos, sons et documents que vous avez joints, et vos questions sont envoyés au modèle Gemini Embedding 2 (directement à Google, ou via OpenRouter) avec votre propre clé. Les vecteurs restent dans ce navigateur (chaque appareil construit les siens), sauf si vous activez aussi « Synchroniser avec le compte cloud », un interrupteur distinct réservé aux comptes cloud : ils sont alors conservés dans votre compte cloud (protégés pour que seuls vous, et le serveur de Noureon quand il fait une réponse pour vous, puissent les lire), et pour une réponse faite par le serveur, votre clé d’embedding accompagne la requête pour transformer votre question en vecteur et est jetée à la fin de la réponse. Désactiver la recherche, ou la synchronisation, supprime les vecteurs conservés. Une réponse garde aussi, pour ses sources, le nom et la date des discussions passées qu’elle a consultées (jamais leurs mots).',
            'Fichiers d\'un projet : pour une réponse faite par le serveur, les fichiers que vous avez ajoutés à un projet sont lus dans votre stockage cloud pour cette seule réponse : le texte est découpé en passages et cherché ; si le modèle voit les images, une image, des images d\'une vidéo (le modèle choisit où et combien ; elles sont réunies en une seule) (extraites avec ffmpeg sur le serveur) ou une page d\'un PDF numérisé (dessinée sur le serveur) sont réduites et montrées au modèle que vous avez choisi, dans cette seule réponse. Rien n\'est conservé ensuite ; dans un Conseil de modèles, chaque membre reçoit la même lecture en lecture seule. Avec la recherche par le sens activée (votre consentement ci-dessus), le texte de ces fichiers, leurs images, de courts extraits de leurs vidéos et enregistrements (découpés dans votre navigateur avec ffmpeg, un programme d\'environ 30 Mo que votre navigateur télécharge la première fois depuis le site de Noureon) et les pages des PDF numérisés sont envoyés de la même façon au modèle Gemini Embedding 2 avec votre propre clé. Noureon ne transcrit jamais un enregistrement : un enregistrement n\'est localisé que d\'après ce que le modèle d\'embedding y entend.',
            'Parole en texte : l’activer est un consentement à part, et le son n’est envoyé nulle part avant. Quand une réponse est faite dans ce navigateur, le son d’un enregistrement ou d’une vidéo que vous joignez est découpé en morceaux d’une minute dans votre navigateur (avec ffmpeg, un programme d’environ 30 Mo que votre navigateur télécharge la première fois depuis le site de Noureon) et chaque morceau est envoyé, avec votre propre clé, au modèle de parole du fournisseur choisi (OpenRouter ou Google), ou passe par Whisper ici, et alors il ne quitte jamais votre appareil (la première fois, votre navigateur télécharge le modèle Whisper, environ 250 Mo pour la taille small ou 80 Mo pour base, depuis Hugging Face (huggingface.co) et le garde ; vous pouvez le supprimer au même endroit). Quand une réponse est faite par le serveur de Noureon, c’est le serveur qui le fait pour la réponse, afin qu’elle continue quand la page est fermée : le fichier va au serveur (une vidéo que le modèle regarde est lue dans votre stockage cloud), le serveur le découpe avec ffmpeg et envoie chaque morceau au fournisseur avec votre clé pour cette seule réponse, ou lance Whisper lui-même ; le son et la clé ne sont pas conservés après la réponse. Le texte obtenu est conservé dans le message auquel il appartient quand c’est la page qui le fait (il est conservé et supprimé avec ce message et, si la synchronisation cloud est activée, stocké avec lui dans votre compte cloud) ; le texte que fait le serveur ne sert que pour cette réponse et n’est pas conservé par le serveur. Un modèle qui ne peut pas écouter reçoit le texte à la place du fichier. Au même endroit, vous pouvez indiquer la langue parlée dans les enregistrements ; c’est seulement un indice pour le modèle de parole et rien de plus n’est envoyé. Les enregistrements et les vidéos d’un projet sont transformés en texte un par un pendant que votre navigateur est ouvert, de la même façon (avec votre clé, ou avec Whisper dans ce navigateur), et le texte est conservé dans la source du projet : il est donc conservé et supprimé avec la source. Désactiver la parole en texte l’arrête ; le texte déjà fait reste avec son message ou sa source jusqu’à ce que vous le supprimiez.',
            'Mémoire du projet : en créant un projet, vous pouvez choisir « Ce projet uniquement » (impossible à modifier ensuite). Les conversations d’un tel projet ne lisent et n’ajoutent que les notes de ce projet (chaque note porte l’identifiant du projet) et n’utilisent pas votre mémoire générale ; les notes apprises là n’apparaissent pas dans les autres conversations, la recherche dans les conversations passées depuis le projet ne regarde que les conversations du même projet (et les conversations extérieures ne cherchent jamais dans celles du projet), et l’export des notes les laisse de côté. Supprimer le projet supprime ses notes. Elles sont conservées et envoyées comme les autres notes ; seule la portée diffère.',
            'Contrôles : Réglages → Mémoire contient les interrupteurs d’utilisation et d’apprentissage (et une pause), le choix du modèle, la liste des notes, l’export, tout effacer et la recherche par le sens. Les résumés de mémoire des versions précédentes ne sont plus utilisés.'
          ]
        ]
      },
      {
        id: 'voice',
        h: '10. Appareil photo et micro',
        blocks: [
          [
            'L’appareil photo et le micro ne sont utilisés qu’après que vous avez appuyé sur le bouton correspondant (sur téléphone, cela comprend le maintien de la zone de message d’une ligne pour parler) et accepté la demande d’autorisation du navigateur ; une photo prise est la pièce jointe que vous ajoutez et suit les règles des pièces jointes.',
            'Saisie vocale : appuyez sur le micro à côté de la zone de message pour enregistrer ; après ■ ou ↑, le son est transcrit et placé dans la zone (↑ envoie aussi le message), et ✕ jette l’enregistrement. La première fois, on vous dit où va le son et votre accord est demandé avant tout enregistrement. La transcription se fait comme réglé pour la transcription vocale : avec votre propre clé OpenRouter ou Gemini par le modèle vocal de ce fournisseur, ou avec Whisper sur cet appareil (le son ne quitte alors pas l’appareil ; le modèle est téléchargé depuis Hugging Face la première fois). Le son ne sert qu’à cela ; Noureon ne conserve pas l’enregistrement et il ne passe pas par le serveur de Noureon. Quand l’écran est en chinois traditionnel et que le texte revient en caractères simplifiés, il est converti en caractères traditionnels sur votre appareil. Sur téléphone, vous pouvez aussi maintenir la zone de message, quand elle tient sur une ligne, et parler : relâchez le doigt sur la moitié gauche pour arrêter (le texte va dans la zone), sur la moitié droite pour l’envoyer.'
          ]
        ]
      },
      {
        id: 'p2p',
        h: '11. Transfert d’appareil à appareil',
        blocks: [
          'Le transfert d’appareil à appareil utilise PeerJS : son serveur d’appairage public (0.peerjs.com) sert seulement à ce que deux appareils se trouvent, avec un code à 8 caractères ou un QR code. Une fois connectés, les éléments choisis (par exemple discussions, Nouras, réglages) vont directement entre les deux appareils sans passer par les serveurs de Noureon ni y être conservés. N’appairez que des appareils de confiance et vérifiez les éléments que vous allez envoyer.'
        ]
      },
      {
        id: 'logs',
        h: '12. Journaux, sécurité et limites de débit',
        blocks: [
          [
            'Les journaux de nos serveurs ont une ligne par événement et ne contiennent que des champs choisis un par un ; ni contenu de requête, ni clés, ni jetons, et les champs dont le nom ressemble à un secret sont masqués.',
            'Pour la sécurité et la stabilité, le serveur a des limites de débit, comptées par compte et conservées seulement dans la mémoire du serveur.',
            'Tout le trafic vers les serveurs de Noureon utilise HTTPS ; les clés et identifiants sur le serveur sont stockés chiffrés.',
            'Le site a une politique de sécurité de contenu (CSP) qui limite d’où la page peut charger et vers où elle peut se connecter.',
            'Le bac à sable a des limites de mémoire et de CPU, et le conteneur est supprimé à la fin de la réponse.',
            'Le serveur de navigateur enregistre pour l’agent navigateur uniquement le domaine du site, le type d’action et l’heure : ni contenu de page, ni image, ni mot de passe, ni code, ni donnée de carte.'
          ]
        ]
      },
      {
        id: 'analytics',
        h: '13. Analyse, publicité et suivi',
        blocks: [
          'Noureon n’a ni analyse intégrée, ni suivi publicitaire, ni scripts de suivi inter-sites, et ne vend pas de données personnelles. La page d’accueil avant la connexion et les pages publiques (Conditions d’utilisation, Politique de confidentialité, historique des mises à jour) n’ont pas non plus de scripts d’analyse. Les fournisseurs qui hébergent le site et les serveurs traitent des informations de connexion (par exemple des adresses IP et des journaux de requêtes) pour délivrer les pages et maintenir le service. Quiconque héberge lui-même Noureon et ajoute de l’analyse doit le décrire séparément.'
        ]
      },
      {
        id: 'retention',
        h: '14. Durée de conservation et suppression',
        blocks: [
          [
            'Données du navigateur : jusqu’à ce que vous les supprimiez ou effaciez les données du navigateur.',
            'L’espace de travail cloud : jusqu’à ce que vous le supprimiez ou supprimiez le compte ; connecté et synchronisé, suppressions et restaurations se synchronisent vers le cloud (avec des marqueurs de suppression). Les éléments de la corbeille peuvent être restaurés ou supprimés définitivement.',
            'Clés conservées temporairement sur le serveur : au plus 2 h 15 pour une réponse ordinaire, 30 minutes pour une image, 3 heures pour une recherche approfondie ; en général supprimées à la fin de la réponse.',
            'Conteneurs de bac à sable et contenu en mémoire : supprimés à la fin de la réponse.',
            'Fichiers cloud : les fichiers que plus aucune discussion n’utilise sont supprimés automatiquement après environ un jour ; le zip d’une compétence est supprimé avec la compétence, et un zip sur lequel aucune compétence ne pointe est retiré par le nettoyage quotidien.',
            'Identifiants sécurisés : jusqu’à ce que vous les supprimiez ou supprimiez le compte.',
            'Connexions des connecteurs : jusqu’à ce que vous vous déconnectiez (le jeton est alors révoqué auprès du service quand il le permet, et supprimé ici) ou supprimiez le compte.',
            'Journaux du serveur : seulement des enregistrements d’événements sans contenu, conservés selon les besoins d’exploitation. Les traces d’exécution (sans clés) sont conservées jusqu’à leur retrait ; la requête et les images de référence d’une image sont supprimées à la fin de l’image.',
            'Courriers adressés au support : conservés pour traiter votre question et, au besoin, supprimés à votre demande.',
            'Conversations partagées : un partage est conservé jusqu’à ce que vous le révoquiez, ou que sa conversation soit mise à la corbeille ou supprimée, ce qui rend le lien inutilisable aussitôt et efface l’instantané ; la trace (seulement le titre, l’autorisation et la date) reste dans Paramètres → Gestion des données → Éléments partagés jusqu’à ce que vous la retiriez. Les fichiers copiés pour un partage sont supprimés par le nettoyage après sa fin. Les signalements concernant un partage sont conservés jusqu’à son examen. Une conversation copiée par quelqu’un depuis un partage lui appartient et subsiste après la fin du partage.',
            'Projets partagés : les membres, les liens d’invitation et les notes de mémoire d’un projet partagé sont conservés jusqu’à ce que le propriétaire retire le membre, renouvelle ou retire les liens, ou supprime le projet (ce qui les supprime avec lui) ; une personne qui part ou est retirée est enregistrée comme retirée pour qu’un ancien lien ne la ramène pas, et cet enregistrement est supprimé avec le projet ou avec son compte. Les copies gardées pour le propriétaire quand un membre est parti ou a été retiré sont des conversations du propriétaire et restent jusqu’à ce qu’il les supprime (ou avec le projet).',
            'Agent navigateur : le navigateur et tout ce qu’il contient sont supprimés à la fin de la tâche ; l’état de connexion est conservé jusqu’à ce que vous vous déconnectiez d’un site, le supprimiez ou supprimiez le compte ; si vous choisissez d’être déconnecté après 1 mois, 3 mois, 6 mois ou 1 an sans utilisation, une connexion inutilisée pendant cette durée est supprimée (Paramètres → Agent navigateur) ; les mots de passe enregistrés restent jusqu’à ce que vous les supprimiez ou supprimiez le compte ; les codes d’invitation restent avec le compte.',
            'Tâches programmées : une tâche est conservée jusqu’à ce que vous la supprimiez ou supprimiez le compte ; ses clés ne sont conservées que tant qu’elle est active et sont effacées quand elle est mise en pause, terminée ou supprimée. La copie partagée est supprimée quand vous arrêtez le partage, supprimez la tâche ou le compte ; ce que d’autres ont déjà ajouté à leurs tâches leur reste.',
            'Espaces : un espace, ce qu’il enregistre et ses versions précédentes sont conservés jusqu’à ce que vous supprimiez l’espace ou le compte ; les clés de son programme d’arrière-plan sont effacées quand le programme s’arrête ou que l’espace est supprimé. La copie partagée est supprimée quand vous arrêtez le partage, supprimez l’espace ou le compte ; ce que d’autres ont déjà ajouté à leurs espaces leur reste.'
          ]
        ]
      },
      {
        id: 'rights',
        h: '15. Vos choix et vos droits',
        blocks: [
          [
            'Ne vous connectez pas à un compte cloud, et aucune donnée d’espace de travail ne quitte votre appareil (hormis les requêtes que vous envoyez aux fournisseurs).',
            'Dans Réglages → Confidentialité, choisissez de produire les réponses sur votre seul appareil, et l’historique et les clés ne sont pas envoyés à nos serveurs.',
            'Désactivez l’apprentissage et la recherche par le sens dans Réglages → Mémoire pour arrêter ces flux de données.',
            'Exportez, importez, supprimez, restaurez ou supprimez définitivement vos données à tout moment ; utilisez « Effacer tous les enregistrements et données » pour vider ce navigateur.',
            'Consultez, remplacez ou supprimez vos identifiants sécurisés, vos connecteurs, vos compétences et vos règles de sites.',
            'Pour obtenir, corriger ou supprimer les données de votre compte cloud, écrivez à support@noureon.com depuis l’e-mail d’inscription ; nous répondrons dans un délai raisonnable. Selon la loi de votre lieu de résidence, vous pouvez aussi avoir des droits d’accès, de rectification, d’effacement, de limitation, de portabilité et d’opposition ; écrivez-nous pour les exercer.'
          ]
        ]
      },
      {
        id: 'children',
        h: '16. Enfants et transferts internationaux',
        blocks: [
          [
            'Noureon n’est pas un service conçu pour les enfants. Les fournisseurs que vous utilisez ont aussi des règles d’âge ; respectez-les.',
            'Les fournisseurs que vous choisissez et l’infrastructure que nous utilisons peuvent se trouver dans différents pays ; les données peuvent donc être traitées hors de votre lieu de résidence.'
          ]
        ]
      },
      {
        id: 'thirdparties',
        h: '17. Les services tiers en bref',
        blocks: [
          [
            'Supabase : vérification des comptes, base de données et stockage de fichiers (pour la synchronisation cloud et l’exécution sur le serveur).',
            'Cloudflare : le contrôle anti-robot Turnstile.',
            'Google Gemini, OpenRouter, NVIDIA, OpenCode Go, Tavily, TinyFish : les fournisseurs de modèles et de recherche que vous configurez.',
            'GitHub : téléchargements et icônes des outils en ligne de commande, et code source.',
            'Google : la connexion avec un compte Google et le sélecteur de fichiers Google Drive des projets (scripts de apis.google.com et accounts.google.com).',
            'Hugging Face : les modèles vocaux Whisper que votre navigateur télécharge quand vous utilisez Whisper pour la transcription.',
            'Google, Notion, Linear, Miro, Canva, Context7, Upstash, Vercel, GitHub, Supabase, Hugging Face, Pally, ether.fi : les services que vous connectez comme connecteurs, quand vous les connectez (chacun a ses propres conditions et sa politique de confidentialité).',
            'Resend : envoie le courrier du serveur de Noureon : avis de sécurité sur votre compte (avec l’appareil, l’adresse IP et à peu près d’où), invitations à un projet partagé (avec le nom de la personne qui invite et le nom du projet), avis qu’un partage a été retiré ou rétabli, et le courrier que nous recevons nous-mêmes (un signalement sur un partage ou, quand vous appuyez sur « Rejoindre la liste d’attente » d’un connecteur, l’adresse e-mail et l’identifiant de votre compte ainsi que l’adresse que vous avez saisie pour le compte avec lequel vous vous connecterez, envoyés à notre boîte d’assistance). Un courrier contient l’adresse du destinataire et son texte, et Resend le traite selon ses propres conditions.',
            'Vercel : hébergement et diffusion du site.',
            'jsDelivr : chargement de Python dans le navigateur (Pyodide).',
            'PeerJS : le serveur d’appairage du transfert d’appareil à appareil.',
            'Google Forms : retours et propositions de Noura (si l’exploitant le configure).',
            'Un service d’envoi d’e-mails : courriers de vérification et de récupération des comptes.'
          ],
          'Chacun de ces services a sa propre politique de confidentialité.'
        ]
      },
      {
        id: 'selfhost',
        h: '18. L’héberger vous-même',
        blocks: [
          'Si vous hébergez Noureon vous-même, ne versez jamais de vraies clés de fournisseur, identifiants SMTP, clés Resend, clés de service Supabase, URL Google Apps Script ou autres secrets dans le dépôt ; utilisez des variables d’environnement pour les réglages côté serveur, et gardez les clés de fournisseur dans les réglages locaux, sauf si vous avez un plan distinct de gestion de secrets chiffrés. Si le déploiement ajoute de l’analyse, son propriétaire doit le décrire séparément.'
        ]
      },
      {
        id: 'changes',
        h: '19. Modification de cette politique',
        blocks: [
          'Nous pouvons modifier cette politique avec l’évolution des fonctions. La nouvelle version est publiée sur cette page avec la date en tête mise à jour, et les changements importants figurent aussi dans l’historique des mises à jour (noureon.com/updates). PRIVACY.md sur GitHub est mis à jour en même temps.'
        ]
      },
      {
        id: 'contact',
        h: '20. Nous contacter',
        blocks: [
          'Pour les questions de confidentialité, de compte, de synchronisation, de courrier ou de données : support@noureon.com. Merci de ne pas joindre de clés API, de mots de passe de synchronisation ni de données de récupération.'
        ]
      }
    ]
  }
};
