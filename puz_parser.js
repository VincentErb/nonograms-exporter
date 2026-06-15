const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();

class BufferReader {
  constructor(buffer) {
    this.buffer = buffer;
    this.offset = 0;
  }
  
  readByte() {
    if (this.offset >= this.buffer.length) {
      throw new Error('EOF');
    }
    const val = this.buffer[this.offset];
    this.offset++;
    return val;
  }
  
  readShort() {
    const b1 = this.readByte();
    const b2 = this.readByte();
    return (b1 << 8) | b2;
  }
  
  readInt() {
    const b1 = this.readByte();
    const b2 = this.readByte();
    const b3 = this.readByte();
    const b4 = this.readByte();
    return (b1 << 24) | (b2 << 16) | (b3 << 8) | b4;
  }
  
  readString() {
    const len = this.readByte();
    if (len === 0) return '';
    const strBuf = this.buffer.slice(this.offset, this.offset + len);
    this.offset += len;
    return strBuf.toString('utf8');
  }
}

async function run() {
  const binaryFile = 'getlist_raw_decompressed.txt';
  if (!fs.existsSync(binaryFile)) {
    console.error(`Error: Decompressed file ${binaryFile} not found.`);
    process.exit(1);
  }

  console.log('Loading decompressed database index...');
  const buffer = fs.readFileSync(binaryFile);
  console.log(`Loaded ${buffer.length} bytes.`);
  const reader = new BufferReader(buffer);
  
  // Read header
  const magic = reader.readInt();
  const timestamp = reader.readInt();
  const count = reader.readInt();
  
  console.log(`Header Magic: 0x${magic.toString(16)}`);
  console.log(`Timestamp: ${timestamp}`);
  console.log(`Total Puzzles: ${count}`);
  
  const db = new sqlite3.Database('puzzles.db');
  
  console.log('Creating SQLite schema...');
  db.serialize(() => {
    db.run(`DROP TABLE IF EXISTS puzzles`);
    db.run(`CREATE TABLE puzzles (
      id INTEGER PRIMARY KEY,
      width INTEGER,
      height INTEGER,
      title TEXT,
      author TEXT,
      description TEXT,
      color_type INTEGER,
      rating REAL,
      difficulty REAL,
      rating_aux REAL,
      guessing_required INTEGER
    )`);
    
    db.run(`CREATE INDEX IF NOT EXISTS idx_puzzles_size ON puzzles(width, height)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_puzzles_difficulty ON puzzles(difficulty)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_puzzles_guessing ON puzzles(guessing_required)`);
  });
  
  console.log('Parsing records and preparing batch insertion...');
  const puzzlesMap = new Map();
  const stmt = db.prepare(`INSERT INTO puzzles VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  
  db.serialize(() => {
    db.run("BEGIN TRANSACTION");
    
    let L = 0; // ID accumulator
    let M = 0; // rating/vote accumulator
    let inserted = 0;
    
    for (let i = 0; i < count; i++) {
      try {
        const yb = reader.readByte();
        const W = yb & 3;
        if (W === 0) {
          L += 1;
        } else if (W === 1) {
          L += 2;
        } else if (W === 2) {
          L += reader.readByte();
        } else {
          let val = reader.readShort();
          if ((val & 32768) !== 0) {
            const Lb = reader.readByte();
            val = ((val & 16383) << 8) | Lb;
          }
          L += val;
        }
        
        const P = reader.readInt();
        const Jb = (P >>> 30) & 1; // Color type
        const zb = P & 255;
        let C = (P >>> 8) & 255;
        const Gb = C & 48;
        C &= ~48;
        const width = (P >>> 16) & 127;
        const height = (P >>> 23) & 127;
        
        const O = reader.readInt();
        const tb = (O & 65535) << 16 >> 16;
        const ub = (O >>> 16 & 255) << 24 >> 24;
        const vb = (O >>> 24 & 255) << 24 >> 24;
        
        let M_delta = 0;
        if (Gb === 0) {
          M_delta = reader.readInt();
        } else if (Gb === 16) {
          const H = reader.readByte();
          const I = reader.readByte();
          const J = reader.readByte();
          M_delta = H | (I << 8) | (J << 16);
        } else if (Gb === 32) {
          M_delta = reader.readShort() & 65535;
        } else {
          const H = reader.readByte();
          const I = reader.readByte();
          const J = reader.readByte();
          M_delta = (H | (I << 8) | (J << 16)) - 16777216;
        }
        M += M_delta;
        
        let title = null;
        if ((yb & 4) !== 0) {
          let wb = reader.readShort() & 65535;
          if ((wb & 32768) !== 0) {
            const Lb = reader.readByte();
            wb = ((wb & 16383) << 8) | Lb;
          }
          const ref = puzzlesMap.get(wb);
          title = ref ? ref.title : `[RefTitle:${wb}]`;
        } else {
          title = reader.readString();
        }
        
        let categoryIdx = 0;
        if ((yb & 8) !== 0) {
          const l = reader.readByte();
          if (l < 32) {
            categoryIdx = l;
          } else {
            const m = reader.readByte();
            categoryIdx = (l << 8) | m;
          }
        }
        
        let description = null;
        if ((yb & 16) !== 0) {
          if ((yb & 32) !== 0) {
            let wb = reader.readShort() & 65535;
            if ((wb & 32768) !== 0) {
              const Lb = reader.readByte();
              wb = ((wb & 16383) << 8) | Lb;
            }
            const ref = puzzlesMap.get(wb);
            description = ref ? ref.description : `[RefDesc:${wb}]`;
          } else {
            description = reader.readString();
          }
        }
        
        let author = null;
        if ((yb & 64) !== 0) {
          let wb = reader.readShort() & 65535;
          if ((wb & 32768) !== 0) {
            const Lb = reader.readByte();
            wb = ((wb & 16383) << 8) | Lb;
          }
          const ref = puzzlesMap.get(wb);
          author = ref ? ref.author : `[RefAuthor:${wb}]`;
        } else {
          author = reader.readString();
        }
        
        let Eb = 0, Fb = 0;
        if ((yb & 128) !== 0) {
          Eb = reader.readByte();
          if ((Eb & 128) !== 0) {
            Eb &= 127;
            Fb = reader.readByte();
          }
        }
        
        const puzzle = { title, author, description };
        puzzlesMap.set(L, puzzle);
        
        const rating = Math.max(0, parseFloat(((tb & 65535) / 13107).toFixed(2)));
        const difficulty = Math.max(0, parseFloat(((ub & 255) / 51).toFixed(2)));
        const rating_aux = Math.max(0, parseFloat(((vb & 255) / 51).toFixed(2)));
        const guessing_required = ((C & 15) === 6 || (C & 15) === 7) ? 1 : 0;
        
        stmt.run(
          L,
          width,
          height,
          title,
          author,
          description,
          Jb, // color_type
          rating,
          difficulty,
          rating_aux,
          guessing_required
        );
        
        inserted++;
        if (inserted % 20000 === 0) {
          console.log(`Parsed and queued ${inserted} / ${count} records...`);
        }
      } catch (err) {
        console.error(`Error parsing record index ${i}:`, err.message);
        break;
      }
    }
    
    stmt.finalize();
    
    db.run("COMMIT", (err) => {
      if (err) {
        console.error('Transaction commit failed:', err);
      } else {
        console.log(`SUCCESS! Loaded ${inserted} puzzles into database puzzles.db.`);
      }
      db.close();
    });
  });
}

run();
