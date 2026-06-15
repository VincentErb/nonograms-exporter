let currentPage = 1;
const limitPerPage = 50;

let activePuzzle = null; // Stores parsed data for current puzzle
let currentSolvedTab = false; // State of the tab: true = solved, false = unsolved

const form = document.getElementById('filter-form');
const searchInput = document.getElementById('search-input');
const sizePreset = document.getElementById('size-preset');
const customSizeControls = document.getElementById('custom-size-controls');
const logicOnlyToggle = document.getElementById('logic-only-toggle');
const typeBw = document.getElementById('type-bw');
const typeColor = document.getElementById('type-color');
const minDifficulty = document.getElementById('min-difficulty');
const maxDifficulty = document.getElementById('max-difficulty');
const minRating = document.getElementById('min-rating');
const sortBy = document.getElementById('sort-by');
const sortOrder = document.getElementById('sort-order');

const prevPageBtn = document.getElementById('prev-page');
const nextPageBtn = document.getElementById('next-page');
const pageNumLabel = document.getElementById('page-num');
const resultsCountLabel = document.getElementById('results-count');
const puzzlesGrid = document.getElementById('puzzles-grid');
const totalDbCount = document.getElementById('total-db-count');
const clearSearchBtn = document.getElementById('clear-search-btn');

// Detail Modal Elements
const detailModal = document.getElementById('detail-modal');
const closeModalBtn = document.getElementById('close-modal-btn');
const tabSolved = document.getElementById('tab-solved');
const tabUnsolved = document.getElementById('tab-unsolved');
const puzzleCanvas = document.getElementById('puzzle-canvas');
const hiddenCanvas = document.getElementById('hidden-image-canvas');
const hiddenCtx = hiddenCanvas.getContext('2d');

const btnExportSolved = document.getElementById('btn-export-solved');
const btnExportUnsolved = document.getElementById('btn-export-unsolved');

// PDF Export Elements
const pdfLimitInput = document.getElementById('pdf-limit-input');
const btnPdfExport = document.getElementById('btn-pdf-export');
const pdfProgressModal = document.getElementById('pdf-progress-modal');
const pdfProgressStatus = document.getElementById('pdf-progress-status');
const pdfProgressBarFill = document.getElementById('pdf-progress-bar-fill');
const btnCancelPdf = document.getElementById('btn-cancel-pdf');

// Setup form and controls event listeners
searchInput.addEventListener('input', () => {
  clearSearchBtn.style.display = searchInput.value ? 'block' : 'none';
  debouncedFetch(1);
});

clearSearchBtn.addEventListener('click', () => {
  searchInput.value = '';
  clearSearchBtn.style.display = 'none';
  fetchPuzzles(1);
});

sizePreset.addEventListener('change', () => {
  if (sizePreset.value === 'custom') {
    customSizeControls.classList.remove('hidden');
  } else {
    customSizeControls.classList.add('hidden');
  }
  fetchPuzzles(1);
});

// Helper for live custom range inputs
['min-width', 'max-width', 'min-height', 'max-height'].forEach(id => {
  document.getElementById(id).addEventListener('input', () => {
    fetchPuzzles(1);
  });
});

[logicOnlyToggle, typeBw, typeColor, minDifficulty, maxDifficulty, minRating, sortBy, sortOrder].forEach(el => {
  el.addEventListener('change', () => fetchPuzzles(1));
});

prevPageBtn.addEventListener('click', () => {
  if (currentPage > 1) fetchPuzzles(currentPage - 1);
});

nextPageBtn.addEventListener('click', () => {
  fetchPuzzles(currentPage + 1);
});

// Debounce helper for search input
let searchTimeout;
function debouncedFetch(page) {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => {
    fetchPuzzles(page);
  }, 300);
}

