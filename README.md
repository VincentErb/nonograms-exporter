# Nonograms Katana Explorer

A lightweight, local web application to browse, filter, and bulk-export puzzles from the Nonograms Katana database.

## Features

- **Database Explorer:** Browse and search all 213,655 puzzles locally.
- **Advanced Filtering:** Filter by grid dimensions (presets or custom ranges), color type, user rating, difficulty stars, and logical solvability (excluding puzzles requiring guessing).
- **Vector Previews:** Preview both Solved and Unsolved views rendered dynamically on HTML5 Canvas.
- **Single SVG Export:** Download high-quality solved or unsolved vector SVGs.
- **Bulk PDF Export:** Export a filtered queue of unsolved puzzles (up to 500) into a print-ready A4 PDF document with **2 puzzles per page**, complete with single-line metadata, clue numbers, and cancelable progress tracking.

## Tech Stack

- **Backend:** Node.js, Express, SQLite3
- **Frontend:** Vanilla HTML5, CSS3, JavaScript (Canvas API)
- **PDF Compilation:** jsPDF (loaded client-side)

## Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Start the Server
```bash
node server.js
```

### 3. Open the Web App
Open your web browser and navigate to:
[http://localhost:3000](http://localhost:3000)
