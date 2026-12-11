import { WebSocketServer } from 'ws';
import { UsuarioDesdeToken } from './Autenticador.js';
let ServidorWS;
export function IniciarWebSocket(servidor) {
  ServidorWS = new WebSocketServer({ server: servidor, path: '/ws' });
  ServidorWS.on('connection', async (conexion, peticion) => {
    conexion.on('error', () => {});
    try {
      const Token = new URL(peticion.url, 'http://localhost').searchParams.get('token');
      const Usuario = await UsuarioDesdeToken(Token);
      if (Usuario?.rol !== 'Administrador') return conexion.close(4401, 'No autorizado');
      conexion.autorizado = true;
      conexion.send(JSON.stringify({ type: 'hello' }));
    } catch {
      conexion.close(4401, 'No autorizado');
    }
  });
  setInterval(() => ServidorWS.clients.forEach((cliente) => cliente.readyState === 1 && cliente.ping()), 30000);
}
export function Broadcast(mensaje) {
  const Datos = JSON.stringify(mensaje);
  ServidorWS?.clients.forEach((cliente) => cliente.autorizado && cliente.readyState === 1 && cliente.send(Datos));
}