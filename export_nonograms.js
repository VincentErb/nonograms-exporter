const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// PNG helper functions
function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePng(buffer) {
  const width = buffer.readInt32BE(16);
  const height = buffer.readInt32BE(20);
  const colorType = buffer.readUInt8(25);
  
  if (colorType !== 6) {
    throw new Error('Unsupported color type: ' + colorType + '. Only RGBA (6) is supported.');
  }

  let idatBuffers = [];
  let offset = 8;
  while (offset < buffer.length) {
    if (offset + 8 > buffer.length) break;
    const len = buffer.readInt32BE(offset);
    const type = buffer.slice(offset + 4, offset + 8).toString('utf8');
    if (type === 'IDAT') {
      idatBuffers.push(buffer.slice(offset + 8, offset + 8 + len));
    }
    offset += 12 + len;
  }

  const decompressed = zlib.inflateSync(Buffer.concat(idatBuffers));
  const bytesPerPixel = 4;
  const stride = 1 + width * bytesPerPixel;
  const pixels = Buffer.alloc(width * height * bytesPerPixel);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * stride;
    const filter = decompressed.readUInt8(rowOffset);
    
    for (let x = 0; x < width; x++) {
      const rawIdx = rowOffset + 1 + x * bytesPerPixel;
      const pixelIdx = (y * width + x) * bytesPerPixel;

      for (let c = 0; c < bytesPerPixel; c++) {
        const rawByte = decompressed.readUInt8(rawIdx + c);
        
        let left = 0;
        if (x > 0) left = pixels.readUInt8(pixelIdx - bytesPerPixel + c);
        
        let above = 0;
        if (y > 0) above = pixels.readUInt8(pixelIdx - width * bytesPerPixel + c);
        
        let upperLeft = 0;
        if (x > 0 && y > 0) upperLeft = pixels.readUInt8(pixelIdx - (width + 1) * bytesPerPixel + c);

        let reconstructed = 0;
        if (filter === 0) {
          reconstructed = rawByte;
        } else if (filter === 1) {
          reconstructed = (rawByte + left) & 255;
        } else if (filter === 2) {
          reconstructed = (rawByte + above) & 255;
        } else if (filter === 3) {
          reconstructed = (rawByte + Math.floor((left + above) / 2)) & 255;
        } else if (filter === 4) {
          reconstructed = (rawByte + paethPredictor(left, above, upperLeft)) & 255;
        }
        
        pixels.writeUInt8(reconstructed, pixelIdx + c);
      }
    }
  }

  return { width, height, pixels };
}

// Generate URL for a user puzzle ID
function getPuzzleUrl(id) {
  const b = id;
  const f = b * 7 + 1048583;
  const g = ((b & 4095) * 69069) & 255;
  const e = (f << 8) | g;
  const hex = (e >>> 0).toString(16);
  return `https://ucdevs.com/ujc/puzw/user/${hex}.png`;
}

// Extract clues from the solved grid representation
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

// Render puzzle to beautiful SVG
function generateSvg(width, height, grid, title, author, solved = false) {
  const { rowClues, colClues } = calculateClues(width, height, grid);

  // Layout parameters
  const cellSize = 24;
  const maxRowClues = Math.max(...rowClues.map(c => c.length));
  const maxColClues = Math.max(...colClues.map(c => c.length));
  
  const headerWidth = maxRowClues * 18 + 10;
  const headerHeight = maxColClues * 18 + 10;
  const gridWidth = width * cellSize;
  const gridHeight = height * cellSize;

  const padding = 40;
  const svgWidth = headerWidth + gridWidth + padding * 2;
  const svgHeight = headerHeight + gridHeight + padding * 2 + 60; // Extra room for title and author

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgWidth} ${svgHeight}" width="${svgWidth}" height="${svgHeight}">\n`;
  
  // Styling
  svg += `  <style>
    .grid-line { stroke: #cccccc; stroke-width: 1; }
    .thick-line { stroke: #000000; stroke-width: 2.5; }
    .border-line { stroke: #000000; stroke-width: 3; fill: none; }
    .clue-text { font-family: 'Outfit', 'Inter', sans-serif; font-size: 13px; font-weight: bold; text-anchor: middle; dominant-baseline: middle; }
    .title-text { font-family: 'Outfit', 'Inter', sans-serif; font-size: 20px; font-weight: bold; text-anchor: middle; fill: #111111; }
    .author-text { font-family: 'Outfit', 'Inter', sans-serif; font-size: 12px; font-style: italic; text-anchor: middle; fill: #666666; }
  </style>\n`;

  // Background
  svg += `  <rect width="100%" height="100%" fill="#ffffff" />\n`;

  // Draw Title and Author
  const titleY = padding;
  svg += `  <text x="${svgWidth / 2}" y="${titleY}" class="title-text">${title || 'Nonogram'}</text>\n`;

  // Main group translated to padding
  const startX = padding + headerWidth;
  const startY = padding + headerHeight + 15;

  // Draw row clues (left header)
  for (let y = 0; y < height; y++) {
    const clues = rowClues[y];
    const cellY = startY + y * cellSize + cellSize / 2;
    for (let i = 0; i < clues.length; i++) {
      const clue = clues[clues.length - 1 - i];
      if (clue.size === 0) continue;
      const clueX = startX - 10 - i * 18;
      // If color nonogram, we color the text or draw a small background
      const fillStyle = clue.color !== '#000000' && clue.color !== '#ffffff' ? `fill="${clue.color}"` : 'fill="#000000"';
      svg += `  <text x="${clueX}" y="${cellY}" class="clue-text" ${fillStyle}>${clue.size}</text>\n`;
    }
  }

  // Draw column clues (top header)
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

  // Draw filled cells if solved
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

  // Draw grid lines
  // Vertical lines
  for (let x = 0; x <= width; x++) {
    const cellX = startX + x * cellSize;
    let className = 'grid-line';
    if (x === 0 || x === width) className = 'thick-line';
    else if (x % 5 === 0) className = 'thick-line';
    svg += `  <line x1="${cellX}" y1="${startY}" x2="${cellX}" y2="${startY + gridHeight}" class="${className}" />\n`;
  }

  // Horizontal lines
  for (let y = 0; y <= height; y++) {
    const cellY = startY + y * cellSize;
    let className = 'grid-line';
    if (y === 0 || y === height) className = 'thick-line';
    else if (y % 5 === 0) className = 'thick-line';
    svg += `  <line x1="${startX}" y1="${cellY}" x2="${startX + gridWidth}" y2="${cellY}" class="${className}" />\n`;
  }

  // Outer border box for clues
  svg += `  <rect x="${startX}" y="${startY}" width="${gridWidth}" height="${gridHeight}" class="border-line" />\n`;

  // Draw Author at bottom
  const authorY = svgHeight - padding + 10;
  svg += `  <text x="${svgWidth / 2}" y="${authorY}" class="author-text">by ${author || 'Unknown'}</text>\n`;

  svg += `</svg>`;
  return svg;
}

