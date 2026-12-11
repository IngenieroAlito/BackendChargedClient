import { q } from './BD.js';
import { Broadcast } from './WebSocket.js';
export async function AccionRegistro(IDUsuario, accion, descripcion = '') {
  const { rows } = await q(
    `WITH r AS (
       INSERT INTO registro (accion_a_realizar, descripcion, id_cf_usuario)
       VALUES ($1, $2, $3) RETURNING *)
     SELECT r.id_registro AS id, r.accion_a_realizar AS accion, r.descripcion,
            r.fecha_hora AS fecha, u.nombre_usuario AS usuario
     FROM r JOIN usuario u ON u.id_usuario = r.id_cf_usuario`,
    [accion, String(descripcion ?? '').slice(0, 255), IDUsuario]);
  try {
    Broadcast({ type: 'registro', data: rows[0] });
  } catch (error) {
    console.error('No se pudo avisar el registro por WebSocket:', error.message);
  }
}