// Convert RGB to HEX
function rgbToHex(r, g, b) {
  return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

// Fetch stats and initialize total count
async function fetchStats() {
  try {
    const res = await fetch('/api/puzzles?limit=1');
    const data = await res.json();
    totalDbCount.textContent = data.total.toLocaleString();
  } catch (e) {
    totalDbCount.textContent = 'Error';
  }
}

// Fetch puzzles based on active filters
async function fetchPuzzles(page = 1) {
  puzzlesGrid.innerHTML = `
    <div class="loader-wrapper">
      <div class="spinner"></div>
      <p>Searching database...</p>
    </div>
  `;
  
  let sizeParams = '';
  const preset = sizePreset.value;
  if (preset === 'custom') {
    const minW = document.getElementById('min-width').value;
    const maxW = document.getElementById('max-width').value;
    const minH = document.getElementById('min-height').value;
    const maxH = document.getElementById('max-height').value;
    sizeParams = `&min_width=${minW}&max_width=${maxW}&min_height=${minH}&max_height=${maxH}`;
  } else if (preset !== 'all') {
    const [w, h] = preset.split('x');
    sizeParams = `&width=${w}&height=${h}`;
  }
  
  let typeParam = '';
  if (typeBw.checked && !typeColor.checked) typeParam = '&color_type=0';
  if (!typeBw.checked && typeColor.checked) typeParam = '&color_type=1';
  if (!typeBw.checked && !typeColor.checked) typeParam = '&color_type=2'; // forces empty list
  
  const logicParam = logicOnlyToggle.checked ? '&guessing_required=0' : '';
  const diffParam = `&min_difficulty=${minDifficulty.value}&max_difficulty=${maxDifficulty.value}`;
  const ratingParam = minRating.value !== '0' ? `&min_rating=${minRating.value}` : '';
  const searchParam = searchInput.value ? `&search=${encodeURIComponent(searchInput.value)}` : '';
  const sortingParam = `&sort_by=${sortBy.value}&sort_order=${sortOrder.value}`;
  
  const queryUrl = `/api/puzzles?page=${page}&limit=${limitPerPage}${searchParam}${sizeParams}${typeParam}${logicParam}${diffParam}${ratingParam}${sortingParam}`;
  
  try {
    const res = await fetch(queryUrl);
    const data = await res.json();
    
    currentPage = data.page;
    resultsCountLabel.textContent = data.total.toLocaleString();
    
    renderGrid(data.puzzles);
    updatePagination(data.page, data.pages);
  } catch (e) {
    puzzlesGrid.innerHTML = `
      <div class="loader-wrapper">
        <p style="color: var(--accent-error);">Failed to fetch puzzles from server.</p>
      </div>
    `;
  }
}

// Render the grid list
function renderGrid(puzzles) {
  if (puzzles.length === 0) {
    puzzlesGrid.innerHTML = `
      <div class="loader-wrapper">
        <p>No puzzles match your filter criteria.</p>
      </div>
    `;
    return;
  }
  
  puzzlesGrid.innerHTML = '';
  
  puzzles.forEach(p => {
    const card = document.createElement('div');
    card.className = 'puzzle-card';
    
    const isColored = p.color_type === 1;
    const badgeText = isColored ? 'Color' : 'B&W';
    const badgeClass = isColored ? 'badge-color' : 'badge-bw';
    const logicSolvableText = p.guessing_required === 0 ? '' : `
      <div class="card-flag-guessing">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
        Tiptoe / Guessing
      </div>
    `;
    
    card.innerHTML = `
      <div class="card-header">
        <span class="card-id">#${p.id}</span>
        <span class="badge ${badgeClass}">${badgeText}</span>
      </div>
      <h3 class="card-title">${p.title || `Puzzle #${p.id}`}</h3>
      <p class="card-author">by ${p.author || 'Unknown'}</p>
      <div class="card-spec-grid">
        <div class="card-spec-item">
          <span class="card-spec-lbl">Grid Size</span>
          <span class="card-spec-val">${p.width} x ${p.height}</span>
        </div>
        <div class="card-spec-item">
          <span class="card-spec-lbl">Difficulty</span>
          <span class="card-spec-val">${p.difficulty.toFixed(1)} ★</span>
        </div>
        <div class="card-spec-item">
          <span class="card-spec-lbl">Rating</span>
          <span class="card-spec-val">${p.rating.toFixed(1)} ★</span>
        </div>
      </div>
      ${logicSolvableText}
    `;
    
    card.addEventListener('click', () => openModal(p));
    puzzlesGrid.appendChild(card);
  });
}

// Update pagination buttons state
function updatePagination(page, totalPages) {
  currentPage = page;
  pageNumLabel.textContent = `Page ${page} of ${Math.max(1, totalPages)}`;
  
  prevPageBtn.disabled = page <= 1;
  nextPageBtn.disabled = page >= totalPages;
}

// Extract grid pixel array from image element
function extractGridFromPng(img, width, height) {
  hiddenCanvas.width = width;
  hiddenCanvas.height = height;
  hiddenCtx.drawImage(img, 0, 0);
  
  const imgData = hiddenCtx.getImageData(0, 0, width, height);
  const data = imgData.data;
  
  const grid = [];
  for (let y = 0; y < height; y++) {
    const row = [];
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];
      
      const isWhite = r === 255 && g === 255 && b === 255;
      const isTransparent = a === 0;
      const filled = (a > 128) && !isWhite && !isTransparent;
      
      let color = '#000000';
      if (filled) {
        color = rgbToHex(r, g, b);
      }
      row.push({ filled, color });
    }
    grid.push(row);
  }
  return grid;
}

// Calculate clues from grid array
function calculateClues(width, height, grid) {
  const rowClues = [];
  for (let y = 0; y < height; y++) {
    const row = [];
    let count = 0;
    for (let x = 0; x < width; x++) {
      if (grid[y][x].filled) {
        count++;
      } else {
        if (count > 0) {
          row.push({ size: count, color: grid[y][x - 1].color });
          count = 0;
        }
      }
    }
    if (count > 0) {
      row.push({ size: count, color: grid[y][width - 1].color });
    }
    rowClues.push(row.length > 0 ? row : [{ size: 0, color: '#000000' }]);
  }

  const colClues = [];
  for (let x = 0; x < width; x++) {
    const col = [];
    let count = 0;
    for (let y = 0; y < height; y++) {
      if (grid[y][x].filled) {
        count++;
      } else {
        if (count > 0) {
          col.push({ size: count, color: grid[y - 1][x].color });
          count = 0;
        }
      }
    }
    if (count > 0) {
      col.push({ size: count, color: grid[height - 1][x].color });
    }
    colClues.push(col.length > 0 ? col : [{ size: 0, color: '#000000' }]);
  }

  return { rowClues, colClues };
}

// Standalone function to render a puzzle onto any canvas
function renderPuzzleToCanvas(canvas, puzzleData, solved = true) {
  const { width, height, grid, rowClues, colClues } = puzzleData;
  const cellSize = 24;
  
  const maxRowClues = Math.max(...rowClues.map(c => c.length));
  const maxColClues = Math.max(...colClues.map(c => c.length));
  
  const headerWidth = maxRowClues * 18 + 10;
  const headerHeight = maxColClues * 18 + 10;
  
  const gridWidth = width * cellSize;
  const gridHeight = height * cellSize;
  
  const canvasWidth = headerWidth + gridWidth + 20;
  const canvasHeight = headerHeight + gridHeight + 20;
  
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;
  
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  
  const startX = headerWidth + 10;
  const startY = headerHeight + 10;
  
  // Render row clues
  ctx.font = 'bold 12px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  
  for (let y = 0; y < height; y++) {
    const clues = rowClues[y];
    const cellY = startY + y * cellSize + cellSize / 2;
    for (let i = 0; i < clues.length; i++) {
      const clue = clues[clues.length - 1 - i];
      if (clue.size === 0) continue;
      const clueX = startX - 10 - i * 18;
      ctx.fillStyle = clue.color;
      ctx.fillText(clue.size.toString(), clueX, cellY);
    }
  }
  
  // Render col clues
  for (let x = 0; x < width; x++) {
    const clues = colClues[x];
    const cellX = startX + x * cellSize + cellSize / 2;
    for (let i = 0; i < clues.length; i++) {
      const clue = clues[clues.length - 1 - i];
      if (clue.size === 0) continue;
      const clueY = startY - 10 - i * 18;
      ctx.fillStyle = clue.color;
      ctx.fillText(clue.size.toString(), cellX, clueY);
    }
  }
  
  // Render filled cells
  if (solved) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const cell = grid[y][x];
        if (cell.filled) {
          ctx.fillStyle = cell.color;
          ctx.fillRect(startX + x * cellSize + 1, startY + y * cellSize + 1, cellSize - 2, cellSize - 2);
        }
      }
    }
  }
  
  // Render grid lines
  for (let x = 0; x <= width; x++) {
    const cellX = startX + x * cellSize;
    ctx.strokeStyle = (x === 0 || x === width || x % 5 === 0) ? '#000000' : '#cccccc';
    ctx.lineWidth = (x === 0 || x === width || x % 5 === 0) ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(cellX, startY);
    ctx.lineTo(cellX, startY + gridHeight);
    ctx.stroke();
  }
  
  for (let y = 0; y <= height; y++) {
    const cellY = startY + y * cellSize;
    ctx.strokeStyle = (y === 0 || y === height || y % 5 === 0) ? '#000000' : '#cccccc';
    ctx.lineWidth = (y === 0 || y === height || y % 5 === 0) ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(startX, cellY);
    ctx.lineTo(startX + gridWidth, cellY);
    ctx.stroke();
  }
}

// Render the grid details onto visible canvas
function drawPuzzle(solved = true) {
  if (!activePuzzle || !activePuzzle.grid) return;
  renderPuzzleToCanvas(puzzleCanvas, activePuzzle, solved);
}

// Generate SVG string (solved/unsolved)
function generateSvgString(solved = false) {
  if (!activePuzzle) return '';
  
  const { id, width, height, grid, rowClues, colClues, title, author } = activePuzzle;
  
  const cellSize = 24;
  const maxRowClues = Math.max(...rowClues.map(c => c.length));
  const maxColClues = Math.max(...colClues.map(c => c.length));
  
  const headerWidth = maxRowClues * 18 + 10;
  const headerHeight = maxColClues * 18 + 10;
  const gridWidth = width * cellSize;
  const gridHeight = height * cellSize;

  const padding = 40;
  const svgWidth = headerWidth + gridWidth + padding * 2;
  const svgHeight = headerHeight + gridHeight + padding * 2 + 60;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgWidth} ${svgHeight}" width="${svgWidth}" height="${svgHeight}">\n`;
  
  svg += `  <style>
    .grid-line { stroke: #cccccc; stroke-width: 1; }
    .thick-line { stroke: #000000; stroke-width: 2.5; }
    .border-line { stroke: #000000; stroke-width: 3; fill: none; }
    .clue-text { font-family: 'Outfit', 'Inter', sans-serif; font-size: 13px; font-weight: bold; text-anchor: middle; dominant-baseline: middle; }
    .title-text { font-family: 'Outfit', 'Inter', sans-serif; font-size: 20px; font-weight: bold; text-anchor: middle; fill: #111111; }
    .author-text { font-family: 'Outfit', 'Inter', sans-serif; font-size: 12px; font-style: italic; text-anchor: middle; fill: #666666; }
  </style>\n`;

  svg += `  <rect width="100%" height="100%" fill="#ffffff" />\n`;
  
  // Title
  const dispTitle = title || `Puzzle #${id}${solved ? ' (Solution)' : ''}`;
  svg += `  <text x="${svgWidth / 2}" y="${padding}" class="title-text">${dispTitle}</text>\n`;

  const startX = padding + headerWidth;
  const startY = padding + headerHeight + 15;

  // Row clues
  for (let y = 0; y < height; y++) {
    const clues = rowClues[y];
    const cellY = startY + y * cellSize + cellSize / 2;
    for (let i = 0; i < clues.length; i++) {
      const clue = clues[clues.length - 1 - i];
      if (clue.size === 0) continue;
      const clueX = startX - 10 - i * 18;
      const fillStyle = clue.color !== '#000000' && clue.color !== '#ffffff' ? `fill="${clue.color}"` : 'fill="#000000"';
      svg += `  <text x="${clueX}" y="${cellY}" class="clue-text" ${fillStyle}>${clue.size}</text>\n`;
    }
  }

  // Col clues
  for (let x = 0; x < width; x++) {
    const clues = colClues[x];
    const cellX = startX + x * cellSize + cellSize / 2;
    for (let i = 0; i < clues.length; i++) {
      const clue = clues[clues.length - 1 - i];
      if (clue.size === 0) continue;
      const clueY = startY - 10 - i * 18;
      const fillStyle = clue.color !== '#000000' && clue.color !== '#ffffff' ? `fill="${clue.color}"` : 'fill="#000000"';
      svg += `  <text x="${cellX}" y="${clueY}" class="clue-text" ${fillStyle}>${clue.size}</text>\n`;
    }
  }

  // Solved squares
  if (solved) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const cell = grid[y][x];
        if (cell.filled) {
          const cellX = startX + x * cellSize;
          const cellY = startY + y * cellSize;
          svg += `  <rect x="${cellX + 1}" y="${cellY + 1}" width="${cellSize - 2}" height="${cellSize - 2}" fill="${cell.color}" rx="2" />\n`;
        }
      }
    }
  }

  // Grid lines
  for (let x = 0; x <= width; x++) {
    const cellX = startX + x * cellSize;
    let className = 'grid-line';
    if (x === 0 || x === width || x % 5 === 0) className = 'thick-line';
    svg += `  <line x1="${cellX}" y1="${startY}" x2="${cellX}" y2="${startY + gridHeight}" class="${className}" />\n`;
  }

  for (let y = 0; y <= height; y++) {
    const cellY = startY + y * cellSize;
    let className = 'grid-line';
    if (y === 0 || y === height || y % 5 === 0) className = 'thick-line';
    svg += `  <line x1="${startX}" y1="${cellY}" x2="${startX + gridWidth}" y2="${cellY}" class="${className}" />\n`;
  }

  svg += `  <rect x="${startX}" y="${startY}" width="${gridWidth}" height="${gridHeight}" class="border-line" />\n`;
  
  // Author
  const authorY = svgHeight - padding + 10;
  svg += `  <text x="${svgWidth / 2}" y="${authorY}" class="author-text">by ${author || 'Unknown'}</text>\n`;
  svg += `</svg>`;
  
  return svg;
}

