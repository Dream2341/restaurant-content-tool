import 'dotenv/config';
import express from 'express';
import { fileURLToPath } from 'url';
import path from 'path';
import { generateContent } from './api/generator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(express.json({ limit: '25mb' }));
app.use(express.static(__dirname));

app.post('/api/generate', async (req, res) => {
  try {
    const result = await generateContent(req.body);
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error('[/api/generate]', err.message);
    res.status(500).json({ ok: false, error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`→ http://localhost:${PORT}`));
