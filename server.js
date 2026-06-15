const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'puzzles.db');
const CACHE_DIR = path.join(__dirname, 'cache');

// Ensure cache folder exists
if (!fs.existsSync(CACHE_DIR)) {
  fs.mkdirSync(CACHE_DIR);
}

// Serve static frontend files
app.use(express.static(path.join(__dirname, 'public')));

// SQLite database connection helper
function getDb() {
  return new sqlite3.Database(DB_PATH);
}

// URL generation helper (obfuscation formula)
function getPuzzleUrl(id) {
  const b = parseInt(id, 10);
  const f = b * 7 + 1048583;
  const g = ((b & 4095) * 69069) & 255;
  const e = (f << 8) | g;
  const hex = (e >>> 0).toString(16);
  return `https://ucdevs.com/ujc/puzw/user/${hex}.png`;
}

// 1. API: List and filter puzzles
app.get('/api/puzzles', (req, res) => {
  const db = getDb();
  
  const search = req.query.search || '';
  const width = req.query.width ? parseInt(req.query.width, 10) : null;
  const height = req.query.height ? parseInt(req.query.height, 10) : null;
  
  const minWidth = req.query.min_width ? parseInt(req.query.min_width, 10) : null;
  const maxWidth = req.query.max_width ? parseInt(req.query.max_width, 10) : null;
  const minHeight = req.query.min_height ? parseInt(req.query.min_height, 10) : null;
  const maxHeight = req.query.max_height ? parseInt(req.query.max_height, 10) : null;
  
  const colorType = req.query.color_type !== undefined && req.query.color_type !== '' ? parseInt(req.query.color_type, 10) : null;
  const guessingRequired = req.query.guessing_required !== undefined && req.query.guessing_required !== '' ? parseInt(req.query.guessing_required, 10) : null;
  
  const minDifficulty = req.query.min_difficulty ? parseFloat(req.query.min_difficulty) : null;
  const maxDifficulty = req.query.max_difficulty ? parseFloat(req.query.max_difficulty) : null;
  
  const minRating = req.query.min_rating ? parseFloat(req.query.min_rating) : null;
  const maxRating = req.query.max_rating ? parseFloat(req.query.max_rating) : null;
  
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(500, Math.max(1, parseInt(req.query.limit, 10) || 50));
  const offset = (page - 1) * limit;
  
  // Sorting
  const allowedSortFields = ['id', 'width', 'height', 'title', 'author', 'rating', 'difficulty', 'rating_aux'];
  const sortBy = allowedSortFields.includes(req.query.sort_by) ? req.query.sort_by : 'id';
  const sortOrder = req.query.sort_order === 'DESC' ? 'DESC' : 'ASC';
  
  const conditions = [];
  const params = [];
  
  if (search) {
    conditions.push('(title LIKE ? OR author LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  if (width !== null) {
    conditions.push('width = ?');
    params.push(width);
  }
  if (height !== null) {
    conditions.push('height = ?');
    params.push(height);
  }
  if (minWidth !== null) {
    conditions.push('width >= ?');
    params.push(minWidth);
  }
  if (maxWidth !== null) {
    conditions.push('width <= ?');
    params.push(maxWidth);
  }
  if (minHeight !== null) {
    conditions.push('height >= ?');
    params.push(minHeight);
  }
  if (maxHeight !== null) {
    conditions.push('height <= ?');
    params.push(maxHeight);
  }
  if (colorType !== null) {
    conditions.push('color_type = ?');
    params.push(colorType);
  }
  if (guessingRequired !== null) {
    conditions.push('guessing_required = ?');
    params.push(guessingRequired);
  }
  if (minDifficulty !== null) {
    conditions.push('difficulty >= ?');
    params.push(minDifficulty);
  }
  if (maxDifficulty !== null) {
    conditions.push('difficulty <= ?');
    params.push(maxDifficulty);
  }
  if (minRating !== null) {
    conditions.push('rating >= ?');
    params.push(minRating);
  }
  if (maxRating !== null) {
    conditions.push('rating <= ?');
    params.push(maxRating);
  }
  
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  
  const countQuery = `SELECT COUNT(*) as total FROM puzzles ${whereClause}`;
  const selectQuery = `SELECT * FROM puzzles ${whereClause} ORDER BY ${sortBy} ${sortOrder} LIMIT ? OFFSET ?`;
  
  db.get(countQuery, params, (err, countRow) => {
    if (err) {
      console.error(err);
      res.status(500).json({ error: 'Database query failed' });
      db.close();
      return;
    }
    
    const total = countRow ? countRow.total : 0;
    
    const queryParams = [...params, limit, offset];
    
    db.all(selectQuery, queryParams, (err, rows) => {
      if (err) {
        console.error(err);
        res.status(500).json({ error: 'Database query failed' });
      } else {
        res.json({
          puzzles: rows,
          total,
          page,
          limit,
          pages: Math.ceil(total / limit)
        });
      }
      db.close();
    });
  });
});

// 2. Proxy and Cache PNG solved grids
app.get('/api/proxy-png/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    return res.status(400).json({ error: 'Invalid puzzle ID' });
  }
  
  const cachedFile = path.join(CACHE_DIR, `puzzle_${id}.png`);
  
  // Serve from cache if available
  if (fs.existsSync(cachedFile)) {
    res.setHeader('X-Cache', 'HIT');
    return res.sendFile(cachedFile);
  }
  
  // Fetch from official server and save to cache
  const url = getPuzzleUrl(id);
  console.log(`Proxy Cache MISS: Fetching ID #${id} from ${url}...`);
  
  try {
    const response = await fetch(url);
    if (!response.ok) {
      return res.status(404).json({ error: `Puzzle #${id} not found on Nonograms Katana server.` });
    }
    
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length < 100) {
      return res.status(404).json({ error: 'Invalid PNG file size' });
    }
    
    // Save locally
    fs.writeFileSync(cachedFile, buffer);
    console.log(`Successfully cached puzzle #${id} locally.`);
    
    res.setHeader('X-Cache', 'MISS');
    res.setHeader('Content-Type', 'image/png');
    res.send(buffer);
  } catch (err) {
    console.error(`Error caching puzzle #${id}:`, err.message);
    res.status(500).json({ error: 'Proxy fetch failed' });
  }
});

// Start the server
app.listen(PORT, () => {
  console.log(`===============================================`);
  console.log(`Nonograms Katana Explorer Server started!`);
  console.log(`URL: http://localhost:${PORT}`);
  console.log(`===============================================`);
});