// Download action helper
function triggerDownload(content, filename) {
  const blob = new Blob([content], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Open Detail Modal for a puzzle
async function openModal(puzzle) {
  // Clear modal contents/reset canvas
  activePuzzle = { ...puzzle, grid: null };
  currentSolvedTab = false;
  tabSolved.className = 'tab-btn';
  tabUnsolved.className = 'tab-btn active';
  
  // Set basic specs labels
  document.getElementById('modal-puzzle-title').textContent = puzzle.title || `Puzzle #${puzzle.id}`;
  document.getElementById('modal-puzzle-author').textContent = puzzle.author || 'Unknown';
  document.getElementById('modal-puzzle-id').textContent = puzzle.id;
  
  document.getElementById('spec-size').textContent = `${puzzle.width} x ${puzzle.height}`;
  document.getElementById('spec-colors').textContent = puzzle.color_type === 1 ? 'Colored' : 'Black & White';
  document.getElementById('spec-logic').textContent = puzzle.guessing_required === 0 ? 'Yes' : 'No (Requires Guessing)';
  document.getElementById('spec-difficulty').textContent = `${puzzle.difficulty.toFixed(1)} / 5.0 Stars`;
  document.getElementById('spec-rating').textContent = `${puzzle.rating.toFixed(1)} / 5.0 Stars`;
  
  const descRow = document.getElementById('spec-desc-row');
  if (puzzle.description) {
    descRow.style.display = 'flex';
    document.getElementById('spec-description').textContent = puzzle.description;
  } else {
    descRow.style.display = 'none';
  }
  
  // Canvas loader state
  puzzleCanvas.width = 300;
  puzzleCanvas.height = 300;
  const ctx = puzzleCanvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 300, 300);
  ctx.font = '13px Inter, sans-serif';
  ctx.fillStyle = '#9ca3af';
  ctx.textAlign = 'center';
  ctx.fillText('Loading preview image...', 150, 150);
  
  // Show Modal
  detailModal.classList.remove('hidden');
  
  // Fetch solving grid PNG
  const img = new Image();
  img.onload = () => {
    try {
      const grid = extractGridFromPng(img, puzzle.width, puzzle.height);
      const { rowClues, colClues } = calculateClues(puzzle.width, puzzle.height, grid);
      
      activePuzzle.grid = grid;
      activePuzzle.rowClues = rowClues;
      activePuzzle.colClues = colClues;
      
      drawPuzzle(currentSolvedTab);
    } catch(e) {
      console.error(e);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 300, 300);
      ctx.fillStyle = '#ef4444';
      ctx.fillText('Failed to extract grid pixels.', 150, 150);
    }
  };
  
  img.onerror = () => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 300, 300);
    ctx.fillStyle = '#ef4444';
    ctx.fillText('Error loading solved PNG proxy.', 150, 150);
  };
  
  img.src = `/api/proxy-png/${puzzle.id}`;
}