// Convert RGB to HEX
function rgbToHex(r, g, b) {
  return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

// Main download and export process
async function exportPuzzle(id, title = '', author = '') {
  const url = getPuzzleUrl(id);
  console.log(`\n-------------------------------------------`);
  console.log(`[Exporting Puzzle ID #${id}]`);
  console.log(`Fetching PNG from ${url}...`);

  try {
    const res = await fetch(url);
    if (!res.ok) {
      console.error(`Error: Puzzle ID #${id} could not be downloaded (HTTP Status ${res.status}).`);
      return;
    }

    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length < 100) {
      console.error(`Error: Puzzle ID #${id} is not found on the server.`);
      return;
    }

    const { width, height, pixels } = decodePng(buffer);
    console.log(`Successfully decoded solved grid: ${width}x${height} pixels.`);

    // Build the grid array
    const grid = [];
    for (let y = 0; y < height; y++) {
      const row = [];
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const r = pixels[idx];
        const g = pixels[idx + 1];
        const b = pixels[idx + 2];
        const a = pixels[idx + 3];

        const isWhite = r === 255 && g === 255 && b === 255;
        const isTransparent = a === 0;
        const filled = (a > 128) && !isWhite;
        
        let color = '#000000';
        if (filled && !isTransparent) {
          color = rgbToHex(r, g, b);
        }

        row.push({ filled, color });
      }
      grid.push(row);
    }

    // Ensure output directories exist
    const outputDir = path.join(__dirname, 'output');
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir);
    }

    // Generate unsolved SVG
    const unsolvedSvg = generateSvg(width, height, grid, title || `Puzzle #${id}`, author, false);
    const unsolvedFile = path.join(outputDir, `puzzle_${id}_unsolved.svg`);
    fs.writeFileSync(unsolvedFile, unsolvedSvg);
    console.log(`Saved unsolved puzzle to ${unsolvedFile}`);

    // Generate solved SVG
    const solvedSvg = generateSvg(width, height, grid, title || `Puzzle #${id} (Solution)`, author, true);
    const solvedFile = path.join(outputDir, `puzzle_${id}_solved.svg`);
    fs.writeFileSync(solvedFile, solvedSvg);
    console.log(`Saved solved puzzle to ${solvedFile}`);

  } catch (e) {
    console.error(`Failed to export puzzle #${id}:`, e);
  }
}

// Command Line execution helper
async function run() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.log(`Usage: node export_nonograms.js <id1> <id2> ...`);
    console.log(`Example: node export_nonograms.js 377 379 380`);
    console.log(`\nLet's run a demonstration with built-in IDs (377, 379, 380)...`);
    await exportPuzzle(377, 'Pigeon', 'ucdevs');
    await exportPuzzle(379, 'Viking', 'ucdevs');
    await exportPuzzle(380, 'Boat', 'Jaapdh');
  } else {
    for (const arg of args) {
      const id = parseInt(arg, 10);
      if (isNaN(id)) {
        console.error(`Invalid puzzle ID: ${arg}`);
        continue;
      }
      await exportPuzzle(id);
    }
  }
  console.log(`\n-------------------------------------------`);
  console.log('Export process completed. All generated files are in the "./output/" folder.');
}

run();
