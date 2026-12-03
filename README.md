# BreakRide (prototype)

A student carpool board for academic breaks that splits fuel costs fairly. Built as a class prototype for a Systems Analysis and Design project.

- **Open it:** the GitHub Pages link for this repository. No sign-in is needed.
- **Synthetic data only.** No real people, contact details or payments.
- **How it works:** open the "How this system works" page in the app for the target user, value model, requirements, DFDs, BPM, test log and AI use log.

## Files

| File | What it holds |
|---|---|
| `index.html` | The page, including the static "How this system works" end page |
| `rules.js` | Data layer (localStorage keys `members`, `rides`, `bookings`, `breaks`) and every business rule |
| `app.js` | Screens, navigation and the role selector |
| `styles.css` | Styles |
| `diagrams/` | Context diagram, Level-0 and Level-1 DFDs, and the BPM as SVG, plus `make_diagrams.py`, which generates them |

## Run it locally

```
python -m http.server 8765
```

Then open http://localhost:8765.