// Modal closing
closeModalBtn.addEventListener('click', closeModal);
detailModal.addEventListener('click', (e) => {
  if (e.target === detailModal) closeModal();
});

function closeModal() {
  detailModal.classList.add('hidden');
  activePuzzle = null;
}

// Detail Modal Tabs
tabSolved.addEventListener('click', () => {
  if (!currentSolvedTab) {
    currentSolvedTab = true;
    tabSolved.classList.add('active');
    tabUnsolved.classList.remove('active');
    drawPuzzle(true);
  }
});

tabUnsolved.addEventListener('click', () => {
  if (currentSolvedTab) {
    currentSolvedTab = false;
    tabSolved.classList.remove('active');
    tabUnsolved.classList.add('active');
    drawPuzzle(false);
  }
});

// SVG Export button handlers
btnExportSolved.addEventListener('click', () => {
  if (!activePuzzle || !activePuzzle.grid) return;
  const svgContent = generateSvgString(true);
  const name = activePuzzle.title ? activePuzzle.title.toLowerCase().replace(/[^a-z0-9]/g, '_') : `puzzle_${activePuzzle.id}`;
  triggerDownload(svgContent, `${name}_solved.svg`);
});

btnExportUnsolved.addEventListener('click', () => {
  if (!activePuzzle || !activePuzzle.grid) return;
  const svgContent = generateSvgString(false);
  const name = activePuzzle.title ? activePuzzle.title.toLowerCase().replace(/[^a-z0-9]/g, '_') : `puzzle_${activePuzzle.id}`;
  triggerDownload(svgContent, `${name}_unsolved.svg`);
});

