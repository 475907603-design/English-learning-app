const { app, BrowserWindow } = require('electron');
const path = require('path');
const http = require('http');
const fs = require('fs');

let server = null;

function startLocalServer() {
  return new Promise((resolve, reject) => {
    // In packaged app, __dirname is inside app.asar (e.g., resources/app.asar/electron)
    // The dist folder is unpacked to resources/app.asar.unpacked/dist
    
    // Try multiple possible paths for dist folder
    // Priority order: packaged app path -> dev path -> cwd fallback
    const possiblePaths = [
      path.join(process.resourcesPath, 'app.asar.unpacked', 'dist'), // Packaged app - correct path
      path.join(__dirname, '../dist'), // Dev mode or alternative
      path.join(process.cwd(), 'dist'), // Fallback to cwd
    ];
    
    let distPath = null;
    let resolvedDist = null;
    
    console.log('[LocalServer] isPackaged:', app.isPackaged);
    console.log('[LocalServer] __dirname:', __dirname);
    console.log('[LocalServer] process.resourcesPath:', process.resourcesPath);
    console.log('[LocalServer] process.cwd():', process.cwd());
    
    for (const p of possiblePaths) {
      const resolved = path.resolve(p);
      console.log(`[LocalServer] Checking path: ${resolved}`);
      if (fs.existsSync(resolved)) {
        distPath = p;
        resolvedDist = resolved;
        console.log(`[LocalServer] ✓ Found dist folder at: ${resolved}`);
        break;
      }
    }
    
    if (!distPath) {
      console.error('[LocalServer] ✗ Could not find dist folder in any expected location');
      reject(new Error('Dist folder not found'));
      return;
    }

    console.log('[LocalServer] Using distPath:', distPath);

    server = http.createServer((req, res) => {
      let urlPath = req.url || '/index.html';
      
      // Strip query string
      urlPath = urlPath.split('?')[0];
      
      // Remove leading slash to avoid path.join treating it as absolute path
      urlPath = urlPath.replace(/^\//, '');
      
      // Build file path - handle empty path as index.html
      let filePath = path.join(distPath, urlPath === '' ? 'index.html' : urlPath);

      const resolvedPath = path.resolve(filePath);
      
      // Path traversal protection
      if (!resolvedPath.startsWith(resolvedDist)) {
        console.warn('[LocalServer] Forbidden:', req.url);
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      const ext = path.extname(filePath);
      const mimeTypes = {
        '.html': 'text/html',
        '.js': 'application/javascript',
        '.mjs': 'application/javascript',
        '.css': 'text/css',
        '.json': 'application/json',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.gif': 'image/gif',
        '.svg': 'image/svg+xml',
        '.ico': 'image/x-icon',
        '.woff': 'font/woff',
        '.woff2': 'font/woff2',
        '.ttf': 'font/ttf',
        '.eot': 'application/vnd.ms-fontobject',
      };

      // Check if file exists before reading
      if (!fs.existsSync(filePath)) {
        console.warn('[LocalServer] File not found:', req.url, '->', filePath);
        res.writeHead(404, {
          'Content-Type': 'text/plain',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(`Not Found: ${req.url}\nPath: ${filePath}`);
        return;
      }

      fs.readFile(filePath, (err, data) => {
        if (err) {
          console.warn('[LocalServer] Read error:', req.url, filePath, err.message);
          res.writeHead(500);
          res.end('Internal Server Error');
          return;
        }
        res.writeHead(200, {
          'Content-Type': mimeTypes[ext] || 'application/octet-stream',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-cache',
        });
        res.end(data);
      });
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        console.log(`[LocalServer] Server started on port ${addr.port}`);
        console.log(`[LocalServer] Serving files from: ${resolvedDist}`);
        resolve(addr.port);
      } else {
        reject(new Error('Failed to get server port'));
      }
    });

    server.on('error', (err) => {
      console.error('[LocalServer] Server error:', err);
      reject(err);
    });
  });
}

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    center: true,
    title: '英语学习助手',
    backgroundColor: '#f8fafc',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
    },
  });

  if (app.isPackaged) {
    startLocalServer().then((port) => {
      mainWindow.loadURL(`http://127.0.0.1:${port}`);
    }).catch((err) => {
      console.error('Failed to start local server:', err);
      mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
    });
  } else {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  }
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (server) {
    server.close();
    server = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
