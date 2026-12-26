# Μηχανή, φάση 1: ποιος κάνει τι

`src/core/types.ts` και `src/core/catalog.ts` είναι το κοινό συμβόλαιο.

| Μέρος | Φάκελοι | Σελίδα δοκιμής |
|---|---|---|
| Προσομοίωση | `src/core/`, `test/` | `npm test` |
| Κόσμος: τοίχοι, πατώματα, έπιπλα, κάμερα, φως | `src/render/world*`, `src/camera.ts`, `src/lighting.ts`, `src/pipeline.ts` | `dev/world.html` |
| Πλήθος | `src/render/crowd*`, `public/models/crowd/`, `art/blender/crowd.py` | `dev/crowd.html` |
| Εργαλεία χτισίματος και μενού | `src/build/` | `dev/build.html` |
| Ένωση | `src/main.ts`, `index.html` | `/` |

Κανόνες
- Η προσομοίωση δεν εισάγει ποτέ Three.js ούτε αγγίζει DOM. Σταθερό βήμα 10 Hz, δικό της Random με seed, ίδιο αποτέλεσμα κάθε φορά.
- Τα γραφικά διαβάζουν το `GameState`, δεν το αλλάζουν. Αλλαγές μόνο με `sim.do(command)`.
- Το δείγμα της φάσης 0 (`sample.html`, `src/sample.ts`) πρέπει να δουλεύει ίδιο.
- Μέσα στο `src/core` τα import έχουν κατάληξη `.ts` και δεν χρησιμοποιούνται enum/namespace, ώστε να τρέχουν οι δοκιμές στο Node χωρίς εργαλεία.

# Φάση 2: μικρό νοσοκομείο

Συμβόλαιο: `src/core/types.ts`, `catalog.ts`, `levels.ts`. Αλλαγές εκεί κάνει μόνο ο υπεύθυνος της μηχανής. Οι τιμές και οι αριθμοί ισορροπίας μένουν στα `catalog.ts` και `levels.ts`.

Διαδρομή ασθενή: είσοδος → **ρεσεψιόν** (`reception_desk` στον διάδρομο, ρεσεψιονίστ, `stage: register`) → **ιατρείο** (διάγνωση, `stage: diagnose`) → **φαρμακείο** ή **ξεφούσκωμα** (`stage: treat`) → γιατρεύτηκε (`done`), χαρά και έξοδος. Κάθε δωμάτιο χρεώνει `fee` στο τέλος της επίσκεψης.

Χρήματα: `state.money` (null = όλα δωρεάν, για δοκιμές). `sim.cost(command)`, πρόβλημα `noMoney`, γεγονότα `paid`, `wages`, `help`.
Φήμη: `state.reputation` 0..100. Πίστα: `state.level`, στόχοι στο `LEVELS`, γεγονότα `levelWon` / `levelLost`. Μετά τη νίκη μπορείς να συνεχίσεις ελεύθερα.

| Subagent | Αρχεία που αλλάζει |
|---|---|
| Μηχανή | `src/core/`, `test/` |
| Γραφικά | `art/blender/`, `public/models/`, `src/render/crowd.ts`, και από το `catalog.ts` μόνο τα `parts`/`spots` των `reception_desk`, `pharmacy_counter` |
| Οθόνη | `src/build/`, `src/main.ts`, `dev/build.*` |
| Ταχύτητα | `src/render/world*`, `src/pipeline.ts`, `src/lighting.ts`, `src/camera.ts`, `dev/world.*` |

# Φάση 3: πλήρες νοσοκομείο

Συμβόλαιο: `types.ts` (έκδοση κατάστασης 2). Ο νέος κώδικας της οθόνης και των γραφικών διαβάζει μόνο αυτά.

**12 δωμάτια.** Ασθενείς: `gp`, `scanner`, `deflation`, `pharmacy`, `salon`, `wash`, `thaw`, `workshop`. Υποστήριξη: `toilet`, `staffroom`, `training`, `research`.

**12 αρρώστιες** (το look του ασθενή είναι η αρρώστια του):