let pdfCancelFlag = false;

// PDF Export helper
btnPdfExport.addEventListener('click', () => exportSearchToPdf());
btnCancelPdf.addEventListener('click', () => {
  pdfCancelFlag = true;
  pdfProgressStatus.textContent = 'Cancelling export...';
});

// Helper to sanitize diacritics/non-latin text for Helvetica PDF compatibility
function sanitizePdfText(text) {
  if (!text) return '';
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x00-\x7F]/g, '?');
}

// Promise wrapper to load image
function loadProxyImage(id) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load proxy image for ID ${id}`));
    img.src = `/api/proxy-png/${id}`;
  });
}

async function exportSearchToPdf() {
  pdfCancelFlag = false;
  
  // 1. Determine size limit
  const limit = Math.max(1, Math.min(500, parseInt(pdfLimitInput.value, 10) || 50));
  
  // 2. Build filter params (exactly matching fetchPuzzles logic)
  let sizeParams = '';
  const preset = sizePreset.value;
  if (preset === 'custom') {
    const minW = document.getElementById('min-width').value;
    const maxW = document.getElementById('max-width').value;
    const minH = document.getElementById('min-height').value;
    const maxH = document.getElementById('max-height').value;
    sizeParams = `&min_width=${minW}&max_width=${maxW}&min_height=${minH}&max_height=${maxH}`;
  } else if (preset !== 'all') {
    const [w, h] = preset.split('x');
    sizeParams = `&width=${w}&height=${h}`;
  }
  
  let typeParam = '';
  if (typeBw.checked && !typeColor.checked) typeParam = '&color_type=0';
  if (!typeBw.checked && typeColor.checked) typeParam = '&color_type=1';
  if (!typeBw.checked && !typeColor.checked) typeParam = '&color_type=2';
  
  const logicParam = logicOnlyToggle.checked ? '&guessing_required=0' : '';
  const diffParam = `&min_difficulty=${minDifficulty.value}&max_difficulty=${maxDifficulty.value}`;
  const ratingParam = minRating.value !== '0' ? `&min_rating=${minRating.value}` : '';
  const searchParam = searchInput.value ? `&search=${encodeURIComponent(searchInput.value)}` : '';
  const sortingParam = `&sort_by=${sortBy.value}&sort_order=${sortOrder.value}`;
  
  const queryUrl = `/api/puzzles?page=1&limit=${limit}${searchParam}${sizeParams}${typeParam}${logicParam}${diffParam}${ratingParam}${sortingParam}`;
  
  // Show progress modal
  pdfProgressStatus.textContent = 'Fetching puzzle list...';
  pdfProgressBarFill.style.width = '0%';
  pdfProgressModal.classList.remove('hidden');
  
  try {
    const res = await fetch(queryUrl);
    if (!res.ok) {
      throw new Error('Server returned error status');
    }
    const data = await res.json();
    
    const puzzles = data.puzzles || [];
    if (puzzles.length === 0) {
      alert('No puzzles found to export.');
      pdfProgressModal.classList.add('hidden');
      return;
    }
    
    // Initialize jsPDF
    // A4 dimensions: 210mm x 297mm
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF('p', 'mm', 'a4');
    
    // Setup off-screen canvas
    const tempCanvas = document.createElement('canvas');
    
    const total = puzzles.length;
    let successCount = 0;
    
    for (let i = 0; i < total; i++) {
      if (pdfCancelFlag) {
        break;
      }
      
      const puzzle = puzzles[i];
      const percent = Math.round((i / total) * 100);
      pdfProgressStatus.textContent = `Processing puzzle ${i + 1} of ${total} (#${puzzle.id} - ${puzzle.title || 'Untitled'})...`;
      pdfProgressBarFill.style.width = `${percent}%`;
      
      // Load proxy image
      try {
        const img = await loadProxyImage(puzzle.id);
        const grid = extractGridFromPng(img, puzzle.width, puzzle.height);
        const { rowClues, colClues } = calculateClues(puzzle.width, puzzle.height, grid);
        
        const puzzleData = {
          ...puzzle,
          grid,
          rowClues,
          colClues
        };
        
        // Render unsolved layout to temp canvas
        renderPuzzleToCanvas(tempCanvas, puzzleData, false);
        const dataUrl = tempCanvas.toDataURL('image/jpeg', 0.7);
        
        // Page index and page slot: 2 puzzles per page
        // Use successCount to determine slots so we don't leave empty gaps if some puzzle fails to fetch
        const isBottomSlot = successCount % 2 === 1;
        
        // Add new page if we are starting a top slot (and it's not the first puzzle)
        if (successCount > 0 && !isBottomSlot) {
          pdf.addPage();
        }
        
        // Slot position calculations
        const slotY = isBottomSlot ? 153 : 8;
        const marginX = 10;
        const printableWidth = 190; // 210 - 20
        const maxGridHeight = 128; // 144 - 16 = 128
        
        // Sanitize texts for PDF compatibility
        const cleanTitle = sanitizePdfText(puzzle.title || `Puzzle #${puzzle.id}`);
        const cleanAuthor = sanitizePdfText(puzzle.author || 'Unknown');
        
        // Write metadata
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9.5);
        pdf.setTextColor(0, 0, 0);
        
        const titleText = `Puzzle #${puzzle.id} - ${cleanTitle} `;
        pdf.text(titleText, marginX, slotY + 5);
        
        const titleWidth = pdf.getTextWidth(titleText);
        
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(80, 80, 80);
        
        const colorText = puzzle.color_type === 1 ? 'Color' : 'B&W';
        const logicText = puzzle.guessing_required === 0 ? 'Logic' : 'Guessing';
        const specText = `by ${cleanAuthor} (${puzzle.width}x${puzzle.height} | Diff: ${puzzle.difficulty.toFixed(1)}/5 | Rating: ${puzzle.rating.toFixed(1)}/5 | ${colorText}/${logicText})`;
        
        pdf.text(specText, marginX + titleWidth, slotY + 5);
        
        // Draw grid
        // Get canvas size
        const imgWidth = tempCanvas.width;
        const imgHeight = tempCanvas.height;
        const aspectRatio = imgWidth / imgHeight;
        
        // Max space for grid: width = 190mm, height = 128mm
        let drawW, drawH;
        if (aspectRatio > (printableWidth / maxGridHeight)) {
          drawW = printableWidth;
          drawH = printableWidth / aspectRatio;
        } else {
          drawH = maxGridHeight;
          drawW = maxGridHeight * aspectRatio;
        }
        
        const x = marginX + (printableWidth - drawW) / 2;
        const y = slotY + 8 + (maxGridHeight - drawH) / 2;
        
        pdf.addImage(dataUrl, 'JPEG', x, y, drawW, drawH);
        
        // Draw separator line if it's the top slot
        if (!isBottomSlot) {
          pdf.setDrawColor(220, 220, 220);
          pdf.setLineWidth(0.5);
          pdf.line(marginX, 148.5, 210 - marginX, 148.5);
        }
        
        successCount++;
      } catch (err) {
        console.error(`Error generating PDF block for puzzle #${puzzle.id}:`, err);
        // Continue loop even if one puzzle fails, we just don't increment successCount
      }
    }
    
    if (!pdfCancelFlag && successCount > 0) {
      pdfProgressStatus.textContent = 'Saving PDF document...';
      pdfProgressBarFill.style.width = '100%';
      pdf.save(`katana_export_${successCount}_puzzles.pdf`);
    } else if (successCount === 0 && !pdfCancelFlag) {
      alert('Failed to generate PDF because all fetched puzzles encountered rendering errors.');
    }
    
  } catch (err) {
    console.error(err);
    alert('Failed to retrieve list of puzzles from database. Make sure server is online.');
  } finally {
    pdfProgressModal.classList.add('hidden');
    pdfCancelFlag = false;
  }
}

// Init
fetchStats();
fetchPuzzles(1);
