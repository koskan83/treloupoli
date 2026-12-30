# Τρελουπούλη

Παιχνίδι στα ελληνικά εμπνευσμένο από το Theme Hospital, φτιαγμένο με [Three.js](https://threejs.org) και [Vite](https://vitejs.dev). Τρέχει στον browser, και παίζει και χωρίς ίντερνετ (PWA).

## Χτίσιμο

Χρειάζεται [Node.js](https://nodejs.org).

```bash
npm install
npm run dev      # ανάπτυξη
npm run build    # έλεγχος τύπων + production build στο dist/
npm test         # δοκιμές
```

## Κλαδιά

- `main` — ο πηγαίος κώδικας (`src/`, δοκιμές, αρχεία)
- `gh-pages` — το έτοιμο build που σερβίρεται ως σελίδα

## Κώδικας

Όλος ο κώδικας είναι στο `src/` (TypeScript). Τα 3D μοντέλα είναι στο `public/models`, τα σχέδια στο `art/`, και το πλάνο ανάπτυξης στο `PLAN.md`.