| look | Όνομα | Πώς φαίνεται | Θεραπεία | Σκέψη |
|---|---|---|---|---|
| patient_balloon | Μπαλονίτιδα | φουσκωμένος | deflation | pin |
| patient_nose | Μυτοφουσκία | τεράστια στρογγυλή κόκκινη μύτη | deflation | nose |
| patient_spaghetti | Σπαγγετομαλλίαση | μακαρόνια για μαλλιά | salon (ή pharmacy) | spaghetti |
| patient_flower | Λουλουδίτιδα | μπουκέτο φυτρώνει στο κεφάλι | salon | flower |
| patient_rainbow | Ουρανιοτοξίαση | αλλάζει χρώματα | wash (ή pharmacy) | rainbow |
| patient_jam | Μαρμελαδίτιδα | πασαλειμμένος κολλώδη μαρμελάδα | wash | jam |
| patient_ice | Παγωνίτιδα | μισός παγάκι | thaw | ice |
| patient_cloud | Συννεφίτιδα | συννεφάκι με βροχή πάνω από το κεφάλι | thaw | cloud |
| patient_robot | Ρομποτίαση | μεταλλικό σώμα, κεραία, βίδες | workshop | bolt |
| patient_magnet | Μαγνητίτιδα | πεταλοειδής μαγνήτης στο κεφάλι με κουτάλια κολλημένα | workshop | magnet |
| patient_spots | Πουαδίτιδα | μεγάλες πολύχρωμες βούλες | pharmacy | spots |
| patient_bunny | Κουνελαυτίτιδα | μακριά αυτιά κουνελιού και δόντια | pharmacy | carrot |

**Κανόνες παιχνιδιού**
- Διάγνωση: μετά το ιατρείο κάποιοι χρειάζονται και σαρωτή (`stage: scan`), αλλά μόνο αν ο σαρωτής είναι στο `unlocked`. Γιατρός με περισσότερα αστέρια τον χρειάζεται σπανιότερα.
- Προσωπικό: `skill` 1..3 αστέρια (πιο γρήγορη δουλειά, λιγότερη φθορά), `energy` πέφτει με τη δουλειά. Κουρασμένος δουλεύει πιο αργά και πάει μόνος του στο δωμάτιο ξεκούρασης, αν υπάρχει. Στη Σχολή ανεβαίνει το `learned`.
- Επιστάτης (`handyman`): επισκευάζει μόνος του ό,τι φθείρεται, πρώτα ό,τι ζήτησε ο παίκτης με `repair`.
- Μηχανήματα: `wear` ανεβαίνει σε κάθε θεραπεία. Από 0.75 καπνίζει, στο 1 σκάει (`broken`): κλείνει, ο ασθενής γυρίζει στην ουρά μουτζουρωμένος και γελαστός. Κανείς δεν παθαίνει κακό.
- Τουαλέτα: μερικοί ασθενείς τη χρειάζονται όσο περιμένουν. Χωρίς τουαλέτα χάνουν υπομονή πιο γρήγορα.
- Έρευνα: γιατρός στο `research` ανεβάζει το `research.progress`. Στο 1 ανοίγει το δωμάτιο.
- Συμβάντα (`happening`), ένα κάθε φορά: επείγον (δέχεσαι ή όχι, ομάδα με την ίδια αρρώστια και χρονόμετρο), επιδημία (πολλοί με την ίδια αρρώστια), επισκέπτης VIP (κάνει βόλτα, κοιτάζει δωμάτια, δίνει φήμη και δώρο). Αποτυχία = μικρή απώλεια φήμης, ποτέ τέλος παιχνιδιού.
- `calm` = λειτουργία χωρίς άγχος.
- 6 πίστες στο `levels.ts`, με 1 έως 3 αστέρια από τον χρόνο. Κάθε πίστα προσθέτει λίγα καινούρια. Το ελεύθερο παιχνίδι έχει όλα τα δωμάτια ανοιχτά.

**Ποιος αλλάζει τι** (κανείς δεν αγγίζει αρχείο άλλου· αν χρειάζεται, το γράφει στην αναφορά του)

| Subagent | Αρχεία |
|---|---|
| Μηχανή | `src/core/` εκτός από `items.ts`, `test/` |
| Μηχανήματα | `src/core/items.ts` (μέγεθος, parts, spots των αντικειμένων φάσης 3), `art/blender/props.py`, `counters.py`, νέα `art/blender/machines*.py`, `public/models/props.glb`, `src/render/world*`, `src/effects.ts`, `dev/world.*` |
| Χαρακτήρες | `art/blender/characters.py`, `crowd.py`, νέα `art/blender/patients*.py`, `public/models/characters`, `public/models/crowd`, `src/render/crowd.ts`, `src/render/bubbles.ts`, `dev/crowd.*` |
| Οθόνη | `src/build/`, `src/main.ts`, `index.html`, `dev/build.*` |
