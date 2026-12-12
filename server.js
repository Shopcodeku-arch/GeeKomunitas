import fs from 'fs';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

try {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) {
        process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
      }
    }
  }
} catch (_) {}

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

function sendHtmlWithEnv(filePath, res) {
  let html = fs.readFileSync(filePath, 'utf8');
  const apiKey = process.env.FIREBASE_API_KEY || '';
  const inject = `<script>window.__FIREBASE_API_KEY__=${JSON.stringify(apiKey)};</script>`;
  html = html.replace('</head>', `${inject}</head>`);
  res.type('html').send(html);
}

app.get(['/', '/index.html'], (_req, res) => {
  sendHtmlWithEnv(path.join(__dirname, 'index.html'), res);
});

app.get(['/panel/admin', '/panel/admin/', '/panel/admin/index.html'], (_req, res) => {
  sendHtmlWithEnv(path.join(__dirname, 'panel', 'admin', 'index.html'), res);
});

app.use(express.static(__dirname, { dotfiles: 'ignore', index: false }));

app.listen(PORT, HOST, () => {
  console.log(`Server listening on http://${HOST}:${PORT}`);
});
