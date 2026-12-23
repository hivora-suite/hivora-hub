# vendor/

`hivora-sketch-<version>.tgz` : l'éditeur de schémas Hivora Sketch (dépôt frère `../hivora-sketch`), empaqueté.
Il est installé par `npm ci` comme toute dépendance (`file:vendor/…`, intégrité vérifiée par le lockfile).

Mise à jour : dans `hivora-sketch`, `npm run release` (build, tests, archive copiée ici), puis ici
`npm install ./vendor/hivora-sketch-<version>.tgz` et reconstruire l'image.
