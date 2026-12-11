import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import rutas from './Rutas.js';
import { IniciarBD } from './BD.js';
import { IniciarWebSocket } from './WebSocket.js';
if (!process.env.JWT_SECRET || !process.env.DATABASE_URL) {
  console.error('Faltan variables de entorno: JWT_SECRET y DATABASE_URL (ver .env.example)');
  process.exit(1);
}
const CODIGOS_CONEXION = ['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN', '57P01', '57P02', '57P03', '08000', '08001', '08003', '08006'];
function EsErrorDeConexion(error) {
  return CODIGOS_CONEXION.includes(error.code) ||
    /Connection terminated|timeout exceeded when trying to connect/i.test(error.message || '');
}
const app = express();
app.use(cors({
  origin: process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map((origen) => origen.trim().replace(/\/$/, ''))
    : true,
}));
app.use(express.json({ limit: '100kb' }));
app.get('/health', (_req, res) => res.json({ ok: true }));
app.use('/api', rutas);
app.use((error, _req, res, _next) => {
  if (error.status) return res.status(error.status).json({ error: error.message });
  if (error.code === '23505') return res.status(409).json({ error: 'Ya existe un registro con esos datos' });
  if (error.code === '23503') return res.status(409).json({ error: 'No se puede completar: hay datos relacionados' });
  if (EsErrorDeConexion(error)) {
    console.error('BD no disponible:', error.code || error.message);
    return res.status(503).json({
      code: 'BD_NO_DISPONIBLE',
      error: 'No se pudo conectar con la base de datos. Los cambios no se guardaron.',
    });
  }
  console.error(error);
  res.status(500).json({ error: 'Error interno del servidor' });
});
const servidor = http.createServer(app);
IniciarWebSocket(servidor);
try {
  await IniciarBD();
} catch (e) {
  console.error('IniciarBD falló, el servidor arranca igual:', e.message);
}
servidor.listen(process.env.PORT || 4000, () => console.log('API lista en el puerto', process.env.PORT || 4000));